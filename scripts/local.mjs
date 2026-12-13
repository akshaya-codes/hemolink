import { startLocalDatabases } from './local-databases.mjs';
import { createPool, connectMongo, migrate } from '../server/db.mjs';
import { donorModel } from '../server/models.mjs';
import { createApp } from '../server/app.mjs';
import { seedData } from './seed.mjs';
import { expireStock } from '../server/inventory.mjs';
console.log(
  'Starting local PostgreSQL and MongoDB. First launch may download MongoDB from its official distribution.',
);
const databases = await startLocalDatabases();
const pool = createPool(databases.databaseUrl);
const mongo = await connectMongo(databases.mongoUri);
const Donor = donorModel(mongo);
await migrate(pool);
await Donor.init();
await seedData(pool, Donor);
const port = Number(process.env.PORT || 8000);
const { app, publish } = createApp({
  pool,
  mongo,
  Donor,
  allowOrigins: [
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ],
});
const server = app.listen(port, '127.0.0.1', () =>
  console.log(
    `HemoLink running at http://127.0.0.1:${port} · PostgreSQL + MongoDB · Demo accounts enabled`,
  ),
);
const timer = setInterval(async () => {
  try {
    const count = await expireStock(pool);
    if (count) publish('inventory', { expired: count });
  } catch (err) {
    console.error('Expiry job:', err.message);
  }
}, 60000);
timer.unref();
let closing = false;
async function stop() {
  if (closing) return;
  closing = true;
  clearInterval(timer);
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await pool.end();
  await mongo.close();
  await databases.stop();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
