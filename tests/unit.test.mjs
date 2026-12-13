import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parse,
  dispatchSchema,
  donorSchema,
  bagSchema,
  hospitalSchema,
  ApiError,
} from '../server/validation.mjs';
import { hashPassword, verifyPassword, maskPhone, safeEqual, digest } from '../server/security.mjs';
import { distanceKm } from '../server/matching.mjs';
test('password hashing salts and verifies without storing plaintext', async () => {
  const a = await hashPassword('StrongPassword!2026'),
    b = await hashPassword('StrongPassword!2026');
  assert.notEqual(a, b);
  assert.ok(await verifyPassword('StrongPassword!2026', a));
  assert.equal(await verifyPassword('wrong', a), false);
  assert.equal(await verifyPassword('anything', 'malformed'), false);
});
test('dispatch validation rejects invalid groups, fractions, zero and injected keys', () => {
  const good = { hospital_id: 1, blood_type: 'O-', quantity_requested: 2 };
  assert.equal(parse(dispatchSchema, good).priority, 'emergency');
  for (const data of [
    { ...good, blood_type: 'Z+' },
    { ...good, quantity_requested: 1.5 },
    { ...good, quantity_requested: 0 },
    { ...good, hospital_id: '1;DROP TABLE hospitals' },
    { ...good, extra: true },
  ])
    assert.throws(() => parse(dispatchSchema, data), ApiError);
});
test('dates and expiry ordering are validated', () => {
  const good = {
    blood_type: 'A+',
    quantity: 2,
    collected_date: '2026-10-08',
    expiry_date: '2026-11-08',
  };
  assert.ok(parse(bagSchema, good));
  assert.throws(() => parse(bagSchema, { ...good, collected_date: '2026-02-30' }));
  assert.throws(() => parse(bagSchema, { ...good, expiry_date: '2026-10-07' }));
});
test('GeoJSON coordinate bounds reject inverted or invalid locations', () => {
  const d = {
    name: 'Test Donor',
    blood_group: 'O-',
    phone: '+919000000000',
    longitude: 79.13,
    latitude: 12.92,
  };
  assert.ok(parse(donorSchema, d));
  assert.throws(() => parse(donorSchema, { ...d, latitude: 120 }));
  assert.throws(() => parse(donorSchema, { ...d, longitude: 181 }));
});
test('health flags accept optional fields without declaring eligibility', () => {
  const d = parse(donorSchema, {
    name: 'Test Donor',
    blood_group: 'O-',
    phone: '+919000000000',
    longitude: 79,
    latitude: 13,
    health_flags: { last_donated: null, hemoglobin_level: null, medications: ['Example'] },
  });
  assert.equal(d.health_flags.hemoglobin_level, null);
  assert.equal(d.available, true);
});
test('haversine distance uses longitude-latitude order', () => {
  assert.equal(distanceKm([79, 13], [79, 13]), 0);
  assert.ok(Math.abs(distanceKm([0, 0], [0, 1]) - 111.195) < 0.1);
  assert.ok(distanceKm([79.1333, 12.9249], [79.1333, 13.0749]) > 10);
});
test('phone masking and constant-time token comparisons', () => {
  assert.equal(maskPhone('+919000000001'), '+91••••••0001');
  assert.ok(safeEqual('same', 'same'));
  assert.equal(safeEqual('a', 'long'), false);
  assert.equal(safeEqual(undefined, 'x'), false);
  assert.equal(digest('x').length, 64);
});
test('hospital validation requires coordinates and contact', () => {
  assert.throws(() =>
    parse(hospitalSchema, { name: 'Test', location_text: 'Vellore', contact_info: '0416' }),
  );
});
