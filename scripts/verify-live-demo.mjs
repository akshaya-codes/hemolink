import assert from 'node:assert/strict';
import { writeFile, mkdir, access } from 'node:fs/promises';
const evidencePath = '.qa/runtime/dbms-live-demo-2026-10-21.json';
try {
  await access(evidencePath);
  throw new Error('Demo evidence already exists. Inspect it instead of repeating mutations.');
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
const base = 'http://127.0.0.1:8000/api';
const viewer = 'http://127.0.0.1:8001/api';
const health = await (await fetch(base + '/health')).json();
assert.equal(health.status, 'ok');
const login = await fetch(base + '/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'admin@hemolink.local', password: 'DemoAdmin!2026' }),
});
assert.equal(login.status, 200);
const cookie = login.headers.get('set-cookie').split(';')[0];
const { csrf } = await login.json();
async function api(path, body, key, method = 'POST') {
  const r = await fetch(base + path, {
    method: body ? method : 'GET',
    headers: {
      Cookie: cookie,
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrf,
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const d = await r.json();
  if (!r.ok) throw Error(path + ' ' + r.status + ' ' + JSON.stringify(d));
  return d;
}
async function read(path) {
  const r = await fetch(viewer + path);
  assert.equal(r.status, 200);
  return r.json();
}
const evidence = {
  checked_at: new Date().toISOString(),
  health,
  before: await read('/catalog'),
  steps: [],
};
await mkdir('.qa/runtime', { recursive: true });
async function record(step) {
  evidence.steps.push(step);
  await writeFile(evidencePath, JSON.stringify(evidence, null, 2));
}
const beforeBags = (await read('/postgres/blood_bags')).rows;
const receipt = await api('/bags', {
  blood_type: 'O-',
  quantity: 2,
  collected_date: '2026-10-21',
  expiry_date: '2026-11-20',
});
const afterReceipt = (await read('/postgres/blood_bags')).rows;
assert.equal(afterReceipt.length, beforeBags.length + 2);
await record({
  action: 'Receive two O-negative units through site API',
  before_bags: beforeBags.length,
  after_bags: afterReceipt.length,
  response: receipt,
});
const hospital = (await api('/hospitals')).hospitals.find((h) => h.name === 'CMC Vellore');
assert.ok(hospital);
const dispatch = await api(
  '/dispatch',
  {
    hospital_id: hospital.hospital_id,
    blood_type: 'O-',
    quantity_requested: 1,
    priority: 'emergency',
    notes: 'DBMS viva: verified successful transaction on 21 Oct 2026',
  },
  'dbms-viva-20261021-success',
);
assert.equal(dispatch.outcome, 'dispatched');
const joined = (await read('/evidence/dispatch')).rows.find(
  (r) => Number(r.request_id) === dispatch.request_id,
);
assert.equal(joined.dispatched_audit_rows, 1);
await record({
  action: 'Dispatch one unit: stock + audit + request committed',
  request_id: dispatch.request_id,
  bags: dispatch.bags,
  join_evidence: joined,
});
const beforeShortage = (await read('/postgres/blood_bags')).rows
  .filter((b) => b.blood_type === 'O-')
  .map((b) => [b.bag_id, b.status, b.is_available]);
const shortage = await api(
  '/dispatch',
  {
    hospital_id: hospital.hospital_id,
    blood_type: 'O-',
    quantity_requested: 100,
    priority: 'emergency',
    notes: 'DBMS viva: deliberate shortage demonstrates rollback and MongoDB matching',
  },
  'dbms-viva-20261021-shortage',
);
assert.equal(shortage.inventory_rolled_back, true);
const afterShortage = (await read('/postgres/blood_bags')).rows
  .filter((b) => b.blood_type === 'O-')
  .map((b) => [b.bag_id, b.status, b.is_available]);
assert.deepEqual(afterShortage, beforeShortage);
const shortageJoin = (await read('/evidence/dispatch')).rows.find(
  (r) => Number(r.request_id) === shortage.request_id,
);
assert.equal(shortageJoin.dispatched_audit_rows, 0);
await record({
  action: 'Insufficient stock: no partial dispatch; MongoDB matching after rollback',
  request_id: shortage.request_id,
  outcome: shortage.outcome,
  inventory_unchanged: true,
  donors_found: shortage.donors.length,
  radius_km: shortage.radius_km,
  join_evidence: shortageJoin,
});
const donorPayload = {
  name: 'DBMS Viva Demo 21 Oct 2026',
  blood_group: 'O-',
  phone: '+910000000000',
  longitude: 79.1333,
  latitude: 12.9249,
  city: 'Vellore',
  available: true,
  consent_to_contact: true,
  health_flags: {
    last_donated: null,
    hemoglobin_level: null,
    medications: [],
    notes: 'Synthetic demonstration profile created for database viva.',
  },
};
const donor = await api('/donors', donorPayload);
assert.ok((await read('/mongo/donors')).rows.find((d) => d._id === donor._id));
const updated = await api(
  '/donors/' + donor._id,
  { ...donorPayload, available: false },
  undefined,
  'PATCH',
);
assert.equal(updated.available, false);
assert.equal((await read('/mongo/donors')).rows.find((d) => d._id === donor._id).available, false);
assert.ok(!(await read('/mongo/nearby')).rows.some((d) => d._id === donor._id));
await record({
  action: 'Create donor and change availability through site API',
  donor_id: donor._id,
  name: donor.name,
  before_available: true,
  after_available: false,
  excluded_from_nearby: true,
});
const routes = {};
for (const path of [
  '/auth/me',
  '/dashboard',
  '/inventory',
  '/bags',
  '/donors',
  '/hospitals',
  '/requests',
  '/audit',
  '/reports',
  '/alerts',
]) {
  await api(path);
  routes[path] = 200;
}
evidence.routes = routes;
evidence.after = await read('/catalog');
for (const { name } of evidence.after.postgres) await read('/postgres/' + name);
assert.match((await read('/postgres/blood_bags')).rows[0].expiry_date, /^\d{4}-\d{2}-\d{2}$/);
evidence.viewer_checks =
  'All 8 SQL table views, MongoDB documents, nearby query, dispatch JOIN, SQL DATE labels';
evidence.complete = true;
await writeFile(evidencePath, JSON.stringify(evidence, null, 2));
await api('/auth/logout', {});
console.log(
  JSON.stringify(
    {
      health,
      steps: evidence.steps.map(({ action, ...d }) => ({
        action,
        request_id: d.request_id,
        donor_id: d.donor_id,
        outcome: d.outcome,
        inventory_unchanged: d.inventory_unchanged,
      })),
      before: evidence.before,
      after: evidence.after,
      complete: true,
    },
    null,
    2,
  ),
);
