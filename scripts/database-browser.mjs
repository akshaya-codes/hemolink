import express from 'express';
import pg from 'pg';
import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';

// Preserve SQL DATE as its calendar label rather than converting IST midnight to UTC.
pg.types.setTypeParser(1082, (value) => value);

// Local teaching tool: fixed read-only operations, no SQL execution endpoint.
const pool = new pg.Pool({
  connectionString: 'postgres://bloodbank:local_demo_password@127.0.0.1:55432/postgres',
  options: '-c default_transaction_read_only=on -c statement_timeout=5000 -c timezone=Asia/Kolkata',
  connectionTimeoutMillis: 5000,
});
const mongo = await mongoose
  .createConnection('mongodb://127.0.0.1:57017/bloodbank', {
    serverSelectionTimeoutMS: 5000,
  })
  .asPromise();
const tables = [
  'hospitals',
  'blood_bags',
  'requests',
  'audit_events',
  'alert_simulations',
  'app_users',
  'sessions',
  'schema_migrations',
];
const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  if (!['127.0.0.1:8001', 'localhost:8001'].includes(req.get('host'))) return res.sendStatus(403);
  const origin = req.get('origin');
  if (origin && !['http://127.0.0.1:8001', 'http://localhost:8001'].includes(origin))
    return res.sendStatus(403);
  res.set('Cache-Control', 'no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  res.set(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
  );
  next();
});
app.get('/', (_req, res) =>
  res.sendFile(fileURLToPath(new URL('../database/browser.html', import.meta.url))),
);
app.get('/api/catalog', async (_req, res) => {
  const counts = await Promise.all(
    tables.map(async (table) => ({
      name: table,
      count: Number((await pool.query(`SELECT count(*) AS n FROM "${table}"`)).rows[0].n),
    })),
  );
  const donorCount = await mongo.db.collection('donors').countDocuments();
  res.json({ postgres: counts, mongo: [{ name: 'donors', count: donorCount }] });
});
app.get('/api/postgres/:table', async (req, res) => {
  const table = req.params.table;
  if (!tables.includes(table)) return res.sendStatus(404);
  const projection =
    table === 'app_users'
      ? 'user_id,name,email,role,active,created_at'
      : table === 'sessions'
        ? 'user_id,expires_at'
        : '*';
  const order = {
    hospitals: 'hospital_id',
    blood_bags: 'bag_id',
    requests: 'request_id',
    audit_events: 'event_id',
    alert_simulations: 'alert_id',
    app_users: 'user_id',
    sessions: 'expires_at',
    schema_migrations: 'version',
  }[table];
  const query = `SELECT ${projection} FROM "${table}" ORDER BY "${order}" DESC LIMIT 200;`;
  const result = await pool.query(query);
  const columns = (
    await pool.query(
      'SELECT column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2 ORDER BY ordinal_position',
      ['public', table],
    )
  ).rows;
  const indexes = (
    await pool.query(
      'SELECT indexname,indexdef FROM pg_indexes WHERE schemaname=$1 AND tablename=$2 ORDER BY indexname',
      ['public', table],
    )
  ).rows;
  const constraints = (
    await pool.query(
      "SELECT c.conname AS name,pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='public' AND t.relname=$1 ORDER BY c.conname",
      [table],
    )
  ).rows;
  res.json({ query, rows: result.rows, columns, indexes, constraints });
});
app.get('/api/evidence/dispatch', async (_req, res) => {
  const query = `SELECT r.request_id,h.name AS hospital,r.blood_type,r.quantity_requested,r.status,
       count(a.event_id)::int AS dispatched_audit_rows,
       coalesce(string_agg(b.barcode, ', ' ORDER BY b.expiry_date,b.bag_id),'') AS allocated_barcodes
FROM requests r
JOIN hospitals h ON h.hospital_id=r.hospital_id
LEFT JOIN audit_events a ON a.request_id=r.request_id AND a.event_type='dispatched'
LEFT JOIN blood_bags b ON b.bag_id=a.bag_id
GROUP BY r.request_id,h.name
ORDER BY r.request_id DESC LIMIT 200;`;
  res.json({ query, rows: (await pool.query(query)).rows, indexes: [], constraints: [] });
});
app.get('/api/mongo/donors', async (_req, res) => {
  const collection = mongo.db.collection('donors');
  res.json({
    query: 'db.donors.find({}).sort({ name: 1 }).limit(200)',
    rows: await collection.find({}).sort({ name: 1 }).limit(200).toArray(),
    indexes: await collection.indexes(),
  });
});
app.get('/api/mongo/nearby', async (_req, res) => {
  const filter = {
    blood_group: 'O-',
    available: true,
    consent_to_contact: true,
    location: {
      $near: { $geometry: { type: 'Point', coordinates: [79.1333, 12.9249] }, $maxDistance: 10000 },
    },
  };
  res.json({
    query: 'db.donors.find(' + JSON.stringify(filter, null, 2) + ').limit(100)',
    rows: await mongo.db.collection('donors').find(filter).limit(100).toArray(),
    indexes: await mongo.db.collection('donors').indexes(),
  });
});
app.use((err, _req, res, _next) => {
  console.error(err.message);
  res.status(500).json({ error: 'Database read failed. Check that the main site is running.' });
});
const server = app.listen(8001, '127.0.0.1', () =>
  console.log('Read-only database browser: http://127.0.0.1:8001'),
);
async function stop() {
  server.closeAllConnections();
  server.close();
  await pool.end();
  await mongo.close();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
