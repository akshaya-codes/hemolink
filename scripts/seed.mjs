import { faker } from '@faker-js/faker';
import { pathToFileURL } from 'node:url';
import { createPool, connectMongo, migrate } from '../server/db.mjs';
import { donorModel } from '../server/models.mjs';
import { hashPassword } from '../server/security.mjs';
import { BLOOD_TYPES } from '../server/config.mjs';
const day = (offset = 0) =>
  new Date(Date.now() + offset * 86400000).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Kolkata',
  });
export async function seedData(pool, Donor) {
  faker.seed(3022026);
  const c = await pool.connect();
  let seeded = false;
  try {
    await c.query('BEGIN');
    await c.query("SELECT pg_advisory_xact_lock(hashtext('hemolink:seed'))");
    if (!(await c.query('SELECT 1 FROM app_users LIMIT 1')).rowCount) {
      for (const [name, email, pw, role] of [
        ['Dr. Aditi Sharma', 'admin@hemolink.local', 'DemoAdmin!2026', 'admin'],
        ['Rahul Iyer', 'staff@hemolink.local', 'DemoStaff!2026', 'operator'],
        ['Review Guest', 'viewer@hemolink.local', 'DemoView!2026', 'viewer'],
      ])
        await c.query('INSERT INTO app_users(name,email,password_hash,role) VALUES($1,$2,$3,$4)', [
          name,
          email,
          await hashPassword(pw),
          role,
        ]);
      for (const [name, location, lon, lat, contact] of [
        ['CMC Vellore', 'Ida Scudder Road, Vellore', 79.1333, 12.9249, '0416 228 1000'],
        ['VIT Health Centre', 'VIT Campus, Katpadi', 79.159, 12.969, '0416 220 2000'],
        ['Sri Narayani Hospital', 'Sripuram, Vellore', 79.089, 12.89, '0416 227 1200'],
        ['Chennai Referral Hospital', 'Chennai, Tamil Nadu', 80.2707, 13.0827, '044 5555 0100'],
      ])
        await c.query(
          'INSERT INTO hospitals(name,location_text,longitude,latitude,contact_info) VALUES($1,$2,$3,$4,$5)',
          [name, location, lon, lat, contact],
        );
      const counts = {
        'A+': 12,
        'A-': 4,
        'B+': 16,
        'B-': 6,
        'AB+': 6,
        'AB-': 0,
        'O+': 21,
        'O-': 3,
      };
      let serial = 1;
      for (const type of BLOOD_TYPES) {
        for (let i = 0; i < counts[type]; i++) {
          const expiry = day(i === 0 ? 2 : i === 1 ? 5 : 12 + (i % 20));
          const b = (
            await c.query(
              'INSERT INTO blood_bags(barcode,blood_type,collected_date,expiry_date) VALUES($1,$2,$3,$4) RETURNING bag_id',
              [`BB-DEMO-${String(serial++).padStart(4, '0')}`, type, day(-15), expiry],
            )
          ).rows[0];
          await c.query(
            "INSERT INTO audit_events(bag_id,blood_type,event_type,actor_id) VALUES($1,$2,'received',1)",
            [b.bag_id, type],
          );
        }
      }
      const expired = (
        await c.query(
          "INSERT INTO blood_bags(barcode,blood_type,collected_date,expiry_date,is_available,status) VALUES('BB-DEMO-EXPIRED','A+', $1,$2,FALSE,'expired') RETURNING bag_id",
          [day(-45), day(-3)],
        )
      ).rows[0];
      await c.query(
        "INSERT INTO audit_events(bag_id,blood_type,event_type) VALUES($1,'A+','expired')",
        [expired.bag_id],
      );
      const quarantined = (
        await c.query(
          "INSERT INTO blood_bags(barcode,blood_type,collected_date,expiry_date,is_available,status) VALUES('BB-DEMO-QUARANTINE','B+', $1,$2,FALSE,'quarantined') RETURNING bag_id",
          [day(-10), day(20)],
        )
      ).rows[0];
      await c.query(
        "INSERT INTO audit_events(bag_id,blood_type,event_type,actor_id) VALUES($1,'B+','quarantined',1)",
        [quarantined.bag_id],
      );
      seeded = true;
    }
    await c.query('COMMIT');
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }
  await Donor.init();
  if (!(await Donor.exists({}))) {
    const donors = [];
    for (let i = 0; i < 64; i++) {
      const type = BLOOD_TYPES[i % 8];
      const far = type === 'AB-';
      donors.push({
        name: faker.person.fullName(),
        blood_group: type,
        phone: '+91900000' + String(i).padStart(4, '0'),
        location: {
          type: 'Point',
          coordinates: [
            79.1333 + (far ? 0.015 : faker.number.float({ min: -0.045, max: 0.045 })),
            12.9249 + (far ? 0.15 : faker.number.float({ min: -0.045, max: 0.045 })),
          ],
        },
        city: 'Vellore',
        available: i % 13 !== 0,
        consent_to_contact: i % 17 !== 0,
        health_flags: {
          last_donated: new Date(Date.now() - (130 + i * 3) * 86400000),
          medications: i % 9 === 0 ? ['Example medication — review required'] : [],
          hemoglobin_level: faker.number.float({ min: 12, max: 16, fractionDigits: 1 }),
          notes: 'Synthetic profile. Staff must confirm eligibility.',
        },
      });
    }
    await Donor.insertMany(donors);
    seeded = true;
  }
  return seeded;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const pool = createPool();
  const mongo = await connectMongo();
  try {
    await migrate(pool);
    console.log(
      (await seedData(pool, donorModel(mongo)))
        ? 'Demo data initialized.'
        : 'Existing data preserved.',
    );
  } finally {
    await pool.end();
    await mongo.close();
  }
}
