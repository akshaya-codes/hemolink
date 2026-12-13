import { randomUUID } from 'node:crypto';
import { ApiError } from './validation.mjs';

export async function expireStock(pool) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const { rows } = await c.query(
      "UPDATE blood_bags SET is_available=FALSE,status='expired' WHERE is_available=TRUE AND expiry_date<CURRENT_DATE RETURNING bag_id,blood_type",
    );
    for (const bag of rows)
      await c.query(
        "INSERT INTO audit_events(bag_id,blood_type,event_type) VALUES($1,$2,'expired')",
        [bag.bag_id, bag.blood_type],
      );
    await c.query('COMMIT');
    return rows.length;
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }
}
export async function receiveBags(pool, data, actor) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const today = (await c.query('SELECT CURRENT_DATE today')).rows[0].today;
    if (data.collected_date > today)
      throw new ApiError(400, 'Collection date cannot be in the future.');
    if (data.expiry_date < today)
      throw new ApiError(400, 'New inventory must not already be expired.');
    const result = [];
    for (let i = 0; i < data.quantity; i++) {
      const bag = (
        await c.query(
          'INSERT INTO blood_bags(barcode,blood_type,collected_date,expiry_date) VALUES($1,$2,$3,$4) RETURNING *',
          [
            `BB-${randomUUID().slice(0, 12).toUpperCase()}`,
            data.blood_type,
            data.collected_date,
            data.expiry_date,
          ],
        )
      ).rows[0];
      await c.query(
        "INSERT INTO audit_events(bag_id,blood_type,event_type,actor_id) VALUES($1,$2,'received',$3)",
        [bag.bag_id, bag.blood_type, actor.user_id],
      );
      result.push(bag);
    }
    await c.query('COMMIT');
    return result;
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }
}
export async function changeBagStatus(pool, bagId, status, actor) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const bag = (
      await c.query('SELECT *,CURRENT_DATE today FROM blood_bags WHERE bag_id=$1 FOR UPDATE', [
        bagId,
      ])
    ).rows[0];
    if (!bag) throw new ApiError(404, 'Blood bag not found.');
    if (!['available', 'quarantined'].includes(bag.status))
      throw new ApiError(409, 'Dispatched or expired bags cannot be released or quarantined.');
    if (status === 'available' && bag.expiry_date < bag.today)
      throw new ApiError(409, 'An expired bag cannot be released.');
    if (status === bag.status) throw new ApiError(409, 'Bag already has this status.');
    await c.query('UPDATE blood_bags SET status=$1,is_available=$2 WHERE bag_id=$3', [
      status,
      status === 'available',
      bagId,
    ]);
    await c.query(
      'INSERT INTO audit_events(bag_id,blood_type,event_type,actor_id) VALUES($1,$2,$3,$4)',
      [bagId, bag.blood_type, status === 'available' ? 'released' : 'quarantined', actor.user_id],
    );
    await c.query('COMMIT');
    return { bag_id: bagId, status };
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }
}
