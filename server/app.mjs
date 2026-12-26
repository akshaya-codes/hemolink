import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { EventEmitter } from 'node:events';
import { z } from 'zod';
import { config, BLOOD_TYPES } from './config.mjs';
import {
  parse,
  ApiError,
  dispatchSchema,
  hospitalSchema,
  donorSchema,
  bagSchema,
  loginSchema,
} from './validation.mjs';
import { verifyPassword, hashPassword, token, digest, safeEqual, maskPhone } from './security.mjs';
import { dispatchBlood } from './dispatch.mjs';
import { expireStock, receiveBags, changeBagStatus } from './inventory.mjs';
import { matchWithExpansion } from './matching.mjs';

export function createApp({ pool, Donor, mongo, staticDir = resolve('dist'), allowOrigins = [] }) {
  const app = express();
  const bus = new EventEmitter();
  bus.setMaxListeners(200);
  const publish = (event, data) => bus.emit('change', { event, data });
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      strictTransportSecurity: config.secureCookie ? undefined : false,
    }),
  );
  app.use((req, res, next) => {
    req.traceId = randomUUID();
    res.set('X-Request-ID', req.traceId);
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use((req, res, next) => {
    const origin = req.get('Origin');
    const allowed = new Set([config.origin, ...allowOrigins]);
    if (origin && !allowed.has(origin))
      return next(new ApiError(403, 'Cross-origin requests are not allowed.'));
    next();
  });
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  const cookieOptions = {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.secureCookie,
    path: '/',
    maxAge: 8 * 60 * 60 * 1000,
  };
  const loginLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many sign-in attempts. Try again later.' },
  });
  const mutationLimit = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a minute.' },
  });
  app.get('/api/health', async (req, res) => {
    const checks = await Promise.allSettled([pool.query('SELECT 1'), mongo.db.admin().ping()]);
    const postgres = checks[0].status === 'fulfilled',
      mongodb = checks[1].status === 'fulfilled';
    res.status(postgres && mongodb ? 200 : 503).json({
      status: postgres && mongodb ? 'ok' : 'degraded',
      postgres,
      mongodb,
      application: 'HemoLink',
      alerts: 'simulation',
    });
  });
  app.post('/api/auth/login', loginLimit, async (req, res) => {
    const data = parse(loginSchema, req.body);
    const user = (
      await pool.query('SELECT * FROM app_users WHERE email=$1 AND active=TRUE', [data.email])
    ).rows[0];
    if (!user || !(await verifyPassword(data.password, user.password_hash))) {
      if (!user) await hashPassword(data.password);
      throw new ApiError(401, 'Invalid email or password.');
    }
    const value = token(),
      csrf = token();
    await pool.query('DELETE FROM sessions WHERE expires_at<=now()');
    await pool.query(
      "INSERT INTO sessions(token_hash,user_id,csrf_token,expires_at) VALUES($1,$2,$3,now()+interval '8 hours')",
      [digest(value), user.user_id, csrf],
    );
    res.cookie('hemolink_session', value, cookieOptions);
    res.json({
      user: { user_id: user.user_id, name: user.name, email: user.email, role: user.role },
      csrf,
    });
  });
  app.use('/api', async (req, res, next) => {
    const value = req.cookies.hemolink_session || '';
    const session = (
      await pool.query(
        'SELECT u.user_id,u.name,u.email,u.role,s.csrf_token,s.expires_at FROM sessions s JOIN app_users u USING(user_id) WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active=TRUE',
        [digest(value)],
      )
    ).rows[0];
    if (!session) throw new ApiError(401, 'Sign in to continue.');
    req.user = session;
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (req.get('Content-Type')?.split(';')[0] !== 'application/json')
        throw new ApiError(415, 'Send application/json.');
      if (!safeEqual(req.get('X-CSRF-Token'), session.csrf_token))
        throw new ApiError(403, 'CSRF token is missing or invalid.');
    }
    next();
  });
  app.use('/api', (req, res, next) =>
    ['GET', 'HEAD'].includes(req.method) ? next() : mutationLimit(req, res, next),
  );
  const write = (req, res, next) =>
    req.user.role === 'viewer' ? next(new ApiError(403, 'Operator access is required.')) : next();
  const admin = (req, res, next) =>
    req.user.role !== 'admin'
      ? next(new ApiError(403, 'Administrator access is required.'))
      : next();
  const numeric = (req) => {
    const n = Number(req.params.id);
    if (!Number.isSafeInteger(n) || n < 1) throw new ApiError(400, 'Invalid record ID.');
    return n;
  };
  app.get('/api/auth/me', (req, res) => {
    const { csrf_token, expires_at, ...user } = req.user;
    res.json({ user, csrf: csrf_token });
  });
  app.post('/api/auth/logout', async (req, res) => {
    await pool.query('DELETE FROM sessions WHERE token_hash=$1', [
      digest(req.cookies.hemolink_session),
    ]);
    res.clearCookie('hemolink_session', cookieOptions).json({ ok: true });
  });
  app.get('/api/hospitals', async (req, res) =>
    res.json({ hospitals: (await pool.query('SELECT * FROM hospitals ORDER BY name')).rows }),
  );
  app.post('/api/hospitals', admin, async (req, res) => {
    const d = parse(hospitalSchema, req.body);
    const row = (
      await pool.query(
        'INSERT INTO hospitals(name,location_text,contact_info,longitude,latitude,active) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',
        [d.name, d.location_text, d.contact_info, d.longitude, d.latitude, d.active],
      )
    ).rows[0];
    publish('hospitals', {});
    res.status(201).json(row);
  });
  app.patch('/api/hospitals/:id', admin, async (req, res) => {
    const d = parse(hospitalSchema, req.body);
    const row = (
      await pool.query(
        'UPDATE hospitals SET name=$1,location_text=$2,contact_info=$3,longitude=$4,latitude=$5,active=$6 WHERE hospital_id=$7 RETURNING *',
        [d.name, d.location_text, d.contact_info, d.longitude, d.latitude, d.active, numeric(req)],
      )
    ).rows[0];
    if (!row) throw new ApiError(404, 'Hospital not found.');
    publish('hospitals', {});
    res.json(row);
  });
  app.get('/api/inventory', async (req, res) => {
    await expireStock(pool);
    const summary = (
      await pool.query(
        "SELECT blood_type,count(*)::int total,count(*) FILTER(WHERE is_available AND expiry_date>=CURRENT_DATE)::int available,count(*) FILTER(WHERE is_available AND expiry_date BETWEEN CURRENT_DATE AND CURRENT_DATE+7)::int expiring_soon,count(*) FILTER(WHERE status='dispatched')::int dispatched,count(*) FILTER(WHERE status='expired')::int expired,count(*) FILTER(WHERE status='quarantined')::int quarantined,min(expiry_date) FILTER(WHERE is_available) next_expiry FROM blood_bags GROUP BY blood_type",
      )
    ).rows;
    res.json({
      inventory: BLOOD_TYPES.map(
        (t) =>
          summary.find((r) => r.blood_type === t) || {
            blood_type: t,
            total: 0,
            available: 0,
            expiring_soon: 0,
            dispatched: 0,
            expired: 0,
            quarantined: 0,
            next_expiry: null,
          },
      ),
    });
  });
  app.get('/api/bags', async (req, res) => {
    await expireStock(pool);
    const blood = req.query.blood_type || null,
      status = req.query.status || null;
    if (blood && !BLOOD_TYPES.includes(blood)) throw new ApiError(400, 'Invalid blood type.');
    if (status && !['available', 'dispatched', 'expired', 'quarantined'].includes(status))
      throw new ApiError(400, 'Invalid bag status.');
    res.json({
      bags: (
        await pool.query(
          'SELECT * FROM blood_bags WHERE ($1::text IS NULL OR blood_type=$1) AND ($2::text IS NULL OR status=$2) ORDER BY expiry_date,bag_id LIMIT 1000',
          [blood, status],
        )
      ).rows,
    });
  });
  app.post('/api/bags', write, async (req, res) => {
    const bags = await receiveBags(pool, parse(bagSchema, req.body), req.user);
    publish('inventory', {});
    res.status(201).json({ bags, count: bags.length });
  });
  app.patch('/api/bags/:id', write, async (req, res) => {
    const d = parse(z.object({ status: z.enum(['available', 'quarantined']) }).strict(), req.body);
    const result = await changeBagStatus(pool, numeric(req), d.status, req.user);
    publish('inventory', {});
    res.json(result);
  });
  app.post('/api/inventory/expire', admin, async (req, res) => {
    const count = await expireStock(pool);
    publish('inventory', {});
    res.json({ count });
  });
  app.post('/api/dispatch', write, async (req, res) => {
    const result = await dispatchBlood(
      { pool, Donor, publish },
      parse(dispatchSchema, req.body),
      req.get('Idempotency-Key'),
      req.user,
    );
    res.status(result.status).json(result.body);
  });
  app.get('/api/requests', async (req, res) =>
    res.json({
      requests: (
        await pool.query(
          'SELECT r.request_id,r.hospital_id,r.blood_type,r.quantity_requested,r.priority,r.notes,r.status,r.created_at,r.completed_at,h.name hospital_name,u.name created_by_name FROM requests r JOIN hospitals h USING(hospital_id) JOIN app_users u ON u.user_id=r.created_by ORDER BY r.created_at DESC LIMIT 500',
        )
      ).rows,
    }),
  );
  app.get('/api/requests/:id', async (req, res) => {
    const r = (
      await pool.query(
        'SELECT r.*,h.name hospital_name FROM requests r JOIN hospitals h USING(hospital_id) WHERE request_id=$1',
        [numeric(req)],
      )
    ).rows[0];
    if (!r) throw new ApiError(404, 'Request not found.');
    if (req.user.role === 'viewer' && r.response_json?.donors)
      r.response_json.donors = r.response_json.donors.map((d) => ({
        ...d,
        phone: maskPhone(d.phone),
        health_flags: undefined,
      }));
    delete r.idempotency_key;
    res.json(r);
  });
  app.post('/api/requests/:id/retry-matching', write, async (req, res) => {
    const rid = numeric(req);
    const c = await pool.connect();
    try {
      await c.query('SELECT pg_advisory_lock($1::bigint)', [rid]);
      const r = (
        await c.query(
          'SELECT r.*,h.name,h.longitude,h.latitude FROM requests r JOIN hospitals h USING(hospital_id) WHERE request_id=$1',
          [rid],
        )
      ).rows[0];
      if (!r) throw new ApiError(404, 'Request not found.');
      if (!['matching_unavailable', 'no_donors', 'awaiting_donors'].includes(r.status))
        throw new ApiError(409, 'Only shortage requests can retry donor matching.');
      const matching = await matchWithExpansion(Donor, r, r.blood_type);
      const body = {
        ...r.response_json,
        ...matching,
        outcome: matching.donors.length ? 'awaiting_donors' : 'no_donors',
        message: 'Donor matching refreshed. Inventory remains unchanged.',
      };
      await c.query(
        'UPDATE requests SET status=$1,response_json=$2,response_status=200 WHERE request_id=$3',
        [body.outcome, body, rid],
      );
      publish('requests', {});
      res.json(body);
    } finally {
      await c.query('SELECT pg_advisory_unlock($1::bigint)', [rid]).catch(() => {});
      c.release();
    }
  });
  app.get('/api/donors', async (req, res) => {
    const filter = {};
    if (req.query.blood_group) {
      if (!BLOOD_TYPES.includes(req.query.blood_group))
        throw new ApiError(400, 'Invalid blood group.');
      filter.blood_group = req.query.blood_group;
    }
    const docs = await Donor.find(filter).sort({ name: 1 }).limit(500).lean();
    res.json({
      donors: docs.map((d) =>
        req.user.role === 'viewer'
          ? { ...d, phone: maskPhone(d.phone), health_flags: undefined }
          : d,
      ),
    });
  });
  app.post('/api/donors', write, async (req, res) => {
    const d = parse(donorSchema, req.body);
    const { longitude, latitude, ...profile } = d;
    const donor = await Donor.create({
      ...profile,
      location: { type: 'Point', coordinates: [longitude, latitude] },
    });
    publish('donors', {});
    res.status(201).json(donor);
  });
  app.patch('/api/donors/:id', write, async (req, res) => {
    if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw new ApiError(400, 'Invalid donor ID.');
    const d = parse(donorSchema, req.body);
    const { longitude, latitude, ...profile } = d;
    const donor = await Donor.findByIdAndUpdate(
      req.params.id,
      { $set: { ...profile, location: { type: 'Point', coordinates: [longitude, latitude] } } },
      { new: true, runValidators: true },
    );
    if (!donor) throw new ApiError(404, 'Donor not found.');
    publish('donors', {});
    res.json(donor);
  });
  app.get('/api/donors/nearby/:id', async (req, res) => {
    const h = (await pool.query('SELECT * FROM hospitals WHERE hospital_id=$1', [numeric(req)]))
      .rows[0];
    if (!h) throw new ApiError(404, 'Hospital not found.');
    if (!BLOOD_TYPES.includes(req.query.blood_type))
      throw new ApiError(400, 'Select a blood type.');
    const result = await matchWithExpansion(Donor, h, req.query.blood_type);
    if (req.user.role === 'viewer')
      result.donors = result.donors.map((d) => ({
        ...d,
        phone: maskPhone(d.phone),
        health_flags: undefined,
      }));
    res.json(result);
  });
  app.post('/api/requests/:id/alerts', write, async (req, res) => {
    const rid = numeric(req);
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const r = (await c.query('SELECT * FROM requests WHERE request_id=$1 FOR UPDATE', [rid]))
        .rows[0];
      if (!r) throw new ApiError(404, 'Request not found.');
      if (r.status !== 'awaiting_donors')
        throw new ApiError(409, 'No matched donors available for this request.');
      const ids = (r.response_json?.donors || []).map((d) => d._id);
      const donors = await Donor.find({
        _id: { $in: ids },
        available: true,
        consent_to_contact: true,
      }).lean();
      let count = 0;
      for (const d of donors) {
        count += (
          await c.query(
            'INSERT INTO alert_simulations(request_id,donor_id,donor_name,phone_masked,message) VALUES($1,$2,$3,$4,$5) ON CONFLICT(request_id,donor_id) DO NOTHING',
            [
              rid,
              d._id.toString(),
              d.name,
              maskPhone(d.phone),
              `SIMULATION: ${r.blood_type} donor requested for request #${rid}. Contact the hospital for screening.`,
            ],
          )
        ).rowCount;
      }
      await c.query('COMMIT');
      publish('alerts', { request_id: rid });
      res.json({
        count,
        mode: 'simulation',
        message: `${count} simulated alerts recorded. No SMS was sent.`,
      });
    } catch (err) {
      await c.query('ROLLBACK');
      throw err;
    } finally {
      c.release();
    }
  });
  app.get('/api/alerts', async (req, res) =>
    res.json({
      alerts: (
        await pool.query(
          'SELECT a.*,h.name hospital_name FROM alert_simulations a JOIN requests r USING(request_id) JOIN hospitals h USING(hospital_id) ORDER BY simulated_at DESC LIMIT 500',
        )
      ).rows,
    }),
  );
  app.get('/api/audit', async (req, res) => {
    const type = req.query.blood_type || null;
    if (type && !BLOOD_TYPES.includes(type)) throw new ApiError(400, 'Invalid blood type.');
    res.json({
      events: (
        await pool.query(
          'SELECT a.*,b.barcode,h.name hospital_name,u.name actor_name FROM audit_events a JOIN blood_bags b USING(bag_id) LEFT JOIN hospitals h ON h.hospital_id=a.hospital_id LEFT JOIN app_users u ON u.user_id=a.actor_id WHERE ($1::text IS NULL OR a.blood_type=$1) ORDER BY event_timestamp DESC,event_id DESC LIMIT 500',
          [type],
        )
      ).rows,
    });
  });
  app.get('/api/dashboard', async (req, res) => {
    await expireStock(pool);
    const stock = (
      await pool.query(
        "SELECT count(*) FILTER(WHERE is_available)::int available,count(*) FILTER(WHERE is_available AND expiry_date<=CURRENT_DATE+7)::int expiring,count(*) FILTER(WHERE status='dispatched')::int dispatched FROM blood_bags",
      )
    ).rows[0];
    const requests = (
      await pool.query(
        "SELECT count(*)::int total,count(*) FILTER(WHERE status='dispatched')::int fulfilled,count(*) FILTER(WHERE status IN ('awaiting_donors','no_donors','matching_unavailable','pending'))::int pending FROM requests",
      )
    ).rows[0];
    res.json({
      ...stock,
      requests,
      donors: await Donor.countDocuments({ available: true, consent_to_contact: true }),
      hospitals: (await pool.query('SELECT count(*)::int n FROM hospitals WHERE active')).rows[0].n,
      trend: (
        await pool.query(
          "SELECT to_char(created_at,'YYYY-MM-DD') AS activity_date,count(*)::int requests,sum(quantity_requested)::int units FROM requests WHERE created_at>=now()-interval '7 days' GROUP BY activity_date ORDER BY activity_date",
        )
      ).rows,
    });
  });
  app.get('/api/reports', async (req, res) =>
    res.json({
      hospitals: (
        await pool.query(
          "SELECT h.name,count(r.request_id)::int requests,coalesce(sum(r.quantity_requested) FILTER(WHERE r.status='dispatched'),0)::int units_dispatched FROM hospitals h LEFT JOIN requests r USING(hospital_id) GROUP BY h.hospital_id ORDER BY units_dispatched DESC",
        )
      ).rows,
      outcomes: (
        await pool.query(
          'SELECT status,count(*)::int count FROM requests GROUP BY status ORDER BY status',
        )
      ).rows,
    }),
  );
  app.get('/api/export/:kind', async (req, res) => {
    let rows;
    if (req.params.kind === 'inventory')
      rows = (
        await pool.query(
          'SELECT barcode,blood_type,collected_date,expiry_date,status FROM blood_bags ORDER BY expiry_date',
        )
      ).rows;
    else if (req.params.kind === 'requests')
      rows = (
        await pool.query(
          'SELECT request_id,hospital_id,blood_type,quantity_requested,status,created_at FROM requests ORDER BY request_id',
        )
      ).rows;
    else if (req.params.kind === 'audit')
      rows = (
        await pool.query(
          'SELECT event_id,bag_id,blood_type,hospital_id,request_id,event_type,event_timestamp FROM audit_events ORDER BY event_id',
        )
      ).rows;
    else throw new ApiError(404, 'Export not found.');
    const cell = (value) => {
      let s = value instanceof Date ? value.toISOString() : String(value ?? '');
      if (/^[=+\-@]/.test(s.trimStart())) s = "'" + s;
      return '"' + s.replaceAll('"', '""') + '"';
    };
    const keys = rows.length ? Object.keys(rows[0]) : ['No records'];
    res
      .type('text/csv')
      .attachment(`hemolink-${req.params.kind}.csv`)
      .send(
        [keys.map(cell).join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join(
          '\r\n',
        ),
      );
  });
  app.get('/api/events', (req, res) => {
    res.set({
      'Content-Type': 'text/event-stream',
      Connection: 'keep-alive',
      'Cache-Control': 'no-cache',
    });
    res.flushHeaders();
    res.write('event: connected\ndata: {}\n\n');
    const onChange = (v) => res.write(`event: update\ndata: ${JSON.stringify(v)}\n\n`);
    bus.on('change', onChange);
    const timer = setInterval(() => res.write(': keepalive\n\n'), 25000);
    const remainingSession = Math.max(0, new Date(req.user.expires_at).getTime() - Date.now());
    const expires = setTimeout(() => res.end(), remainingSession);
    req.on('close', () => {
      clearInterval(timer);
      clearTimeout(expires);
      bus.off('change', onChange);
    });
  });
  app.use('/api', (req, res, next) => next(new ApiError(404, 'Endpoint not found.')));
  app.use(express.static(staticDir));
  app.get('/{*path}', (req, res) => res.sendFile(resolve(staticDir, 'index.html')));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    let status = err.status || 500,
      message = err.message,
      code = err.code || 'INTERNAL_ERROR';
    if (err.type === 'entity.parse.failed') {
      status = 400;
      message = 'Invalid JSON body.';
    } else if (err.code === '23505') {
      status = 409;
      message = 'A unique value already exists.';
    } else if (err.code === '23503') {
      status = 409;
      message = 'A related record is missing or still in use.';
    } else if (err.code === '55P03') {
      status = 409;
      message = 'Inventory is busy. Retry the same request key.';
    }
    if (status >= 500) {
      console.error(`[${req.traceId}]`, err);
      message = 'A service is unavailable. Try again with the same request key.';
    }
    res.status(status).json({ error: message, code, request_id: req.traceId });
  });
  return { app, publish };
}
