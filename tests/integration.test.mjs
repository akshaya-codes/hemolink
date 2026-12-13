import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import supertest from 'supertest';
import { randomUUID } from 'node:crypto';
import { createPool, connectMongo, migrate } from '../server/db.mjs';
import { donorModel } from '../server/models.mjs';
import { createApp } from '../server/app.mjs';
import { hashPassword, digest } from '../server/security.mjs';
import { FEFO_SQL } from '../server/dispatch.mjs';
if (!process.env.TEST_DATABASE_URL || !process.env.TEST_MONGODB_URI) {
  test(
    'integration suite requires isolated databases; run pnpm test:integration',
    { skip: true },
    () => {},
  );
} else {
  const pgUrl = process.env.TEST_DATABASE_URL,
    mongoUri = process.env.TEST_MONGODB_URI;
  assert.ok(
    pgUrl.endsWith('/bloodbank_test') && mongoUri.includes('/bloodbank_test'),
    'Tests must use dedicated test databases.',
  );
  let pool, mongo, Donor, app, admin, staff, viewer;
  const credentials = {
    admin: ['admin@test.local', 'AdminPassword!2026'],
    operator: ['staff@test.local', 'StaffPassword!2026'],
    viewer: ['viewer@test.local', 'ViewerPassword!2026'],
  };
  async function signIn(role) {
    const agent = supertest.agent(app);
    const [email, password] = credentials[role];
    const r = await agent.post('/api/auth/login').send({ email, password }).expect(200);
    return { agent, csrf: r.body.csrf };
  }
  function post(actor, path, body = {}, key) {
    const request = actor.agent.post('/api' + path).set('X-CSRF-Token', actor.csrf);
    if (key) request.set('Idempotency-Key', key);
    return request.send(body);
  }
  async function bag(type = 'O-', days = 10) {
    return (
      await pool.query(
        'INSERT INTO blood_bags(barcode,blood_type,collected_date,expiry_date) VALUES($1,$2,CURRENT_DATE-10,CURRENT_DATE+$3::integer) RETURNING *',
        ['TEST-' + randomUUID(), type, days],
      )
    ).rows[0];
  }
  const dispatch = (actor = staff, data = {}, key = randomUUID()) =>
    post(
      actor,
      '/dispatch',
      { hospital_id: 1, blood_type: 'O-', quantity_requested: 1, ...data },
      key,
    );
  before(async () => {
    pool = createPool(pgUrl);
    mongo = await connectMongo(mongoUri);
    Donor = donorModel(mongo);
    await migrate(pool);
    await Donor.init();
    app = createApp({ pool, mongo, Donor, allowOrigins: ['http://localhost:8000'] }).app;
  });
  beforeEach(async () => {
    app = createApp({ pool, mongo, Donor }).app;
    await pool.query(
      'TRUNCATE alert_simulations,audit_events,requests,blood_bags,hospitals,sessions,app_users RESTART IDENTITY CASCADE',
    );
    await Donor.deleteMany({});
    for (const role of ['admin', 'operator', 'viewer']) {
      const [email, pw] = credentials[role];
      await pool.query('INSERT INTO app_users(name,email,password_hash,role) VALUES($1,$2,$3,$4)', [
        role,
        email,
        await hashPassword(pw),
        role,
      ]);
    }
    await pool.query(
      "INSERT INTO hospitals(name,location_text,contact_info,longitude,latitude) VALUES('Test Hospital','Vellore','000000',79.1333,12.9249),('Far Hospital','Chennai','000001',80.2707,13.0827)",
    );
    await Donor.create([
      {
        name: 'Near O Negative',
        blood_group: 'O-',
        phone: '+919000000001',
        location: { type: 'Point', coordinates: [79.1433, 12.9349] },
        health_flags: { last_donated: new Date('2025-01-01'), hemoglobin_level: 14 },
      },
      {
        name: 'Far AB Negative',
        blood_group: 'AB-',
        phone: '+919000000002',
        location: { type: 'Point', coordinates: [79.1333, 13.0749] },
      },
      {
        name: 'Opted Out O Negative',
        blood_group: 'O-',
        phone: '+919000000003',
        location: { type: 'Point', coordinates: [79.1334, 12.925] },
        consent_to_contact: false,
      },
      {
        name: 'Unavailable O Negative',
        blood_group: 'O-',
        phone: '+919000000004',
        location: { type: 'Point', coordinates: [79.1334, 12.925] },
        available: false,
      },
    ]);
    admin = await signIn('admin');
    staff = await signIn('operator');
    viewer = await signIn('viewer');
  });
  after(async () => {
    await pool.end();
    await mongo.close();
  });
  test('the exact specification FEFO query is retained', () =>
    assert.equal(
      FEFO_SQL,
      'SELECT * FROM blood_bags WHERE blood_type = $1 AND is_available = TRUE ORDER BY expiry_date ASC LIMIT $2 FOR UPDATE;',
    ));
  test('real PostgreSQL FEFO commits units, request and audit atomically', async () => {
    const later = await bag('O-', 20),
      first = await bag('O-', 2),
      second = await bag('O-', 5);
    const r = await dispatch(staff, { quantity_requested: 2 }).expect(200);
    assert.equal(r.body.outcome, 'dispatched');
    assert.deepEqual(
      r.body.bags.map((b) => b.bag_id),
      [first.bag_id, second.bag_id],
    );
    assert.equal(
      (await pool.query('SELECT is_available FROM blood_bags WHERE bag_id=$1', [later.bag_id]))
        .rows[0].is_available,
      true,
    );
    assert.equal(
      (await pool.query("SELECT count(*)::int n FROM audit_events WHERE event_type='dispatched'"))
        .rows[0].n,
      2,
    );
    assert.equal((await pool.query('SELECT status FROM requests')).rows[0].status, 'dispatched');
  });
  test('shortage rolls back all partial inventory and searches real MongoDB within 10 km', async () => {
    const b = await bag();
    const r = await dispatch(staff, { quantity_requested: 2 }).expect(200);
    assert.equal(r.body.outcome, 'awaiting_donors');
    assert.equal(r.body.inventory_rolled_back, true);
    assert.equal(r.body.radius_km, 10);
    assert.equal(r.body.donors.length, 1);
    assert.equal(r.body.donors[0].name, 'Near O Negative');
    assert.ok(r.body.donors[0].distance_km < 10);
    assert.equal(
      (await pool.query('SELECT is_available FROM blood_bags WHERE bag_id=$1', [b.bag_id])).rows[0]
        .is_available,
      true,
    );
    assert.equal(
      (await pool.query("SELECT count(*)::int n FROM audit_events WHERE event_type='dispatched'"))
        .rows[0].n,
      0,
    );
  });
  test('no donor at 10 km expands the real geospatial query to 25 km', async () => {
    const r = await dispatch(staff, { blood_type: 'AB-' }).expect(200);
    assert.equal(r.body.radius_km, 25);
    assert.equal(r.body.expanded, true);
    assert.equal(r.body.donors[0].name, 'Far AB Negative');
    assert.ok(r.body.donors[0].distance_km > 10 && r.body.donors[0].distance_km < 25);
  });
  test('no available matching donors within 25 km is explicit', async () => {
    const r = await dispatch(staff, { hospital_id: 2 }).expect(200);
    assert.equal(r.body.outcome, 'no_donors');
    assert.deepEqual(r.body.donors, []);
  });
  test('expired units are excluded even before the scheduled job', async () => {
    const expired = await bag('O-', -1);
    const good = await bag('O-', 5);
    const r = await dispatch().expect(200);
    assert.equal(r.body.bags[0].bag_id, good.bag_id);
    assert.equal(
      (await pool.query('SELECT status FROM blood_bags WHERE bag_id=$1', [expired.bag_id])).rows[0]
        .status,
      'expired',
    );
    assert.equal(
      (await pool.query("SELECT count(*)::int n FROM audit_events WHERE event_type='expired'"))
        .rows[0].n,
      1,
    );
  });
  test('two simultaneous hospitals cannot dispatch the last unit twice', async () => {
    await bag();
    const results = await Promise.all([dispatch(staff), dispatch(staff, { hospital_id: 2 })]);
    assert.equal(results.filter((r) => r.body.outcome === 'dispatched').length, 1);
    assert.equal(
      (await pool.query("SELECT count(*)::int n FROM audit_events WHERE event_type='dispatched'"))
        .rows[0].n,
      1,
    );
  });
  test('two simultaneous requests with adequate stock both succeed', async () => {
    await bag();
    await bag();
    const results = await Promise.all([dispatch(staff), dispatch(staff, { hospital_id: 2 })]);
    assert.equal(results.filter((r) => r.body.outcome === 'dispatched').length, 2);
    assert.equal(new Set(results.flatMap((r) => r.body.bags.map((b) => b.bag_id))).size, 2);
  });
  test('idempotent replay returns original allocation without deducting more units', async () => {
    await bag();
    await bag();
    const key = randomUUID();
    const first = await dispatch(staff, {}, key).expect(200);
    const second = await dispatch(staff, {}, key).expect(200);
    assert.equal(first.body.request_id, second.body.request_id);
    assert.equal(second.body.replayed, true);
    assert.equal(
      (await pool.query('SELECT count(*)::int n FROM blood_bags WHERE is_available')).rows[0].n,
      1,
    );
  });
  test('simultaneous retries of the same key allocate only once', async () => {
    await bag();
    await bag();
    const key = randomUUID();
    const r = await Promise.all([dispatch(staff, {}, key), dispatch(staff, {}, key)]);
    assert.equal(new Set(r.map((x) => x.body.request_id)).size, 1);
    assert.equal((await pool.query('SELECT count(*)::int n FROM requests')).rows[0].n, 1);
    assert.equal(
      (await pool.query("SELECT count(*)::int n FROM audit_events WHERE event_type='dispatched'"))
        .rows[0].n,
      1,
    );
  });
  test('reusing a key with different quantity is rejected', async () => {
    const key = randomUUID();
    await dispatch(staff, {}, key).expect(200);
    await dispatch(staff, { quantity_requested: 2 }, key).expect(409);
  });
  test('failure while inserting dispensing audit rolls back stock', async () => {
    await bag();
    await pool.query(
      "CREATE OR REPLACE FUNCTION test_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.event_type='dispatched' THEN RAISE EXCEPTION 'test fault'; END IF; RETURN NEW; END $$",
    );
    await pool.query(
      'CREATE TRIGGER test_fault BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION test_reject_audit()',
    );
    try {
      await dispatch().expect(500);
      assert.equal(
        (await pool.query('SELECT is_available FROM blood_bags')).rows[0].is_available,
        true,
      );
      assert.equal(
        (await pool.query("SELECT count(*)::int n FROM audit_events WHERE event_type='dispatched'"))
          .rows[0].n,
        0,
      );
    } finally {
      await pool.query(
        'DROP TRIGGER test_fault ON audit_events; DROP FUNCTION test_reject_audit()',
      );
    }
  });
  test('MongoDB failure after rollback preserves stock and exposes retry path', async () => {
    await bag();
    const brokenDonor = {
      find() {
        throw new Error('simulated Mongo outage');
      },
    };
    const broken = createApp({ pool, mongo, Donor: brokenDonor }).app;
    const a = supertest.agent(broken);
    const login = await a
      .post('/api/auth/login')
      .send({ email: credentials.operator[0], password: credentials.operator[1] })
      .expect(200);
    const r = await a
      .post('/api/dispatch')
      .set('X-CSRF-Token', login.body.csrf)
      .set('Idempotency-Key', randomUUID())
      .send({ hospital_id: 1, blood_type: 'O-', quantity_requested: 2 })
      .expect(503);
    assert.equal(r.body.outcome, 'matching_unavailable');
    assert.equal(
      (await pool.query('SELECT is_available FROM blood_bags')).rows[0].is_available,
      true,
    );
    const retry = await post(staff, `/requests/${r.body.request_id}/retry-matching`).expect(200);
    assert.equal(retry.body.outcome, 'awaiting_donors');
  });
  test('simulated alerts are recorded once and never sent externally', async () => {
    const r = await dispatch().expect(200);
    const a = await post(staff, `/requests/${r.body.request_id}/alerts`).expect(200);
    assert.equal(a.body.mode, 'simulation');
    assert.equal(a.body.count, 1);
    assert.ok(a.body.message.includes('No SMS'));
    const b = await post(staff, `/requests/${r.body.request_id}/alerts`).expect(200);
    assert.equal(b.body.count, 0);
    assert.equal((await pool.query('SELECT count(*)::int n FROM alert_simulations')).rows[0].n, 1);
  });
  test('current consent revocation prevents an alert despite a cached match', async () => {
    const r = await dispatch().expect(200);
    await Donor.updateMany({}, { $set: { consent_to_contact: false } });
    assert.equal(
      (await post(staff, `/requests/${r.body.request_id}/alerts`).expect(200)).body.count,
      0,
    );
  });
  test('viewer role cannot write and sees masked donor contact without health data', async () => {
    await dispatch(viewer).expect(403);
    await post(viewer, '/bags', {
      blood_type: 'O-',
      quantity: 1,
      collected_date: '2026-01-01',
      expiry_date: '2027-01-01',
    }).expect(403);
    const r = await viewer.agent.get('/api/donors').expect(200);
    assert.ok(r.body.donors[0].phone.includes('••••••'));
    assert.equal(r.body.donors[0].health_flags, undefined);
  });
  test('authentication, session invalidation and CSRF are enforced', async () => {
    await supertest(app).get('/api/inventory').expect(401);
    await staff.agent.post('/api/dispatch').send({}).expect(403);
    await post(staff, '/auth/logout').expect(200);
    await staff.agent.get('/api/auth/me').expect(401);
  });
  test('expired session cannot read inventory', async () => {
    await pool.query("UPDATE sessions SET expires_at=now()-interval '1 minute'");
    await staff.agent.get('/api/inventory').expect(401);
  });
  test('cross-origin requests and malformed payloads are rejected', async () => {
    await staff.agent
      .post('/api/dispatch')
      .set('Origin', 'https://evil.invalid')
      .send({})
      .expect(403);
    await dispatch(staff, { quantity_requested: 1.5 }).expect(400);
    await dispatch(staff, { blood_type: 'Z+' }).expect(400);
    await dispatch(staff, { hospital_id: 999 }).expect(404);
  });
  test('receipt of multiple units writes unique barcodes and audit', async () => {
    const day = (await pool.query('SELECT CURRENT_DATE today')).rows[0].today;
    const r = await post(staff, '/bags', {
      blood_type: 'A+',
      quantity: 3,
      collected_date: day,
      expiry_date: '2099-01-01',
    }).expect(201);
    assert.equal(r.body.count, 3);
    assert.equal(new Set(r.body.bags.map((b) => b.barcode)).size, 3);
    assert.equal(
      (await pool.query("SELECT count(*)::int n FROM audit_events WHERE event_type='received'"))
        .rows[0].n,
      3,
    );
  });
  test('quarantine excludes units, release restores them, dispatch remains irreversible', async () => {
    const b = await bag();
    const patch = (status) =>
      staff.agent
        .patch('/api/bags/' + b.bag_id)
        .set('X-CSRF-Token', staff.csrf)
        .send({ status });
    await patch('quarantined').expect(200);
    assert.equal((await dispatch().expect(200)).body.outcome, 'awaiting_donors');
    await patch('available').expect(200);
    await dispatch().expect(200);
    await patch('available').expect(409);
  });
  test('MongoDB donor CRUD validates coordinates and creates a real 2dsphere index', async () => {
    const indexes = await Donor.collection.indexes();
    assert.ok(indexes.some((i) => i.key.location === '2dsphere'));
    const data = {
      name: 'Registered Donor',
      blood_group: 'A+',
      phone: '+919000000099',
      longitude: 79.14,
      latitude: 12.93,
      health_flags: { hemoglobin_level: 14, medications: [] },
    };
    const r = await post(staff, '/donors', data).expect(201);
    assert.deepEqual(r.body.location.coordinates, [79.14, 12.93]);
    await staff.agent
      .patch('/api/donors/' + r.body._id)
      .set('X-CSRF-Token', staff.csrf)
      .send({ ...data, available: false })
      .expect(200);
    await post(staff, '/donors', { ...data, latitude: 200 }).expect(400);
  });
  test('hospital management is admin-only and preserves request history', async () => {
    const data = {
      name: 'New Hospital',
      location_text: 'Test City',
      contact_info: '0000',
      longitude: 79,
      latitude: 13,
    };
    await post(staff, '/hospitals', data).expect(403);
    const r = await post(admin, '/hospitals', data).expect(201);
    await admin.agent
      .patch('/api/hospitals/' + r.body.hospital_id)
      .set('X-CSRF-Token', admin.csrf)
      .send({ ...data, active: false })
      .expect(200);
    await dispatch(staff, { hospital_id: r.body.hospital_id }).expect(404);
  });
  test('PostgreSQL foreign keys and unique dispensing index reject corruption', async () => {
    const b = await bag();
    await dispatch().expect(200);
    await assert.rejects(
      pool.query(
        "INSERT INTO audit_events(bag_id,hospital_id,request_id,blood_type,event_type) VALUES($1,1,1,'O-','dispatched')",
        [b.bag_id],
      ),
      (e) => e.code === '23505',
    );
    await assert.rejects(
      pool.query(
        "INSERT INTO requests(hospital_id,blood_type,quantity_requested,idempotency_key,created_by) VALUES(999,'O-',1,'bad-key',1)",
      ),
      (e) => e.code === '23503',
    );
  });
  test('inventory, reports, history, exports and health reflect committed workflow', async () => {
    await bag();
    await dispatch().expect(200);
    const h = await staff.agent.get('/api/health').expect(200);
    assert.equal(h.body.postgres, true);
    assert.equal(h.body.mongodb, true);
    const d = await staff.agent.get('/api/dashboard').expect(200);
    assert.equal(d.body.dispatched, 1);
    assert.equal(d.body.requests.fulfilled, 1);
    assert.equal((await staff.agent.get('/api/requests').expect(200)).body.requests.length, 1);
    const r = await staff.agent.get('/api/reports').expect(200);
    assert.equal(r.body.hospitals.find((h) => h.name === 'Test Hospital').units_dispatched, 1);
    const csv = await staff.agent.get('/api/export/audit').expect(200);
    assert.ok(csv.text.includes('dispatched'));
    assert.ok(csv.headers['content-disposition'].includes('attachment'));
  });
}
