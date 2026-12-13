import { ApiError } from './validation.mjs';
import { expireStock } from './inventory.mjs';
import { matchWithExpansion } from './matching.mjs';

// Retains the specification's exact FEFO selection and row-lock logic.
export const FEFO_SQL =
  'SELECT * FROM blood_bags WHERE blood_type = $1 AND is_available = TRUE ORDER BY expiry_date ASC LIMIT $2 FOR UPDATE;';

export async function dispatchBlood({ pool, Donor, publish = () => {} }, data, key, actor) {
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(key || ''))
    throw new ApiError(
      400,
      'Supply an Idempotency-Key containing 8–100 letters, digits, underscores, or hyphens.',
    );
  const hospital = (
    await pool.query('SELECT * FROM hospitals WHERE hospital_id=$1 AND active=TRUE', [
      data.hospital_id,
    ])
  ).rows[0];
  if (!hospital) throw new ApiError(404, 'Active hospital not found.');
  await expireStock(pool);
  await pool.query(
    'INSERT INTO requests(hospital_id,blood_type,quantity_requested,priority,notes,idempotency_key,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(idempotency_key) DO NOTHING',
    [
      data.hospital_id,
      data.blood_type,
      data.quantity_requested,
      data.priority,
      data.notes,
      key,
      actor.user_id,
    ],
  );
  const request = (await pool.query('SELECT * FROM requests WHERE idempotency_key=$1', [key]))
    .rows[0];
  if (request.created_by !== actor.user_id)
    throw new ApiError(403, 'This request key belongs to another account.');
  if (
    request.hospital_id !== data.hospital_id ||
    request.blood_type !== data.blood_type ||
    request.quantity_requested !== data.quantity_requested ||
    request.priority !== data.priority ||
    request.notes !== data.notes
  )
    throw new ApiError(409, 'This idempotency key was already used for a different request.');
  const c = await pool.connect();
  let inTransaction = false;
  let locked = false;
  try {
    // A session lock survives shortage ROLLBACK, preventing duplicate matching on retries.
    await c.query('SELECT pg_advisory_lock($1::bigint)', [request.request_id]);
    locked = true;
    const current = (
      await c.query('SELECT * FROM requests WHERE request_id=$1', [request.request_id])
    ).rows[0];
    if (current.response_json)
      return {
        status: current.response_status,
        body: { ...current.response_json, replayed: true },
      };
    await c.query('BEGIN');
    inTransaction = true;
    await c.query("SET LOCAL lock_timeout = '8s'");
    // Serialize same-type allocation to avoid transient shortages when concurrent locks wait.
    await c.query("SELECT pg_advisory_xact_lock(hashtext('inventory:' || $1))", [data.blood_type]);
    const today = (await c.query('SELECT CURRENT_DATE today')).rows[0].today;
    // An extra expiry pass inside the transaction covers a date rollover after the first pass.
    const expired = (
      await c.query(
        "UPDATE blood_bags SET is_available=FALSE,status='expired' WHERE blood_type=$1 AND is_available AND expiry_date<CURRENT_DATE RETURNING bag_id,blood_type",
        [data.blood_type],
      )
    ).rows;
    for (const b of expired)
      await c.query(
        "INSERT INTO audit_events(bag_id,blood_type,event_type) VALUES($1,$2,'expired')",
        [b.bag_id, b.blood_type],
      );
    const { rows: bags } = await c.query(FEFO_SQL, [data.blood_type, data.quantity_requested]);
    if (bags.length >= data.quantity_requested && bags.every((b) => b.expiry_date >= today)) {
      const ids = bags.map((b) => b.bag_id);
      await c.query(
        "UPDATE blood_bags SET is_available=FALSE,status='dispatched' WHERE bag_id=ANY($1::bigint[])",
        [ids],
      );
      for (const b of bags)
        await c.query(
          "INSERT INTO audit_events(bag_id,hospital_id,request_id,blood_type,event_type,actor_id) VALUES($1,$2,$3,$4,'dispatched',$5)",
          [b.bag_id, data.hospital_id, request.request_id, data.blood_type, actor.user_id],
        );
      const body = {
        outcome: 'dispatched',
        request_id: request.request_id,
        hospital_name: hospital.name,
        blood_type: data.blood_type,
        quantity: data.quantity_requested,
        bags,
        donors: [],
        message: `${bags.length} units allocated using FEFO. Inventory and audit committed together.`,
      };
      await c.query(
        "UPDATE requests SET status='dispatched',completed_at=now(),response_json=$1,response_status=200 WHERE request_id=$2",
        [body, request.request_id],
      );
      await c.query('COMMIT');
      inTransaction = false;
      publish('inventory', { request_id: request.request_id });
      return { status: 200, body };
    }
    const available = bags.length;
    await c.query('ROLLBACK');
    inTransaction = false;
    // MongoDB is consulted only after all inventory locks and changes have rolled back.
    let body,
      status = 200;
    try {
      const matching = await matchWithExpansion(Donor, hospital, data.blood_type);
      body = {
        outcome: matching.donors.length ? 'awaiting_donors' : 'no_donors',
        request_id: request.request_id,
        hospital_name: hospital.name,
        blood_type: data.blood_type,
        quantity: data.quantity_requested,
        available_units: available,
        shortfall: data.quantity_requested - available,
        inventory_rolled_back: true,
        ...matching,
        message: matching.donors.length
          ? 'Insufficient stock. Inventory unchanged; nearby donors found.'
          : 'Insufficient stock. No consenting, available matching donors within 25 km.',
      };
    } catch (err) {
      console.error('Donor matching failed:', err.message);
      status = 503;
      body = {
        outcome: 'matching_unavailable',
        request_id: request.request_id,
        inventory_rolled_back: true,
        donors: [],
        message:
          'Inventory unchanged. Donor search is unavailable; retry matching from request history.',
      };
    }
    await c.query(
      'UPDATE requests SET status=$1,completed_at=now(),response_json=$2,response_status=$3 WHERE request_id=$4',
      [body.outcome, body, status, request.request_id],
    );
    publish('requests', { request_id: request.request_id });
    return { status, body };
  } catch (err) {
    if (inTransaction) await c.query('ROLLBACK');
    throw err;
  } finally {
    if (locked)
      await c.query('SELECT pg_advisory_unlock($1::bigint)', [request.request_id]).catch(() => {});
    c.release();
  }
}
