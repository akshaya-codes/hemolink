import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Droplets,
  LayoutDashboard,
  Package,
  HeartHandshake,
  Building2,
  ClipboardList,
  History,
  BarChart3,
  ArrowUpRight,
  Plus,
  Search,
  CheckCircle2,
  AlertTriangle,
  MapPin,
  Phone,
  Activity,
  ShieldCheck,
  LogOut,
  ArrowRight,
  Download,
  X,
  RefreshCw,
  Send,
  Clock,
  Loader2,
  Check,
  Shield,
  Map,
} from 'lucide-react';
import { api, setCsrf } from './api.js';
const TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const dt = (v) =>
  v
    ? new Date(v.length === 10 ? v + 'T12:00:00+05:30' : v).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      })
    : '—';
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const initials = (s) =>
  s
    .split(' ')
    .map((x) => x[0])
    .slice(0, 2)
    .join('');
const human = (s) => s.replaceAll('_', ' ');
function Tag({ value }) {
  return (
    <span
      className={
        'tag ' +
        (['available', 'dispatched', 'active', 'received', 'released'].includes(value)
          ? 'green'
          : ['expired', 'emergency', 'matching_unavailable'].includes(value)
            ? 'red'
            : ['quarantined', 'urgent', 'awaiting_donors', 'pending'].includes(value)
              ? 'amber'
              : 'blue')
      }
    >
      {human(value)}
    </span>
  );
}
function Btn({ children, icon: Icon, className = '', ...props }) {
  return (
    <button className={'btn ' + className} {...props}>
      {Icon && <Icon size={16} />} {children}
    </button>
  );
}
function Empty({ title = 'Nothing here yet', text = 'New records will appear here.' }) {
  return (
    <div className="empty">
      <Package size={28} />
      <strong>{title}</strong>
      <span>{text}</span>
    </div>
  );
}
function Table({ headers, rows }) {
  return rows.length ? (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty />
  );
}
function Head({ title, description, children }) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">BLOOD BANK & EMERGENCY DONOR NETWORK</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="flex wrap">{children}</div>
    </div>
  );
}
function Panel({ title, description, action, children, className = '' }) {
  return (
    <section className={'panel ' + className}>
      <div className="panel-head">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
function Export({ kind }) {
  return (
    <a className="btn compact" href={'/api/export/' + kind} download>
      <Download size={15} />
      Export CSV
    </a>
  );
}
function Field({
  label,
  name,
  type = 'text',
  defaultValue = '',
  children,
  full = false,
  ...props
}) {
  return (
    <div className={'field ' + (full ? 'full' : '')}>
      <label htmlFor={'field-' + name}>{label}</label>
      {children ? (
        <select id={'field-' + name} name={name} defaultValue={defaultValue} {...props}>
          {children}
        </select>
      ) : (
        <input
          id={'field-' + name}
          name={name}
          type={type}
          defaultValue={defaultValue ?? ''}
          {...props}
        />
      )}
    </div>
  );
}
function useLoad(path, revision) {
  const [data, setData] = useState(null),
    [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    setError('');
    api(path, { signal: c.signal })
      .then(setData)
      .catch((e) => {
        if (e.name !== 'AbortError') setError(e.message);
      });
    return () => c.abort();
  }, [path, revision]);
  return { data, error };
}
function Loading({ error }) {
  return error ? (
    <div className="notice error" role="alert">
      {error}
    </div>
  ) : (
    <div className="loading" role="status">
      <Loader2 className="spin" /> Loading…
    </div>
  );
}
const NAV = [
  ['overview', 'Overview', LayoutDashboard],
  ['dispatch', 'Emergency dispatch', Activity],
  ['inventory', 'Blood inventory', Package],
  ['donors', 'Donor network', HeartHandshake],
  ['hospitals', 'Hospitals', Building2],
  ['requests', 'Request history', ClipboardList],
  ['audit', 'Audit trail', History],
  ['reports', 'Reports', BarChart3],
  ['alerts', 'Alert simulations', Send],
];

export default function App() {
  const [user, setUser] = useState(null),
    [boot, setBoot] = useState(true),
    [view, setView] = useState(location.hash.slice(1) || 'overview'),
    [revision, setRevision] = useState(0),
    [message, setMessage] = useState(null),
    [modal, setModal] = useState(null),
    [connected, setConnected] = useState(false);
  const toastTimer = useRef();
  const notify = useCallback((text, error = false) => {
    setMessage({ text, error });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setMessage(null), 6500);
  }, []);
  const refresh = useCallback(() => setRevision((r) => r + 1), []);
  useEffect(() => {
    api('/auth/me')
      .then((d) => {
        setUser(d.user);
        setCsrf(d.csrf);
      })
      .catch(() => {})
      .finally(() => setBoot(false));
    const onHash = () => {
      setView(location.hash.slice(1) || 'overview');
      setModal(null);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    if (!user) return;
    const stream = new EventSource('/api/events');
    stream.addEventListener('connected', () => setConnected(true));
    stream.addEventListener('update', refresh);
    stream.onerror = () => setConnected(false);
    return () => stream.close();
  }, [user, refresh]);
  const go = (next) => {
    location.hash = next;
  };
  const signIn = (d) => {
    setUser(d.user);
    setCsrf(d.csrf);
    refresh();
  };
  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST', body: {} });
      setUser(null);
      setCsrf('');
      setConnected(false);
      setModal(null);
    } catch (e) {
      notify(e.message, true);
    }
  }
  const props = { user, revision, refresh, notify, setModal, go };
  const views = {
    overview: Overview,
    dispatch: Dispatch,
    inventory: Inventory,
    donors: Donors,
    hospitals: Hospitals,
    requests: Requests,
    audit: Audit,
    reports: Reports,
    alerts: Alerts,
  };
  const Page = views[view] || Overview;
  if (boot)
    return (
      <div className="initial-loading">
        <Droplets /> Opening HemoLink…
      </div>
    );
  if (!user) return <Login onLogin={signIn} />;
  return (
    <>
      <div className="layout">
        <aside className="sidebar">
          <a className="brand" href="#overview">
            <div className="brand-icon">
              <Droplets size={21} />
            </div>
            <span>
              Hemo<span>Link</span>
            </span>
          </a>
          <div className="nav-caption">Workspace</div>
          <nav aria-label="Main navigation">
            {NAV.map(([id, label, Icon]) => (
              <a
                key={id}
                className={view === id ? 'active' : ''}
                href={'#' + id}
                title={label}
                aria-current={view === id ? 'page' : undefined}
              >
                <Icon size={18} />
                <span>{label}</span>
                {id === 'dispatch' && <span className="nav-dot" />}
              </a>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="system-pulse">
              <span className={'pulse ' + (connected ? '' : 'offline')} />
              <div>
                <strong>
                  {connected ? 'Live inventory connected' : 'Reconnecting live updates'}
                </strong>
                <small>PostgreSQL + MongoDB</small>
              </div>
            </div>
            <div className="sidebar-note">
              Every unit counts.
              <br />
              Every connection matters.
            </div>
          </div>
        </aside>
        <div className="workspace">
          <header className="topbar">
            <div className="breadcrumb">
              Workspace <span>/</span>{' '}
              <strong>{NAV.find((n) => n[0] === view)?.[1] || 'Overview'}</strong>
            </div>
            <div className="flex">
              <span className="date-label">{dt(new Date().toISOString())}</span>
              <span className="demo-label">Academic demo</span>
              <div className="divider" />
              <div className="user">
                <div className="avatar">{initials(user.name)}</div>
                <div>
                  <strong>{user.name}</strong>
                  <small>{user.role}</small>
                </div>
              </div>
              <button className="icon-btn" onClick={logout} aria-label="Sign out" title="Sign out">
                <LogOut size={19} />
              </button>
            </div>
          </header>
          <main>
            <Page {...props} />
            <footer>
              <span>HemoLink · Blood Bank & Emergency Donor Network</span>
              <span>BCSE302P · Polyglot persistence</span>
            </footer>
          </main>
        </div>
      </div>
      {modal && <Modal config={modal} {...props} onClose={() => setModal(null)} />}
      <div
        className={'toast ' + (message ? 'visible' : '') + (message?.error ? ' bad' : '')}
        role="status"
        aria-live="polite"
      >
        {message?.text}
      </div>
    </>
  );
}
function Login({ onLogin }) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function login(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const d = Object.fromEntries(new FormData(e.currentTarget));
      onLogin(await api('/auth/login', { method: 'POST', body: d }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function demo(role) {
    const form = document.getElementById('login-form');
    const credentials = {
      admin: ['admin@hemolink.local', 'DemoAdmin!2026'],
      operator: ['staff@hemolink.local', 'DemoStaff!2026'],
      viewer: ['viewer@hemolink.local', 'DemoView!2026'],
    };
    form.elements.email.value = credentials[role][0];
    form.elements.password.value = credentials[role][1];
    form.requestSubmit();
  }
  return (
    <div className="login-layout">
      <section className="login-story">
        <div className="brand">
          <div className="brand-icon">
            <Droplets />
          </div>
          <span>HemoLink</span>
        </div>
        <div className="eyebrow">CONNECTED CARE. COORDINATED RESPONSE.</div>
        <h1>
          The right unit.
          <br />
          The right moment.
          <br />A stronger network.
        </h1>
        <p>
          A shared workspace for blood inventory and nearby donor connections. Built to make each
          response more coordinated.
        </p>
        <div className="login-art" aria-hidden="true">
          <div className="art-ring ring1" />
          <div className="art-ring ring2" />
          <div className="art-drop">
            <Droplets size={86} />
          </div>
          <span className="art-node node1">
            <HeartHandshake />
          </span>
          <span className="art-node node2">
            <Building2 />
          </span>
          <span className="art-node node3">
            <Activity />
          </span>
        </div>
        <small>DATABASE SYSTEMS LAB · BCSE302P</small>
      </section>
      <section className="login-form-side">
        <div className="login-box">
          <div className="eyebrow">WELCOME TO HEMOLINK</div>
          <h2>Your network. Connected.</h2>
          <p>Sign in to your blood bank workspace.</p>
          <form id="login-form" onSubmit={login}>
            <Field
              label="Email address"
              name="email"
              type="email"
              required
              autoComplete="username"
            />
            <Field
              label="Password"
              name="password"
              type="password"
              required
              maxLength={128}
              autoComplete="current-password"
            />
            <div className="error-text" role="alert">
              {error}
            </div>
            <Btn className="primary wide" type="submit" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
              <ArrowRight size={17} />
            </Btn>
          </form>
          <div className="demo-block">
            <p>Explore the synthetic sample data</p>
            <div className="flex">
              <Btn disabled={busy} onClick={() => demo('admin')}>
                Admin demo
              </Btn>
              <Btn disabled={busy} onClick={() => demo('operator')}>
                Staff demo
              </Btn>
              <Btn disabled={busy} onClick={() => demo('viewer')}>
                Viewer demo
              </Btn>
            </div>
            <small>Demonstration only. Alerts are simulated.</small>
          </div>
        </div>
      </section>
    </div>
  );
}
function Stats({ items }) {
  return (
    <div className="metrics">
      {items.map(([label, value, note, Icon]) => (
        <div className="metric" key={label}>
          <div className="metric-top">
            <span>{label}</span>
            <span className="metric-icon">
              <Icon size={19} />
            </span>
          </div>
          <div className="metric-value">{value}</div>
          <span className="metric-note">{note}</span>
        </div>
      ))}
    </div>
  );
}
function BloodGrid({ inventory, small = false }) {
  return (
    <div className={'blood-grid ' + (small ? 'small-grid' : '')}>
      {inventory.map((b) => (
        <div className={'blood-card ' + (b.available < 4 ? 'low' : '')} key={b.blood_type}>
          <div className="flex between">
            <span className="blood-type">{b.blood_type}</span>
            <Droplets size={18} />
          </div>
          <div className="blood-number">
            {b.available}
            <small> units</small>
          </div>
          <div className="blood-meta">
            <span
              className={
                'stock-dot ' +
                (b.available === 0 ? 'empty-stock' : b.available < 4 ? 'low-stock' : '')
              }
            />
            {b.available === 0 ? 'No stock' : b.available < 4 ? 'Low stock' : 'In stock'}
            {b.expiring_soon > 0 && (
              <span className="expiry-count">{b.expiring_soon} due soon</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
function Overview(p) {
  const { data: d, error } = useLoad('/dashboard', p.revision),
    { data: i } = useLoad('/inventory', p.revision),
    { data: r } = useLoad('/requests', p.revision);
  if (!d) return <Loading error={error} />;
  return (
    <>
      <Head
        title="Ready for the moments that matter."
        description="A clear view of your inventory, requests, and donor network."
      >
        <Btn className="primary" icon={Plus} onClick={() => p.go('dispatch')}>
          New emergency request
        </Btn>
      </Head>
      <section className="hero">
        <div>
          <span className="hero-eyebrow">
            <span className="pulse" /> YOUR RESPONSE NETWORK, IN ONE PLACE
          </span>
          <h2>
            A faster connection.
            <br />A more coordinated response.
          </h2>
          <p>
            {d.donors} available, consenting donors in your network.
            <br />
            Keep inventory moving and bring help closer.
          </p>
          <Btn className="light" icon={ArrowUpRight} onClick={() => p.go('dispatch')}>
            Open emergency dispatch
          </Btn>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-orbit" />
          <div className="hero-drop">
            <Droplets size={68} />
          </div>
          <span className="hero-node hnode1">
            <Building2 size={23} />
          </span>
          <span className="hero-node hnode2">
            <HeartHandshake size={25} />
          </span>
          <span className="hero-node hnode3">
            <Activity size={25} />
          </span>
        </div>
      </section>
      <Stats
        items={[
          ['Available units', d.available, 'Ready for FEFO allocation', Droplets],
          ['Active donors', d.donors, 'Consented and available', HeartHandshake],
          [
            'Open requests',
            d.requests.pending,
            `${d.requests.fulfilled} requests fulfilled`,
            ClipboardList,
          ],
          ['Expiring soon', d.expiring, 'Within the next 7 days', Clock],
        ]}
      />
      <Panel
        title="Blood availability"
        description="Live stock across all eight blood groups."
        action={
          <a className="text-link" href="#inventory">
            View inventory <ArrowUpRight size={14} />
          </a>
        }
      >
        <div className="panel-body">{i && <BloodGrid inventory={i.inventory} small />}</div>
      </Panel>
      <div className="grid-2 section-space">
        <Panel
          title="Recent requests"
          description="The latest activity across the network."
          action={
            <a className="text-link" href="#requests">
              View all
            </a>
          }
        >
          <Table
            headers={['Hospital', 'Blood / units', 'Status']}
            rows={(r?.requests || []).slice(0, 5).map((x) => [
              <>
                <strong>{x.hospital_name}</strong>
                <small>
                  {dt(x.created_at)} · Request #{x.request_id}
                </small>
              </>,
              <>
                <span className="type-pill">{x.blood_type}</span> {x.quantity_requested} units
              </>,
              <Tag value={x.status} />,
            ])}
          />
        </Panel>
        <Panel title="A shared response" description="Two databases, one coordinated workflow.">
          <div className="panel-body">
            <div className="workflow-item">
              <span className="workflow-icon">
                <ShieldCheck />
              </span>
              <div>
                <h3>Allocate with confidence</h3>
                <p>FEFO selection and row locks keep physical units from being allocated twice.</p>
              </div>
            </div>
            <div className="workflow-item">
              <span className="workflow-icon warm">
                <MapPin />
              </span>
              <div>
                <h3>Bring the network closer</h3>
                <p>MongoDB finds matching donors nearby when the requested stock falls short.</p>
              </div>
            </div>
            <div className="mini-note">Exact blood group matching · Simulated alerts</div>
          </div>
        </Panel>
      </div>
    </>
  );
}
function Dispatch(p) {
  const { data: h, error } = useLoad('/hospitals', p.revision),
    { data: i } = useLoad('/inventory', p.revision);
  const [hospital, setHospital] = useState(''),
    [type, setType] = useState('O-'),
    [quantity, setQuantity] = useState(2),
    [priority, setPriority] = useState('emergency'),
    [notes, setNotes] = useState(''),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState(null),
    [err, setErr] = useState('');
  const key = useRef(crypto.randomUUID());
  const [networkUncertain, setNetworkUncertain] = useState(false);
  useEffect(() => {
    if (!hospital && h?.hospitals.length)
      setHospital(String(h.hospitals.find((x) => x.active)?.hospital_id || ''));
  }, [h, hospital]);
  function changed(setter, value) {
    setter(value);
    key.current = crypto.randomUUID();
    setResult(null);
    setNetworkUncertain(false);
  }
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const d = await api('/dispatch', {
        method: 'POST',
        key: key.current,
        body: {
          hospital_id: Number(hospital),
          blood_type: type,
          quantity_requested: Number(quantity),
          priority,
          notes,
        },
      });
      setResult(d);
      setNetworkUncertain(false);
      p.refresh();
      if (d.outcome === 'dispatched') p.notify('Allocation committed. Live inventory updated.');
    } catch (e) {
      setErr(e.message);
      setNetworkUncertain(true);
    } finally {
      setBusy(false);
    }
  }
  const current = i?.inventory.find((b) => b.blood_type === type);
  return (
    <>
      <Head
        title="Emergency dispatch"
        description="Allocate available stock or connect with matching donors nearby."
      />
      <div className="dispatch-layout">
        <Panel title="Create a request" description="Select a hospital and the units needed.">
          <form className="panel-body" onSubmit={submit}>
            <div className="field">
              <label htmlFor="dispatch-hospital">Requesting hospital</label>
              <select
                id="dispatch-hospital"
                value={hospital}
                required
                onChange={(e) => changed(setHospital, e.target.value)}
              >
                {!h && <option value="">Loading hospitals…</option>}
                {h?.hospitals
                  .filter((x) => x.active)
                  .map((x) => (
                    <option value={x.hospital_id} key={x.hospital_id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="field section-space">
              <label>Blood group</label>
              <div className="type-selector" role="group" aria-label="Requested blood group">
                {TYPES.map((t) => (
                  <button
                    className={type === t ? 'selected' : ''}
                    type="button"
                    key={t}
                    aria-pressed={type === t}
                    onClick={() => changed(setType, t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="form-grid section-space">
              <div className="field">
                <label htmlFor="dispatch-quantity">Quantity (units)</label>
                <input
                  id="dispatch-quantity"
                  type="number"
                  value={quantity}
                  required
                  min="1"
                  max="100"
                  onChange={(e) => changed(setQuantity, e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="dispatch-priority">Priority</label>
                <select
                  id="dispatch-priority"
                  value={priority}
                  onChange={(e) => changed(setPriority, e.target.value)}
                >
                  <option value="emergency">Emergency</option>
                  <option value="urgent">Urgent</option>
                  <option value="routine">Routine</option>
                </select>
              </div>
            </div>
            <div className="field section-space">
              <label htmlFor="dispatch-notes">Coordination note (optional)</label>
              <textarea
                id="dispatch-notes"
                placeholder="Add a brief operational note. Avoid patient identifiers."
                value={notes}
                maxLength={500}
                onChange={(e) => changed(setNotes, e.target.value)}
              />
            </div>
            <div className="dispatch-stock">
              <Droplets size={20} />
              <div>
                <strong>
                  {type}: {current?.available ?? '…'} units available
                </strong>
                <span>
                  {current?.next_expiry
                    ? 'Next expiry ' + dt(current.next_expiry)
                    : 'Donor search will be used if stock is insufficient.'}
                </span>
              </div>
              {current && current.available < quantity && <Tag value="awaiting_donors" />}
            </div>
            <div className="error-text" role="alert">
              {err || error}
            </div>
            <Btn
              type="submit"
              className="primary wide"
              disabled={busy || !hospital || p.user.role === 'viewer'}
              icon={busy ? Loader2 : Activity}
            >
              {busy
                ? 'Coordinating response…'
                : networkUncertain
                  ? 'Retry the same request'
                  : 'Request & allocate'}
            </Btn>
            <p className="helper-text">FEFO allocation · Atomic audit trail · 10 km donor search</p>
            {p.user.role === 'viewer' && (
              <p className="error-text">Viewer accounts have read-only access.</p>
            )}
          </form>
        </Panel>
        <div className="stack">
          {result ? (
            <DispatchResult result={result} {...p} />
          ) : (
            <Panel
              title="One request. Two paths."
              description="Your response appears here after submission."
            >
              <div className="panel-body">
                <div className="step">
                  <span>01</span>
                  <div>
                    <h3>Check physical inventory</h3>
                    <p>Lock the earliest-expiring available units in PostgreSQL.</p>
                  </div>
                </div>
                <div className="step">
                  <span>02</span>
                  <div>
                    <h3>Commit the whole allocation</h3>
                    <p>Sufficient units are dispatched and audited together.</p>
                  </div>
                </div>
                <div className="step">
                  <span>03</span>
                  <div>
                    <h3>Find nearby donors if short</h3>
                    <p>Rollback first. Search 10 km around the hospital, then 25 km if needed.</p>
                  </div>
                </div>
                <div className="screening-note">
                  <ShieldCheck size={17} />
                  Donor matches support coordination. Staff must confirm donor eligibility and
                  clinical suitability.
                </div>
              </div>
            </Panel>
          )}
          {i && (
            <Panel
              title="Network inventory"
              description="Available units, updated after allocation."
            >
              <div className="panel-body">
                <BloodGrid inventory={i.inventory} small />
              </div>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
function DispatchResult({ result: r, ...p }) {
  const [busy, setBusy] = useState(false);
  async function alert() {
    setBusy(true);
    try {
      const d = await api(`/requests/${r.request_id}/alerts`, { method: 'POST', body: {} });
      p.notify(d.message);
      p.refresh();
    } catch (e) {
      p.notify(e.message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel
      title={
        r.outcome === 'dispatched'
          ? 'Allocation confirmed'
          : r.outcome === 'matching_unavailable'
            ? 'Donor search unavailable'
            : 'Donor network response'
      }
      description={'Request #' + r.request_id}
      className="result-panel"
    >
      <div className="panel-body">
        <div className={'result-banner ' + (r.outcome === 'dispatched' ? 'success' : 'shortage')}>
          {r.outcome === 'dispatched' ? <CheckCircle2 /> : <AlertTriangle />}
          <div>
            <strong>
              {r.outcome === 'dispatched'
                ? `${r.quantity} units of ${r.blood_type} dispatched`
                : r.outcome === 'matching_unavailable'
                  ? 'Inventory unchanged'
                  : `${r.available_units} of ${r.quantity} units available`}
            </strong>
            <p>{r.message}</p>
          </div>
        </div>
        {r.replayed && (
          <div className="helper-text">Original response returned. No duplicate allocation.</div>
        )}
        {r.outcome === 'dispatched' ? (
          <>
            <Table
              headers={['Allocated bag', 'Blood group', 'Expiry']}
              rows={r.bags.map((b) => [b.barcode, b.blood_type, dt(b.expiry_date)])}
            />
            <div className="transaction-proof">
              <Check size={15} />
              Inventory update + audit events committed atomically
            </div>
          </>
        ) : (
          <>
            <div className="flex between section-space">
              <h3>{r.donors?.length || 0} nearby matching donors</h3>
              {r.radius_km && (
                <span className="radius-pill">
                  <MapPin size={13} />
                  {r.radius_km} km{r.expanded ? ' · expanded' : ''}
                </span>
              )}
            </div>
            {r.inventory_rolled_back && (
              <p className="helper-text">
                No units were deducted. Partial allocations are rolled back.
              </p>
            )}
            {r.donors?.length ? (
              <>
                <DonorMatches donors={r.donors} />
                <Btn
                  className="primary wide section-space"
                  icon={Send}
                  disabled={busy || p.user.role === 'viewer'}
                  onClick={alert}
                >
                  {busy ? 'Recording…' : 'Simulate donor alerts'}
                </Btn>
                <div className="helper-text center">
                  No real SMS is sent. Donors are matched by exact blood group.
                </div>
              </>
            ) : (
              <Empty
                title={
                  r.outcome === 'matching_unavailable'
                    ? 'Search temporarily unavailable'
                    : 'No nearby donors found'
                }
                text="Retry matching from request history or coordinate through your hospital."
              />
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
function DonorMatches({ donors }) {
  return (
    <div className="donor-matches">
      {donors.map((d) => (
        <article className="donor-match" key={d._id}>
          <div className="donor-avatar">{initials(d.name)}</div>
          <div>
            <strong>{d.name}</strong>
            <small>
              <Phone size={11} /> {d.phone}
            </small>
            <small>Last donation: {dt(d.health_flags?.last_donated)}</small>
          </div>
          <div className="donor-distance">
            <span className="type-pill">{d.blood_group}</span>
            <small>
              <MapPin size={11} />
              {d.distance_km} km
            </small>
          </div>
        </article>
      ))}
    </div>
  );
}
function Inventory(p) {
  const [type, setType] = useState(''),
    [status, setStatus] = useState('');
  const { data: i, error } = useLoad('/inventory', p.revision),
    { data: b } = useLoad(
      '/bags?' +
        new URLSearchParams({
          ...(type ? { blood_type: type } : {}),
          ...(status ? { status } : {}),
        }),
      p.revision,
    );
  return (
    <>
      <Head
        title="Blood inventory"
        description="Track each physical unit, its expiry, and its movement."
      >
        <Export kind="inventory" />
        {p.user.role !== 'viewer' && (
          <Btn
            className="primary"
            icon={Plus}
            onClick={() => p.setModal({ kind: 'bags', title: 'Receive blood units' })}
          >
            Receive units
          </Btn>
        )}
      </Head>
      {i ? <BloodGrid inventory={i.inventory} /> : <Loading error={error} />}
      <div className="toolbar section-space">
        <select
          aria-label="Filter inventory blood group"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">All blood groups</option>
          {TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select
          aria-label="Filter inventory status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All statuses</option>
          {['available', 'dispatched', 'expired', 'quarantined'].map((s) => (
            <option key={s} value={s}>
              {human(s)}
            </option>
          ))}
        </select>
        <span className="muted small">Sorted by earliest expiry · FEFO</span>
        {p.user.role === 'admin' && (
          <Btn
            className="compact"
            icon={RefreshCw}
            onClick={async () => {
              try {
                const d = await api('/inventory/expire', { method: 'POST', body: {} });
                p.notify(`${d.count} expired units marked.`);
                p.refresh();
              } catch (e) {
                p.notify(e.message, true);
              }
            }}
          >
            Run expiry check
          </Btn>
        )}
      </div>
      <Panel
        title="Blood bag register"
        description={`${b?.bags.length || 0} bags in view · maximum 1,000 records`}
      >
        <Table
          headers={['Bag barcode', 'Blood group', 'Collected', 'Expires', 'Status', 'Action']}
          rows={(b?.bags || []).map((x) => [
            <strong>{x.barcode}</strong>,
            <span className="type-pill">{x.blood_type}</span>,
            dt(x.collected_date),
            dt(x.expiry_date),
            <Tag value={x.status} />,
            p.user.role !== 'viewer' && ['available', 'quarantined'].includes(x.status) ? (
              <Btn
                className="compact"
                onClick={() =>
                  p.setModal({
                    kind: 'bag-status',
                    title: x.status === 'available' ? 'Quarantine this unit' : 'Release this unit',
                    data: x,
                  })
                }
              >
                {x.status === 'available' ? 'Quarantine' : 'Release'}
              </Btn>
            ) : (
              '—'
            ),
          ])}
        />
      </Panel>
      <div className="screening-note section-space">
        <Clock size={17} />
        Expired units are excluded before dispatch and marked by a scheduled expiry job. Expiry
        dates are recorded per bag.
      </div>
    </>
  );
}
function Donors(p) {
  const [type, setType] = useState(''),
    [search, setSearch] = useState('');
  const { data, error } = useLoad(
    '/donors' + (type ? '?blood_group=' + encodeURIComponent(type) : ''),
    p.revision,
  );
  const donors = (data?.donors || []).filter((d) =>
    d.name.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <Head
        title="The donor network"
        description="Bring a community of willing donors closer to your hospitals."
      >
        {p.user.role !== 'viewer' && (
          <Btn
            className="primary"
            icon={Plus}
            onClick={() => p.setModal({ kind: 'donor', title: 'Register a donor' })}
          >
            Register donor
          </Btn>
        )}
      </Head>
      <div className="toolbar">
        <div className="search">
          <Search size={17} />
          <input
            aria-label="Search donors"
            placeholder="Search donor name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          aria-label="Filter donor blood group"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">All blood groups</option>
          {TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <span className="muted small">{donors.length} donors</span>
      </div>
      {error && <Loading error={error} />}
      <div className="donor-grid">
        {donors.map((d) => (
          <article className="donor-card" key={d._id}>
            <div className="flex between">
              <div className="donor-avatar">{initials(d.name)}</div>
              <span className="type-pill big">{d.blood_group}</span>
            </div>
            <h3>{d.name}</h3>
            <p>
              <MapPin size={13} />
              {d.city || 'Vellore'} · {d.location.coordinates.map((n) => n.toFixed(3)).join(', ')}
            </p>
            <p>
              <Phone size={13} />
              {d.phone}
            </p>
            <div className="donor-card-bottom">
              <Tag value={d.available && d.consent_to_contact ? 'available' : 'inactive'} />
              {p.user.role !== 'viewer' && (
                <Btn
                  className="compact"
                  onClick={() =>
                    p.setModal({ kind: 'donor', title: 'Edit donor profile', data: d })
                  }
                >
                  View / edit
                </Btn>
              )}
            </div>
          </article>
        ))}
      </div>
      {data && !donors.length && <Empty title="No donors match this search" />}
      <div className="screening-note section-space">
        <ShieldCheck size={17} />
        Only available donors who consent to contact appear in nearby matches. Health flags are
        recorded for staff review, not automatic eligibility approval.
      </div>
    </>
  );
}
function Hospitals(p) {
  const { data, error } = useLoad('/hospitals', p.revision);
  return (
    <>
      <Head
        title="Partner hospitals"
        description="The receiving centres at the heart of your response network."
      >
        {p.user.role === 'admin' && (
          <Btn
            className="primary"
            icon={Plus}
            onClick={() => p.setModal({ kind: 'hospital', title: 'Add a hospital' })}
          >
            Add hospital
          </Btn>
        )}
      </Head>
      {!data ? (
        <Loading error={error} />
      ) : (
        <div className="hospital-grid">
          {data.hospitals.map((h) => (
            <article className="hospital-card" key={h.hospital_id}>
              <div className="hospital-icon">
                <Building2 size={25} />
              </div>
              <div>
                <h2>{h.name}</h2>
                <p>
                  <MapPin size={13} />
                  {h.location_text}
                </p>
                <p>
                  <Phone size={13} />
                  {h.contact_info}
                </p>
                <small>
                  {h.latitude.toFixed(4)}° N · {h.longitude.toFixed(4)}° E
                </small>
                <div className="flex section-space">
                  <Tag value={h.active ? 'active' : 'inactive'} />
                  {p.user.role === 'admin' && (
                    <Btn
                      className="compact"
                      onClick={() =>
                        p.setModal({ kind: 'hospital', title: 'Edit hospital', data: h })
                      }
                    >
                      Edit details
                    </Btn>
                  )}
                  <Btn className="compact" icon={ArrowUpRight} onClick={() => p.go('dispatch')}>
                    Request blood
                  </Btn>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
function Requests(p) {
  const { data, error } = useLoad('/requests', p.revision),
    [status, setStatus] = useState('');
  const requests = (data?.requests || []).filter((r) => !status || r.status === status);
  async function details(id) {
    try {
      const d = await api('/requests/' + id);
      p.setModal({ kind: 'request', title: 'Request #' + id, data: d });
    } catch (e) {
      p.notify(e.message, true);
    }
  }
  return (
    <>
      <Head
        title="Request history"
        description="Every request, its outcome, and the response that followed."
      >
        <Export kind="requests" />
      </Head>
      <div className="toolbar">
        <select
          aria-label="Filter request status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All outcomes</option>
          {['dispatched', 'awaiting_donors', 'no_donors', 'matching_unavailable', 'pending'].map(
            (s) => (
              <option value={s} key={s}>
                {human(s)}
              </option>
            ),
          )}
        </select>
        <span className="muted small">{requests.length} records · latest 500</span>
      </div>
      {error && <Loading error={error} />}
      <Panel title="Requests" description="Allocations and shortage responses are kept together.">
        <Table
          headers={['Request / date', 'Hospital', 'Blood / units', 'Priority', 'Outcome', 'Action']}
          rows={requests.map((r) => [
            <>
              <strong>REQ-{String(r.request_id).padStart(4, '0')}</strong>
              <small>{dt(r.created_at)}</small>
            </>,
            r.hospital_name,
            <>
              <span className="type-pill">{r.blood_type}</span> {r.quantity_requested} units
            </>,
            <Tag value={r.priority} />,
            <Tag value={r.status} />,
            <Btn className="compact" onClick={() => details(r.request_id)}>
              View response
            </Btn>,
          ])}
        />
      </Panel>
    </>
  );
}
function Audit(p) {
  const [type, setType] = useState('');
  const { data, error } = useLoad(
    '/audit' + (type ? '?blood_type=' + encodeURIComponent(type) : ''),
    p.revision,
  );
  return (
    <>
      <Head
        title="The audit trail"
        description="An ordered record of each unit’s receipt, expiry, and allocation."
      >
        <Export kind="audit" />
      </Head>
      <div className="toolbar">
        <select
          aria-label="Filter audit blood group"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">All blood groups</option>
          {TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <span className="muted small">Latest 500 events</span>
      </div>
      {error && <Loading error={error} />}
      <Panel
        title="Inventory events"
        description="Dispensing events are written inside the allocation transaction."
      >
        <Table
          headers={[
            'Timestamp (IST)',
            'Blood bag',
            'Blood group',
            'Event',
            'Hospital / request',
            'Actor',
          ]}
          rows={(data?.events || []).map((a) => [
            <>
              {dt(a.event_timestamp)}
              <small>
                {new Date(a.event_timestamp).toLocaleTimeString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                })}
              </small>
            </>,
            a.barcode,
            <span className="type-pill">{a.blood_type}</span>,
            <Tag value={a.event_type} />,
            <>
              {a.hospital_name || 'Blood bank'}
              <small>{a.request_id ? 'Request #' + a.request_id : '—'}</small>
            </>,
            a.actor_name || 'Expiry scheduler',
          ])}
        />
      </Panel>
    </>
  );
}
function Reports(p) {
  const { data: r, error } = useLoad('/reports', p.revision),
    { data: d } = useLoad('/dashboard', p.revision);
  if (!r || !d) return <Loading error={error} />;
  return (
    <>
      <Head
        title="Network insights"
        description="Understand the movement of stock and the requests behind it."
      >
        <Export kind="requests" />
      </Head>
      <Stats
        items={[
          ['Dispatched units', d.dispatched, 'Committed allocations', Droplets],
          [
            'Total requests',
            d.requests.total,
            `${d.requests.fulfilled} fulfilled from inventory`,
            ClipboardList,
          ],
          ['Partner hospitals', d.hospitals, 'Active receiving centres', Building2],
          ['Donor network', d.donors, 'Available and consented', HeartHandshake],
        ]}
      />
      <div className="grid-2">
        <Panel title="Hospital activity" description="Committed units allocated to each hospital.">
          <Table
            headers={['Hospital', 'Requests', 'Units dispatched']}
            rows={r.hospitals.map((h) => [h.name, h.requests, h.units_dispatched])}
          />
        </Panel>
        <Panel title="Request outcomes" description="Inventory allocation and donor fallback.">
          <div className="panel-body">
            {r.outcomes.length ? (
              r.outcomes.map((o) => (
                <div className="outcome-row" key={o.status}>
                  <Tag value={o.status} />
                  <div className="outcome-track">
                    <div
                      style={{
                        width: Math.max(3, (o.count / Math.max(1, d.requests.total)) * 100) + '%',
                      }}
                    />
                  </div>
                  <strong>{o.count}</strong>
                </div>
              ))
            ) : (
              <Empty />
            )}
          </div>
        </Panel>
      </div>
      <div className="section-space">
        <Panel
          title="Requests in the past seven days"
          description="Daily request volume from the recorded ledger."
        >
          <div className="panel-body">
            {d.trend.length ? (
              <div className="trend-chart">
                {d.trend.map((t) => (
                  <div className="trend-column" key={t.activity_date}>
                    <strong>{t.requests}</strong>
                    <div
                      style={{
                        height: Math.max(
                          10,
                          (t.requests / Math.max(...d.trend.map((x) => x.requests))) * 130,
                        ),
                      }}
                    />
                    <span>{dt(t.activity_date)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <Empty
                title="No request trend yet"
                text="Create an emergency request to start the activity history."
              />
            )}
          </div>
        </Panel>
      </div>
    </>
  );
}
function Alerts(p) {
  const { data, error } = useLoad('/alerts', p.revision);
  return (
    <>
      <Head
        title="Alert simulations"
        description="Recorded outreach simulations for matched donors."
      />
      <div className="notice">
        <Send size={17} />
        These are simulated notifications. This project does not send real SMS or contact donors.
      </div>
      {error && <Loading error={error} />}
      <Panel
        title="Simulation log"
        description="Duplicate alerts for the same request and donor are prevented."
      >
        <Table
          headers={['Alert / date', 'Donor', 'Hospital / request', 'Phone', 'Status']}
          rows={(data?.alerts || []).map((a) => [
            <>
              <strong>ALT-{String(a.alert_id).padStart(4, '0')}</strong>
              <small>{dt(a.simulated_at)}</small>
            </>,
            a.donor_name,
            <>
              {a.hospital_name}
              <small>Request #{a.request_id}</small>
            </>,
            a.phone_masked,
            <Tag value={a.status} />,
          ])}
        />
      </Panel>
    </>
  );
}

function Modal({ config: c, onClose, ...p }) {
  const ref = useRef(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [response, setResponse] = useState(c.data?.response_json);
  const d = c.data || {};
  useEffect(() => {
    ref.current.showModal();
    const dialog = ref.current;
    const cancel = (e) => {
      e.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', cancel);
    return () => dialog.removeEventListener('cancel', cancel);
  }, [onClose]);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const v = Object.fromEntries(new FormData(e.currentTarget));
    try {
      if (c.kind === 'hospital') {
        v.longitude = Number(v.longitude);
        v.latitude = Number(v.latitude);
        v.active = v.active === 'true';
        await api('/hospitals' + (d.hospital_id ? '/' + d.hospital_id : ''), {
          method: d.hospital_id ? 'PATCH' : 'POST',
          body: v,
        });
      } else if (c.kind === 'bags') {
        for (const k of ['quantity']) v[k] = Number(v[k]);
        await api('/bags', { method: 'POST', body: v });
      } else if (c.kind === 'donor') {
        v.longitude = Number(v.longitude);
        v.latitude = Number(v.latitude);
        v.available = v.available === 'true';
        v.consent_to_contact = v.consent_to_contact === 'true';
        v.health_flags = {
          last_donated: v.last_donated || null,
          hemoglobin_level: v.hemoglobin_level ? Number(v.hemoglobin_level) : null,
          medications: v.medications
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
          notes: v.health_notes,
        };
        for (const k of ['last_donated', 'hemoglobin_level', 'medications', 'health_notes'])
          delete v[k];
        await api('/donors' + (d._id ? '/' + d._id : ''), {
          method: d._id ? 'PATCH' : 'POST',
          body: v,
        });
      } else if (c.kind === 'bag-status') {
        await api('/bags/' + d.bag_id, {
          method: 'PATCH',
          body: { status: d.status === 'available' ? 'quarantined' : 'available' },
        });
      }
      p.notify('Saved successfully.');
      p.refresh();
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  let fields;
  if (c.kind === 'bags')
    fields = (
      <>
        <Field label="Blood group" name="blood_type">
          {TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </Field>
        <Field
          label="Quantity (units)"
          name="quantity"
          type="number"
          defaultValue={1}
          min={1}
          max={100}
          required
        />
        <Field
          label="Collection date"
          name="collected_date"
          type="date"
          defaultValue={today()}
          required
        />
        <Field label="Expiry date" name="expiry_date" type="date" required />
        <p className="helper-text full">
          Record the actual labelled expiry. Each unit receives a unique barcode and an audit event.
        </p>
      </>
    );
  if (c.kind === 'hospital')
    fields = (
      <>
        <Field
          label="Hospital name"
          name="name"
          defaultValue={d.name}
          required
          minLength={2}
          maxLength={120}
        />
        <Field
          label="Contact information"
          name="contact_info"
          defaultValue={d.contact_info}
          required
          maxLength={150}
        />
        <Field
          label="Location / address"
          name="location_text"
          defaultValue={d.location_text}
          required
          maxLength={250}
        />
        <Field label="Status" name="active" defaultValue={d.active === false ? 'false' : 'true'}>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </Field>
        <Field
          label="Longitude"
          name="longitude"
          type="number"
          defaultValue={d.longitude ?? 79.1333}
          min={-180}
          max={180}
          step="any"
          required
        />
        <Field
          label="Latitude"
          name="latitude"
          type="number"
          defaultValue={d.latitude ?? 12.9249}
          min={-90}
          max={90}
          step="any"
          required
        />
        <p className="helper-text full">
          Coordinates determine the centre of the 10 km donor search. GeoJSON stores longitude
          first.
        </p>
      </>
    );
  if (c.kind === 'donor')
    fields = (
      <>
        <Field
          label="Full name"
          name="name"
          defaultValue={d.name}
          required
          minLength={2}
          maxLength={120}
        />
        <Field label="Blood group" name="blood_group" defaultValue={d.blood_group || 'O-'}>
          {TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </Field>
        <Field label="Phone" name="phone" defaultValue={d.phone} required maxLength={20} />
        <Field label="City" name="city" defaultValue={d.city || 'Vellore'} maxLength={100} />
        <Field
          label="Longitude"
          name="longitude"
          type="number"
          defaultValue={d.location?.coordinates[0] ?? 79.1333}
          min={-180}
          max={180}
          step="any"
          required
        />
        <Field
          label="Latitude"
          name="latitude"
          type="number"
          defaultValue={d.location?.coordinates[1] ?? 12.9249}
          min={-90}
          max={90}
          step="any"
          required
        />
        <Field
          label="Availability"
          name="available"
          defaultValue={d.available === false ? 'false' : 'true'}
        >
          <option value="true">Available</option>
          <option value="false">Unavailable</option>
        </Field>
        <Field
          label="Consent to contact"
          name="consent_to_contact"
          defaultValue={d.consent_to_contact === false ? 'false' : 'true'}
        >
          <option value="true">Consent recorded</option>
          <option value="false">No contact consent</option>
        </Field>
        <Field
          label="Last donation"
          name="last_donated"
          type="date"
          defaultValue={d.health_flags?.last_donated?.slice(0, 10) || ''}
        />
        <Field
          label="Hemoglobin level (g/dL)"
          name="hemoglobin_level"
          type="number"
          defaultValue={d.health_flags?.hemoglobin_level}
          min={0}
          max={30}
          step="0.1"
        />
        <Field
          label="Medications (comma separated)"
          name="medications"
          defaultValue={d.health_flags?.medications?.join(', ') || ''}
          maxLength={500}
        />
        <Field
          label="Staff review note"
          name="health_notes"
          defaultValue={d.health_flags?.notes || ''}
          maxLength={1000}
        />
        <p className="helper-text full">
          Health data is recorded for review. Availability and contact consent do not certify
          medical eligibility.
        </p>
      </>
    );
  if (c.kind === 'bag-status')
    fields = (
      <p className="modal-description full">
        {d.status === 'available'
          ? `Quarantine ${d.barcode}? It will be excluded from allocation until staff release it.`
          : `Release ${d.barcode} to available inventory? Confirm the unit is approved for use.`}
      </p>
    );
  return (
    <dialog ref={ref} className="modal" aria-labelledby="modal-title">
      <div className="modal-header">
        <h2 id="modal-title">{c.title}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close dialog">
          <X size={20} />
        </button>
      </div>
      <div className="modal-content">
        {c.kind === 'request' ? (
          <>
            <div className="detail-meta">
              <strong>{d.hospital_name}</strong>
              <Tag value={d.status} />
              <span>
                {d.blood_type} · {d.quantity_requested} units
              </span>
            </div>
            {response && <DispatchResult result={response} {...p} />}
            {p.user.role !== 'viewer' &&
              ['awaiting_donors', 'no_donors', 'matching_unavailable'].includes(d.status) && (
                <Btn
                  className="section-space"
                  icon={RefreshCw}
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const r = await api(`/requests/${d.request_id}/retry-matching`, {
                        method: 'POST',
                        body: {},
                      });
                      setResponse(r);
                      p.refresh();
                      p.notify('Donor matches refreshed.');
                    } catch (e) {
                      setError(e.message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Retry donor matching
                </Btn>
              )}
            <div className="error-text" role="alert">
              {error}
            </div>
          </>
        ) : (
          <form onSubmit={submit}>
            <div className="form-grid">{fields}</div>
            <div className="error-text" role="alert">
              {error}
            </div>
            <div className="form-actions">
              <Btn type="button" onClick={onClose}>
                Cancel
              </Btn>
              <Btn className="primary" type="submit" disabled={busy}>
                {busy ? 'Saving…' : c.kind === 'bag-status' ? 'Confirm' : 'Save'}
              </Btn>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
