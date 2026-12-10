import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Pause, Play, RefreshCw, Download, X, Send } from '../icons.jsx';
import { api, fmtWhen } from '../api.js';
import { TopBar, Spinner, StatusPill, useToast, useData, Sheet, WhatsAppIcon } from '../components/ui.jsx';
import NumberPicker, { roomFor } from '../components/NumberPicker.jsx';
import { BubbleMedia } from '../components/media.jsx';
import { Progress } from './History.jsx';

const FILTERS = [['all', 'All'], ['queued', 'Queued'], ['sent', 'Sent'], ['delivered', 'Delivered'], ['read', 'Read'], ['failed', 'Failed']];

export default function HistoryDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const [needWa, setNeedWa] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [fromNumbers, setFromNumbers] = useState([]);
  const { data: wa } = useData('/whatsapp');
  // more than one school number: ask which one(s) to send from first
  const askOrSend = () => {
    if ((wa?.numbers?.length || 0) > 1) { setFromNumbers(m?.from_numbers || []); setPickOpen(true); } else sendNow();
  };
  const sendNow = async () => {
    setSending(true);
    try {
      const r = await api.post(`/messages/${id}/send`, { from_numbers: fromNumbers });
      setPickOpen(false);
      toast(`Sending to ${r.recipients} parents`);
      setNeedWa(false);
      setTick((x) => x + 1);
    } catch (e) {
      if (/whatsapp number is connected/i.test(e.message)) setNeedWa(true);
      toast(e.message);
    } finally { setSending(false); }
  };
  const [m, setM] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    api.get(`/messages/${id}`).then(setM).catch((e) => setError(e.message));
  }, [id, tick]);

  // live refresh while sending
  useEffect(() => {
    if (!m || !['sending', 'scheduled', 'approved'].includes(m.status)) return;
    const t = setInterval(() => setTick((x) => x + 1), 4000);
    return () => clearInterval(t);
  }, [m]);

  const act = async (path, msg, body) => {
    try {
      const r = await api.post(`/messages/${id}/${path}`, body);
      toast(typeof msg === 'function' ? msg(r) : msg);
      setTick((x) => x + 1);
    } catch (e) { toast(e.message); }
  };

  if (!m) return <><TopBar title="Message" /><div className="page">{error ? <div className="error">{error}</div> : <Spinner />}</div></>;
  const s = m.stats;
  const rows = m.recipients.filter((r) => filter === 'all' || r.status === filter || (filter === 'queued' && r.status === 'sending'));

  return (
    <>
      <TopBar title={m.title} sub={`To: ${m.groups.map((g) => g.name).join(', ')}`} />
      <div className="page">
        {m.status === 'approved' && m.created_by === user.id && (
          <div className="card ready-card">
            <h4>✅ Approved{m.reviewer ? ` by ${m.reviewer}` : ''}, ready to send</h4>
            <p className="hint" style={{ margin: '0 0 12px' }}>It goes to each parent from the school’s WhatsApp numbers{m.scheduled_at ? `, at ${fmtWhen(m.scheduled_at)}` : ''}.</p>
            <button className="btn primary block" disabled={sending} onClick={askOrSend}>
              {sending ? <Spinner /> : <><Send size={18} /> {m.scheduled_at ? 'Schedule' : 'Send now'}</>}
            </button>
            {needWa && <div className="hint" style={{ marginTop: 10 }}>Ask the admin to link a school WhatsApp number.</div>}
          </div>
        )}
        {m.status === 'approved' && m.created_by !== user.id && (
          <div className="ok">Approved. Waiting for {m.author} to tap Send.</div>
        )}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <StatusPill status={m.status} />
            <span className="item-sub">{m.status === 'scheduled' ? `Sends ${fmtWhen(m.scheduled_at)}` : fmtWhen(m.sent_at || m.updated_at)}</span>
          </div>
          <Progress s={s} />
          <div className="legend">
            <span><i style={{ background: '#0f8a3c' }} />Read {s.read}</span>
            <span><i style={{ background: '#17a34a' }} />Delivered {s.delivered}</span>
            <span><i style={{ background: '#7dd3a0' }} />Sent {s.sent}</span>
            <span><i style={{ background: '#f6d3d5' }} />Queued {s.queued + s.sending}</span>
            <span><i style={{ background: '#e5372b' }} />Failed {s.failed}</span>
          </div>
          <div className="item-sub" style={{ marginTop: 10 }}>By {m.author}{m.reviewer && m.sender_role === 'teacher' ? ` • approved by ${m.reviewer}` : ''}</div>
          <div className="btn-row" style={{ marginTop: 14 }}>
            {m.status === 'sending' && <button className="btn sm outline" onClick={() => act('pause', 'Batch paused')}><Pause size={15} /> Pause</button>}
            {m.status === 'paused' && <button className="btn sm green" onClick={() => act('resume', 'Resumed')}><Play size={15} /> Resume</button>}
            {['scheduled', 'paused'].includes(m.status) && <button className="btn sm danger" onClick={() => confirm('Cancel the remaining messages?') && act('cancel', 'Cancelled')}><X size={15} /> Cancel</button>}
            {s.failed > 0 && <button className="btn sm" onClick={() => act('retry', (r) => `Retrying ${r.retried} messages`)}><RefreshCw size={15} /> Retry failed</button>}
            <button className="btn sm outline" onClick={() => api.download(`/messages/${id}/export`, `message-${id}-report.csv`).catch((e) => toast(e.message))}><Download size={15} /> Export</button>
          </div>
        </div>

        <div className="card">
          <h4 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><WhatsAppIcon size={18} /> Message</h4>
          <div className="wa-preview"><div className="bubble"><BubbleMedia attachments={m.attachments} />{m.recipients[0]?.text || m.body}</div></div>
        </div>

        <div className="chips" style={{ marginBottom: 12 }}>
          {FILTERS.map(([k, l]) => <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{l}</button>)}
        </div>
        <div className="card">
          {!rows.length && <div className="empty">No parents in this view.</div>}
          {rows.map((r) => (
            <div key={r.id} className="member-row">
              <div style={{ minWidth: 0 }}>
                <div className="item-title" style={{ fontSize: 14 }}>{r.parent_name || 'Parent'} <span className="hint">of {r.student_name}</span></div>
                <div className="item-sub">+{r.phone} • {fmtWhen(r.updated_at)}{r.number_label && <span className="from-chip">via {r.number_label}</span>}</div>
                {r.error && <div className="item-sub" style={{ color: 'var(--red)' }}>{r.error}</div>}
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <StatusPill status={r.status} label={r.status === 'sent' ? 'Sent' : undefined} />
                {r.status === 'failed' && (
                  <button className="btn sm" aria-label="Retry" onClick={() => act('retry', 'Retrying', { recipient_ids: [r.id] })}><RefreshCw size={14} /></button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
      <Sheet open={pickOpen} onClose={() => setPickOpen(false)} title="Send message now?">
        <p style={{ color: 'var(--ink-2)', marginTop: 0 }}><b>{m.title}</b> goes to each parent as a WhatsApp message{m.scheduled_at ? ` at ${fmtWhen(m.scheduled_at)}` : ''}.</p>
        <NumberPicker numbers={wa?.numbers} value={fromNumbers} onChange={setFromNumbers} />
        {fromNumbers.length > 0 && !roomFor(wa?.numbers, fromNumbers).connected && <div className="error">None of the chosen numbers is connected. Pick another number.</div>}
        <button className="btn primary block" disabled={sending || (fromNumbers.length > 0 && !m.scheduled_at && !roomFor(wa?.numbers, fromNumbers).connected)} onClick={sendNow}>
          {sending ? <Spinner /> : <><Send size={18} /> {m.scheduled_at ? 'Schedule' : 'Send now'}</>}
        </button>
      </Sheet>
    </>
  );
}
