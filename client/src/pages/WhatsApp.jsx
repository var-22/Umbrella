import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Smartphone, LogOut, RefreshCw, QrCode, Plus, Trash, Pencil, ArrowRight, ChevronRight } from '../icons.jsx';
import { useAuth } from '../auth.jsx';
import { api, fmtNum } from '../api.js';
import { TopBar, Spinner, Sheet, useToast, WhatsAppIcon } from '../components/ui.jsx';
import '../whatsapp.css';
import LiveQueue from '../components/LiveQueue.jsx';

const LABEL = {
  open: ['Connected', 'green'], connecting: ['Connecting…', 'amber'], qr: ['Waiting for scan', 'amber'],
  code: ['Waiting for the code', 'amber'], closed: ['Not linked', 'red'], error: ['Could not connect', 'red'],
};

// Live list of the school's WhatsApp numbers (refreshes every 2 s)
export function useNumbers(every = 2000) {
  const [data, setData] = useState(null);
  const load = useCallback(() => api.get('/whatsapp').then(setData).catch(() => {}), []);
  useEffect(() => {
    load();
    const t = setInterval(load, every);
    return () => clearInterval(t);
  }, [load, every]);
  return { data, reload: load };
}

function Meter({ n }) {
  const pct = Math.min(100, Math.round((n.sentToday / Math.max(1, n.daily_limit)) * 100));
  const tone = pct >= 100 ? 'full' : pct >= 80 ? 'high' : '';
  return (
    <div className="wn-meter" title={`${n.sentToday} of ${n.daily_limit} sent today`}>
      <div className={`wn-meter-bar ${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

// One number in the list: badge, name, status and today's count
function NumberRow({ n, onOpen }) {
  const [label, tone] = LABEL[n.status] || LABEL.closed;
  return (
    <button type="button" className="wn-row" onClick={onOpen}>
      <span className={`wn-badge ${n.status === 'open' ? 'on' : ''}`}>{n.position}</span>
      <span className="wn-main">
        <span className="wn-name">{n.label}</span>
        <span className="wn-sub">{n.me?.id || n.phone ? `+${n.me?.id || n.phone}` : 'No phone linked'} · <span className={`wn-tone ${tone}`}>{label}</span></span>
        <Meter n={n} />
      </span>
      <span className="wn-count"><b>{n.sentToday}</b>/{n.daily_limit}<small>today</small></span>
      <ChevronRight size={16} className="wn-chev" />
    </button>
  );
}

// Everything you can do with one number: link (phone code or QR), rename, change the daily limit, unlink, remove
function NumberDetail({ n, onChange, onRemoved }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState('');
  const [method, setMethod] = useState('phone');
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({ label: n.label, daily_limit: n.daily_limit });

  const call = async (fn, done) => {
    setBusy(true);
    try { await fn(); done && toast(done); onChange(); } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const connect = (body) => call(() => api.post(`/whatsapp/numbers/${n.id}/connect`, body));
  const getCode = (e) => {
    e?.preventDefault();
    if (String(phone).replace(/\D/g, '').length < 10) return toast('Enter the full WhatsApp number');
    connect({ phone });
  };
  const showQr = () => { setMethod('qr'); connect({ method: 'qr' }); };
  const unlink = (ask = true) => {
    if (ask && !confirm(`Unlink ${n.label}? Its waiting parents move to the other numbers.`)) return;
    call(() => api.post(`/whatsapp/numbers/${n.id}/logout`), ask ? 'Unlinked' : null);
  };
  const remove = () => {
    if (!confirm(`Remove ${n.label} completely?`)) return;
    call(async () => { await api.del(`/whatsapp/numbers/${n.id}`); onRemoved?.(); }, 'Number removed');
  };
  const save = (e) => {
    e.preventDefault();
    call(async () => { await api.put(`/whatsapp/numbers/${n.id}`, form); setEdit(false); }, 'Saved');
  };
  const copyCode = async () => {
    try { await navigator.clipboard.writeText(n.code.replace('-', '')); toast('Code copied'); } catch { toast('Long-press the code to copy it'); }
  };

  const [label, tone] = LABEL[n.status] || LABEL.closed;
  const notLinked = n.status === 'closed' || n.status === 'error';

  return (
    <div className="wn-detail">
      <div className="wn-detail-head">
        <span className={`wn-badge lg ${n.status === 'open' ? 'on' : ''}`}>{n.position}</span>
        <div className="grow">
          <div className="item-title">{n.label}</div>
          <div className="item-sub">{n.me?.id ? `+${n.me.id}${n.me.name ? ` • ${n.me.name}` : ''}` : 'No phone linked yet'}</div>
        </div>
        <span className={`pill ${tone}`}>{label}</span>
      </div>

      <div className="wn-today">
        <div><b>{n.sentToday}</b> sent today</div>
        <div><b>{n.leftToday}</b> left today</div>
        <div><b>{n.waiting}</b> in its queue</div>
      </div>
      <Meter n={n} />

      {n.status === 'error' && <div className="error" style={{ marginTop: 12 }}>{n.lastError}</div>}

      {notLinked && method === 'phone' && (
        <form className="wn-link" onSubmit={getCode}>
          <h4>Link with the phone number</h4>
          <p className="hint" style={{ marginTop: 0 }}>No scanning needed. You get a code and type it into WhatsApp on that phone.</p>
          <div className="phone-input">
            <span>+91</span>
            <input className="input" type="tel" inputMode="tel" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <button className="btn primary block" style={{ marginTop: 10 }} disabled={busy}>{busy ? <Spinner /> : <><Smartphone size={18} /> {n.status === 'error' ? 'Get a new code' : 'Get the code'}</>}</button>
          <button type="button" className="link-btn" onClick={showQr}><QrCode size={15} /> Use a QR code instead</button>
        </form>
      )}
      {notLinked && method === 'qr' && (
        <div className="btn-row" style={{ marginTop: 12 }}>
          <button className="btn primary" disabled={busy} onClick={showQr}><QrCode size={18} /> Show QR code</button>
          <button className="btn outline" onClick={() => setMethod('phone')}><Smartphone size={18} /> Use phone number</button>
        </div>
      )}

      {n.status === 'code' && n.code && (
        <div className="wn-link" style={{ textAlign: 'center' }}>
          <h4>Code for +{n.codePhone}</h4>
          <button type="button" className="pair-code" onClick={copyCode} aria-label="Copy code">{n.code}</button>
          <ol className="link-steps">
            <li>Open <b>WhatsApp</b> on that phone. If a notification asks for a code, tap it and go to step 4</li>
            <li>Tap <b>⋮</b> → <b>Linked devices</b> → <b>Link a device</b></li>
            <li>Tap <b>Link with phone number instead</b></li>
            <li>Type the code above. This turns green by itself</li>
          </ol>
          <div className="btn-row">
            <button className="btn outline" disabled={busy} onClick={getCode}><RefreshCw size={16} /> New code</button>
            <button className="btn outline" disabled={busy} onClick={() => unlink(false)}>Cancel</button>
          </div>
        </div>
      )}

      {n.status === 'qr' && n.qr && (
        <div className="wn-link" style={{ textAlign: 'center' }}>
          <h4>Scan with that phone</h4>
          <div className="qr-box"><img src={n.qr} alt="WhatsApp login QR code" /></div>
          <ol className="link-steps">
            <li>Open <b>WhatsApp</b> → <b>⋮</b> → <b>Linked devices</b></li>
            <li>Tap <b>Link a device</b> and point the camera at this code</li>
          </ol>
          <button className="btn outline" disabled={busy} onClick={() => { setMethod('phone'); unlink(false); }}><Smartphone size={16} /> Use phone number</button>
        </div>
      )}

      {n.status === 'connecting' && (
        <div className="wn-link" style={{ textAlign: 'center', color: 'var(--accent)' }}>
          <Spinner size={26} />
          <p className="hint">{n.lastError || 'Connecting… this takes a few seconds.'}</p>
        </div>
      )}

      {edit ? (
        <form className="wn-edit" onSubmit={save}>
          <label className="field"><span>Name</span><input className="input" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Office phone" /></label>
          <label className="field"><span>Messages per day</span><input className="input" type="number" min="1" max="1000" value={form.daily_limit} onChange={(e) => setForm({ ...form, daily_limit: e.target.value })} /></label>
          <div className="btn-row">
            <button className="btn primary" disabled={busy}>Save</button>
            <button type="button" className="btn outline" onClick={() => setEdit(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="btn-row" style={{ marginTop: 14 }}>
          <button className="btn sm outline" onClick={() => { setForm({ label: n.label, daily_limit: n.daily_limit }); setEdit(true); }}><Pencil size={15} /> Rename / limit</button>
          {n.status === 'open' && <button className="btn sm outline" disabled={busy} onClick={() => unlink(true)}><LogOut size={15} /> Unlink</button>}
          <button className="btn sm danger" disabled={busy} onClick={remove}><Trash size={15} /> Remove</button>
        </div>
      )}
    </div>
  );
}

// The live panel: summary, every number, add a number. Used on the admin dashboard and the WhatsApp page.
export function NumbersPanel({ compact = false }) {
  const { user } = useAuth();
  const admin = user.role === 'admin';
  const toast = useToast();
  const { data, reload } = useNumbers();
  const [openId, setOpenId] = useState(null);
  const [adding, setAdding] = useState(false);

  const add = async () => {
    setAdding(true);
    try {
      const r = await api.post('/whatsapp/numbers');
      await reload();
      setOpenId(r.id); // open it straight away to link the phone
    } catch (e) { toast(e.message); } finally { setAdding(false); }
  };

  if (!data) return <div className="wn-panel"><Spinner /></div>;
  const { numbers, summary: s } = data;
  const open = numbers.find((n) => n.id === openId);
  const pct = s.dailyTotal ? Math.min(100, Math.round((s.sentToday / s.dailyTotal) * 100)) : 0;

  return (
    <section className="wn-panel">
      <div className="wn-panel-head">
        <span className="wn-head-ico"><WhatsAppIcon size={24} /></span>
        <div className="grow">
          <div className="wn-panel-title">WhatsApp numbers</div>
          <div className="wn-panel-sub">
            {numbers.length
              ? <>{s.connected} of {numbers.length} connected · <b>{fmtNum(s.sentToday)}</b>/{fmtNum(s.dailyTotal)} sent today</>
              : 'No number linked yet'}
          </div>
        </div>
        {compact && <Link to="/settings/whatsapp" className="d-link">Manage <ArrowRight size={15} weight="bold" /></Link>}
      </div>

      {numbers.length > 0 && (
        <div className="wn-total">
          <div className="wn-meter big"><div className={`wn-meter-bar ${pct >= 100 ? 'full' : pct >= 80 ? 'high' : ''}`} style={{ width: `${pct}%` }} /></div>
          <div className="wn-total-row">
            <span><b>{fmtNum(s.leftToday)}</b> more parents can be messaged today</span>
            {s.waiting > 0 && <span className="wn-waiting">{fmtNum(s.waiting)} waiting</span>}
          </div>
        </div>
      )}

      <div className="wn-list">
        {numbers.map((n) => <NumberRow key={n.id} n={n} onOpen={() => admin && setOpenId(n.id)} />)}
        {!numbers.length && (
          <p className="hint" style={{ margin: '6px 2px' }}>
            {admin ? 'Add the school’s WhatsApp numbers. Each one sends up to 50 messages a day; a message fills number 1 first, then number 2, and so on.' : 'The admin has not linked a school WhatsApp number yet.'}
          </p>
        )}
      </div>

      {admin && (
        <button className="btn outline block wn-add" disabled={adding} onClick={add}>
          {adding ? <Spinner /> : <><Plus size={18} /> Add a WhatsApp number</>}
        </button>
      )}

      <Sheet open={!!open} onClose={() => setOpenId(null)} title={open ? `Number ${open.position}` : ''}>
        {open && <NumberDetail key={open.id} n={open} onChange={reload} onRemoved={() => setOpenId(null)} />}
      </Sheet>
    </section>
  );
}

// How a message is split, using today's real numbers
function HowItWorks({ numbers }) {
  const live = numbers.filter((n) => n.status === 'open');
  const show = (live.length ? live : numbers).slice(0, 4);
  let from = 1;
  return (
    <div className="card">
      <h4 style={{ marginTop: 0 }}>How a message goes out</h4>
      <div className="wn-blocks">
        {show.map((n) => {
          const to = from + n.daily_limit - 1;
          const row = (
            <div key={n.id} className="wn-block">
              <span className="wn-block-range">Parents {from}–{to}</span>
              <ArrowRight size={14} />
              <span className="wn-block-num"><span className="wn-badge sm on">{n.position}</span>{n.label}</span>
            </div>
          );
          from = to + 1;
          return row;
        })}
        {!show.length && <div className="hint">Parents 1–50 → Number 1, parents 51–100 → Number 2, …</div>}
      </div>
      <p className="hint" style={{ marginBottom: 0 }}>
        All numbers send at the same time, one message every few seconds each. Each number sends at most its daily limit;
        parents beyond today's total wait and go first tomorrow. If a number drops out, the others take over its parents.
      </p>
    </div>
  );
}

export default function WhatsApp() {
  const { user } = useAuth();
  const admin = user.role === 'admin';
  const { data } = useNumbers(5000);
  return (
    <>
      <TopBar title="WhatsApp numbers" sub={admin ? 'Link the school’s numbers; messages are shared between them' : 'The school numbers messages are sent from'} />
      <div className="page">
        <NumbersPanel />
        {admin && <LiveQueue limit={30} />}
        {data && <HowItWorks numbers={data.numbers} />}
        <div className="card" style={{ marginTop: 16, background: 'var(--amber-bg)', borderColor: '#f6dfa0' }}>
          <h4 style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 0 }}><Smartphone size={18} /> Good to know</h4>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.6 }}>
            This uses WhatsApp Web (linked device), not the WhatsApp Business API. Sending a lot from one number can get it restricted,
            which is why each number has a daily limit. Keep every linked phone charged and online, and ask parents to save the school numbers.
          </p>
        </div>
      </div>
    </>
  );
}
