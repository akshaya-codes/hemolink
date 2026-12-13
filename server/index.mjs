import { createPool, connectMongo, migrate } from './db.mjs';
import { donorModel } from './models.mjs';
import { createApp } from './app.mjs';
import { config } from './config.mjs';
import { expireStock } from './inventory.mjs';
import { seedData } from '../scripts/seed.mjs';
if (!config.databaseUrl || !config.mongoUri)
  throw new Error('DATABASE_URL and MONGODB_URI are required. See .env.example or use pnpm dev.');
const pool = createPool();
const mongo = await connectMongo();
const Donor = donorModel(mongo);
await migrate(pool);
await Donor.init();
if (process.env.DEMO_SEED === 'true') await seedData(pool, Donor);
const { app, publish } = createApp({
  pool,
  mongo,
  Donor,
  allowOrigins: [`http://localhost:${config.port}`, `http://127.0.0.1:${config.port}`],
});
const server = app.listen(config.port, config.host, () =>
  console.log(`HemoLink listening on ${config.host}:${config.port}`),
);
const timer = setInterval(async () => {
  try {
    const count = await expireStock(pool);
    if (count) publish('inventory', { expired: count });
  } catch (err) {
    console.error('Expiry job failed:', err.message);
  }
}, config.expiryInterval);
timer.unref();
async function stop() {
  clearInterval(timer);
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await pool.end();
  await mongo.close();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
