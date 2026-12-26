import 'dotenv/config';
export const config = {
  port: Number(process.env.PORT || 8000),
  host: process.env.HOST || '127.0.0.1',
  databaseUrl: process.env.DATABASE_URL,
  mongoUri: process.env.MONGODB_URI,
  origin: process.env.APP_ORIGIN || 'http://localhost:8000',
  secureCookie: process.env.COOKIE_SECURE === 'true',
  // Number of reverse proxies in front of the app (e.g. 1 on Render) so client IPs are
  // read from X-Forwarded-For; leave unset when the app is reached directly.
  trustProxy: Number(process.env.TRUST_PROXY || 0),
  expiryInterval: Number(process.env.EXPIRY_INTERVAL_MS || 60000),
};
export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
