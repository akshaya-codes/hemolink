import { createPool, connectMongo, migrate } from '../server/db.mjs';
import { donorModel } from '../server/models.mjs';
const pool = createPool();
const mongo = await connectMongo();
try {
  await migrate(pool);
  await donorModel(mongo).init();
  console.log('PostgreSQL schema and MongoDB indexes initialized.');
} finally {
  await pool.end();
  await mongo.close();
}
