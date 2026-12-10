import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Sparkles, Users, CalendarDays, Send, Save, UserMinus, FileText } from '../icons.jsx';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { TopBar, Sheet, Spinner, useToast, useData, TEMPLATE_ICONS, Empty, WhatsAppIcon } from '../components/ui.jsx';
import { AttachPicker, BubbleMedia } from '../components/media.jsx';
import NumberPicker, { roomFor } from '../components/NumberPicker.jsx';

const TONES = ['Friendly', 'Formal', 'Urgent', 'Celebratory'];
const LANGS = ['English', 'Hindi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Marathi', 'Bengali', 'Gujarati', 'Urdu'];

const localInput = (d) => {
  const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return x.toISOString().slice(0, 16);
};

export default function Compose() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const { user } = useAuth();
  const admin = user.role === 'admin';
  const nav = useNavigate();
  const toast = useToast();

  const [m, setM] = useState({ title: '', body: '', group_ids: [], excluded: [], note: '', attachments: [] });
  const [schedule, setSchedule] = useState(sp.get('schedule') === '1');
  const [when, setWhen] = useState(localInput(new Date(Date.now() + 3600000)));
  const [existing, setExisting] = useState(null);
  const [rec, setRec] = useState({ count: 0, recipients: [], preview: '' });
  const [ai, setAi] = useState({ prompt: '', tone: 'Friendly', language: 'English', busy: false, error: '' });
  const [excludeOpen, setExcludeOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fromNumbers, setFromNumbers] = useState([]); // [] = any connected number

  const { data: groups } = useData('/groups?archived=0');
  const { data: templates } = useData('/messages/templates');
  const { data: wa } = useData('/whatsapp');
  // load the AI writer in the background as soon as Compose opens, so it answers instantly
  useEffect(() => { api.post('/messages/ai-warmup').catch(() => {}); }, []);

  // load existing draft / rejected message
  useEffect(() => {
    if (!id) return;
    api.get(`/messages/${id}`).then((d) => {
      setExisting(d);
      setM({ title: d.title, body: d.body, group_ids: d.group_ids, excluded: d.excluded, note: d.note || '', attachments: d.attachments || [] });
      setFromNumbers(d.from_numbers || []);
      if (d.scheduled_at) { setSchedule(true); setWhen(localInput(new Date(d.scheduled_at.replace(' ', 'T') + 'Z'))); }
    }).catch((e) => setError(e.message));
  }, [id]);

  // prefill from query (template / group)
  useEffect(() => {
    const g = sp.get('group');
    if (g && !id) setM((x) => ({ ...x, group_ids: [...new Set([...x.group_ids, Number(g)])] }));
  }, [sp, id]);
  useEffect(() => {
    const t = sp.get('template');
    if (t && templates && !id) {
      const tpl = templates.find((x) => String(x.id) === t);
      if (tpl) setM((x) => ({ ...x, title: tpl.name, body: tpl.body }));
    }
  }, [sp, templates, id]);

  // recipient count + preview
  useEffect(() => {
    const t = setTimeout(() => {
      if (!m.group_ids.length) { setRec({ count: 0, recipients: [], preview: m.body }); return; }
      api.post('/messages/recipients', { group_ids: m.group_ids, excluded: m.excluded, body: m.body }).then(setRec).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [m.group_ids, m.excluded, m.body]);

  const locked = existing && !['draft', 'rejected'].includes(existing.status);
  const toggleGroup = (gid) => setM((x) => ({ ...x, group_ids: x.group_ids.includes(gid) ? x.group_ids.filter((y) => y !== gid) : [...x.group_ids, gid] }));
  const insert = (ph) => setM((x) => ({ ...x, body: (x.body ? x.body + (x.body.endsWith(' ') ? '' : ' ') : '') + ph }));

  const draftAI = async () => {
    const previous = m.body;
    const request = {
      prompt: ai.prompt || m.title || 'Improve this message',
      tone: ai.tone, language: ai.language, current: ai.prompt ? '' : m.body,
    };
    setAi((a) => ({ ...a, busy: true, error: '' }));
    let live = '';
    let started = false;
    try {
      await api.stream('/messages/ai-draft/stream', request, (ev) => {
        if (ev.t) {
          if (!started) { started = true; live = ''; }
          live += ev.t;
          setM((x) => ({ ...x, body: live })); // words appear as they are written
        }
        if (ev.done) setM((x) => ({ ...x, body: ev.text, title: x.title || ai.prompt.slice(0, 50) }));
        if (ev.error) throw new Error(ev.error);
      });
      setAi((a) => ({ ...a, busy: false }));
    } catch (e) {
      if (!started) setM((x) => ({ ...x, body: previous }));
      setAi((a) => ({ ...a, busy: false, error: e.message }));
    }
  };

  const payload = () => ({
    title: m.title, body: m.body, group_ids: m.group_ids, excluded: m.excluded, note: m.note,
    attachments: m.attachments.map((a) => a.id),
    scheduled_at: schedule ? new Date(when).toISOString() : null,
    from_numbers: fromNumbers,
  });

  const blanks = findBlanks(m.body);

  const run = async (action) => {
    setError('');
    if (!m.body.trim() && !m.attachments.length) return setError('Write the message or attach a photo, video or PDF');
    if (action !== 'draft' && !m.group_ids.length) return setError('Pick at least one group');
    if (action !== 'draft' && !rec.count) return setError('The selected groups have no parents to message');
    if (action !== 'draft' && schedule && new Date(when) <= new Date()) return setError('Pick a time in the future');
    if (action !== 'draft' && blanks.length) return setError(`Fill in ${blanks.join(', ')} before sending. Parents would see the brackets.`);
    setBusy(true);
    try {
      let msgId = existing?.id;
      if (msgId) {
        await api.put(`/messages/${msgId}`, payload());
        if (action !== 'draft') await api.post(`/messages/${msgId}/submit`, { note: m.note, from_numbers: fromNumbers });
      } else {
        const r = await api.post('/messages', { ...payload(), action });
        msgId = r.id;
      }
      if (action === 'draft') { toast('Draft saved'); nav('/messages?tab=drafts', { replace: true }); }
      else if (action === 'submit') { toast('Submitted to admin for approval'); nav('/messages?tab=pending', { replace: true }); }
      else { toast(schedule ? 'Message scheduled' : `Sending to ${rec.count} parents`); nav(`/history/${msgId}`, { replace: true }); }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      setConfirmOpen(false);
    }
  };

  const groupName = useMemo(() => Object.fromEntries((groups || []).map((g) => [g.id, g.name])), [groups]);

  if (locked) {
    return (
      <>
        <TopBar title="Message" />
        <div className="page"><div className="ok">This message is {existing.status} and can't be edited.</div>
          <button className="btn primary block" onClick={() => nav(`/history/${existing.id}`)}>View status</button></div>
      </>
    );
  }

  return (
    <>
      <TopBar title={existing ? 'Edit Message' : 'Compose Message'} sub={admin ? 'Sends from the school’s WhatsApp numbers straight away' : 'Admin approves, then you tap Send'} />
      <div className="page compose-grid">
        {existing?.status === 'rejected' && (
          <div className="error"><b>Sent back by {existing.reviewer || 'admin'}:</b> {existing.review_comment}</div>
        )}
        {error && <div className="error">{error}</div>}

        {/* 1. recipients */}
        <div className="card">
          <h4 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Users size={18} color="var(--accent)" /> Select groups</h4>
          {groups && !groups.length && <Empty icon={Users}>No groups yet. Create one in Groups first.</Empty>}
          <div className="chips">
            {(groups || []).map((g) => (
              <button key={g.id} className={`chip ${m.group_ids.includes(g.id) ? 'on' : ''}`} onClick={() => toggleGroup(g.id)}>
                {g.name} <span style={{ opacity: 0.75 }}>({g.students})</span>
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
            <div>
              <div className="stat-num" style={{ fontSize: 20 }}>{rec.count} <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--ink-2)' }}>parents will receive this</span></div>
              {m.excluded.length > 0 && <div className="hint" style={{ marginTop: 2 }}>{m.excluded.length} excluded</div>}
            </div>
            <button className="btn sm" disabled={!rec.recipients.length} onClick={() => setExcludeOpen(true)}><UserMinus size={15} /> Exclude</button>
          </div>
        </div>

        {/* 2. message */}
        <div className="card">
          <h4 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><FileText size={18} color="var(--accent)" /> Message</h4>
          <label className="field"><span>Title (for your records)</span><input className="input" value={m.title} onChange={(e) => setM({ ...m, title: e.target.value })} placeholder="e.g. Holiday Announcement" /></label>

          <div className="field">
            <span>Start from a template</span>
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
              {(templates || []).map((t) => {
                const Icon = TEMPLATE_ICONS[t.icon] || FileText;
                return <button key={t.id} className="tpl" style={{ minWidth: 150, minHeight: 48 }} onClick={() => setM((x) => ({ ...x, title: t.name, body: t.body }))}><Icon size={18} />{t.name}</button>;
              })}
            </div>
          </div>

          <div className="ai-box">
            <div className="ai-head">
              <span className="ai-orb"><Sparkles size={16} weight="fill" /></span>
              <span>AI Writer</span>
            </div>
            <p className="ai-sub">Describe your message. AI writes it in seconds, in any language.</p>
            <input className="input" value={ai.prompt} onChange={(e) => setAi({ ...ai, prompt: e.target.value })} placeholder="e.g. School closed Friday for Diwali, reopens Monday" style={{ marginBottom: 8 }} />
            <div className="chips" style={{ marginBottom: 8 }}>
              {TONES.map((t) => <button key={t} className={`chip ${ai.tone === t ? 'on' : ''}`} onClick={() => setAi({ ...ai, tone: t })}>{t}</button>)}
            </div>
            <div className="row">
              <select className="input" value={ai.language} onChange={(e) => setAi({ ...ai, language: e.target.value })}>
                {LANGS.map((l) => <option key={l}>{l}</option>)}
              </select>
              <button className="btn primary" disabled={ai.busy || (!ai.prompt.trim() && !m.body.trim())} onClick={draftAI}>
                {ai.busy ? <><Spinner /> Writing…</> : <><Sparkles size={16} weight="fill" /> {ai.prompt.trim() || !m.body.trim() ? 'Write with AI' : 'Improve'}</>}
              </button>
            </div>
            {ai.error && <div className="error" style={{ marginTop: 8, marginBottom: 0 }}>{ai.error}</div>}
          </div>

          <label className="field" style={{ marginBottom: 6 }}>
            <span>Message text</span>
            <textarea className={`input ${ai.busy ? "ai-writing" : ""}`} value={m.body} onChange={(e) => setM({ ...m, body: e.target.value })} placeholder="Dear {parent_name}, …" readOnly={ai.busy} />
          </label>
          <div className="chips">
            {['{parent_name}', '{student_name}', '{date}'].map((p) => <button key={p} className="chip" onClick={() => insert(p)}>+ {p}</button>)}
          </div>
        </div>

        {blanks.length > 0 && (
          <BlanksCard blanks={blanks} onApply={(values) => setM((x) => ({ ...x, body: fillBlanks(x.body, values) }))} />
        )}

        {/* attachments */}
        <div className="card">
          <AttachPicker value={m.attachments} onChange={(next) => setM((x) => ({ ...x, attachments: typeof next === 'function' ? next(x.attachments) : next }))} onError={(e) => toast(e)} />
        </div>

        {/* 3. preview */}
        <div className="card compose-preview">
          <h4 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><WhatsAppIcon size={18} /> Preview as a parent sees it</h4>
          <div className="wa-preview">
            <div className="bubble"><BubbleMedia attachments={m.attachments} />{rec.preview || m.body || (m.attachments.length ? '' : 'Your message will appear here.')}<small>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ✓✓</small></div>
          </div>
          {rec.recipients[0] && <p className="hint">Showing for {rec.recipients.find((r) => !r.excluded)?.parent_name || 'the first parent'}. Each parent gets their own one-to-one message.</p>}
        </div>

        {/* schedule */}
        <div className="card">
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600 }}>
            <input type="checkbox" checked={schedule} onChange={(e) => setSchedule(e.target.checked)} style={{ width: 20, height: 20, accentColor: 'var(--accent)' }} />
            <CalendarDays size={18} color="var(--accent)" /> Schedule for later
          </label>
          {schedule && <input className="input" type="datetime-local" value={when} min={localInput(new Date())} onChange={(e) => setWhen(e.target.value)} style={{ marginTop: 12 }} />}
          {!admin && schedule && <p className="hint">After the admin approves, tap Send and it goes out at this time.</p>}
        </div>

        {!admin && (
          <label className="field"><span>Note to admin (optional)</span><input className="input" value={m.note} onChange={(e) => setM({ ...m, note: e.target.value })} placeholder="Anything the admin should know" /></label>
        )}

        <div className="btn-row" style={{ marginBottom: 10 }}>
          <button className="btn outline" disabled={busy} onClick={() => run('draft')}><Save size={17} /> Save draft</button>
          {admin ? (
            <button className="btn primary" disabled={busy} onClick={() => {
              if (blanks.length) { setError(`Fill in ${blanks.join(', ')} before sending. Parents would see the brackets.`); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
              setError(''); setConfirmOpen(true);
            }}>
              {schedule ? <><CalendarDays size={17} /> Schedule</> : <><Send size={17} /> Send now</>}
            </button>
          ) : (
            <button className="btn primary" disabled={busy} onClick={() => run('submit')}>{busy ? <Spinner /> : <><Send size={17} /> Submit to Admin</>}</button>
          )}
        </div>
      </div>

      <Sheet open={excludeOpen} onClose={() => setExcludeOpen(false)} title="Exclude parents">
        <div className="list">
          {rec.recipients.map((r) => {
            const ex = m.excluded.includes(r.student_id);
            return (
              <button key={r.student_id} className={`item ${ex ? '' : 'selected'}`} onClick={() => setM((x) => ({ ...x, excluded: ex ? x.excluded.filter((y) => y !== r.student_id) : [...x.excluded, r.student_id] }))}>
                <span className={`check ${ex ? '' : 'on'}`}>✓</span>
                <span className="grow"><div className="item-title">{r.parent_name || 'Parent'} <span className="hint">of {r.student_name}</span></div><div className="item-sub">+{r.phone} • {groupName[r.group_id] || ''}</div></span>
              </button>
            );
          })}
        </div>
        <button className="btn primary block" style={{ marginTop: 14 }} onClick={() => setExcludeOpen(false)}>Done ({rec.count} selected)</button>
      </Sheet>

      <Sheet open={confirmOpen} onClose={() => setConfirmOpen(false)} title={schedule ? 'Schedule message?' : 'Send message now?'}>
        <p style={{ color: 'var(--ink-2)' }}>
          <b>{m.title || 'This message'}</b> goes to <b>{rec.count} parents</b> as individual WhatsApp messages
          {schedule ? ` on ${new Date(when).toLocaleString()}` : ''}.
        </p>
        {wa && !wa.summary.connected && (
          <div className="error">No school WhatsApp number is connected. Link one in Settings → WhatsApp numbers before sending.</div>
        )}
        {admin && wa && wa.summary.connected > 0 && <NumberPicker numbers={wa.numbers} value={fromNumbers} onChange={setFromNumbers} />}
        {admin && wa && wa.summary.connected > 0 && (() => {
          const room = fromNumbers.length ? roomFor(wa.numbers, fromNumbers) : { connected: wa.summary.connected, left: wa.summary.leftToday };
          if (!room.connected) return <div className="error">None of the chosen numbers is connected. Pick another number{schedule ? ' (or connect it before the scheduled time)' : ''}.</div>;
          if (schedule) return null;
          return rec.count > room.left
            ? <div className="warn-box">Today {fromNumbers.length ? 'the chosen number' + (fromNumbers.length > 1 ? 's' : '') : 'the numbers'} can send to <b>{room.left}</b> more parents. The other <b>{rec.count - room.left}</b> get it tomorrow.</div>
            : <p className="hint">Goes out from {room.connected} WhatsApp number{room.connected > 1 ? 's' : ''}{fromNumbers.length ? ' you chose' : ''}.</p>;
        })()}
        <button className="btn primary block" disabled={busy || (admin && !schedule && wa && fromNumbers.length > 0 && !roomFor(wa.numbers, fromNumbers).connected)} onClick={() => run('send')}>{busy ? <Spinner /> : schedule ? 'Schedule' : `Send to ${rec.count} parents`}</button>
      </Sheet>
    </>
  );
}

// ---------- fill in [date], [time], [amount] … left by the AI ----------
const BLANK_RE = /\[([^[\]\n]{1,40})\]/g;
function findBlanks(text) {
  return [...new Set([...String(text || '').matchAll(BLANK_RE)].map((m) => m[0]))];
}
function fillBlanks(text, values) {
  return String(text).replace(BLANK_RE, (all) => (values[all] ? values[all] : all));
}
const kindOf = (b) => {
  const s = b.toLowerCase();
  if (/date|day|தேதி|तारीख|तिथि|తేదీ|ದಿನಾಂಕ/.test(s)) return 'date';
  if (/time|समय|நேரம்|సమయం|ಸಮಯ/.test(s)) return 'time';
  return 'text';
};
const fmtDate = (v) => new Date(v + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtTime = (v) => { const [h, mm] = v.split(':').map(Number); const d = new Date(); d.setHours(h, mm); return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); };

function BlanksCard({ blanks, onApply }) {
  const [vals, setVals] = useState({});
  const ready = blanks.some((b) => vals[b]);
  const apply = () => {
    const out = {};
    for (const b of blanks) {
      const v = vals[b];
      if (!v) continue;
      out[b] = kindOf(b) === 'date' ? fmtDate(v) : kindOf(b) === 'time' ? fmtTime(v) : v;
    }
    onApply(out);
    setVals({});
  };
  return (
    <div className="card blanks-card">
      <h4>✍️ Fill in the blanks</h4>
      <p className="hint" style={{ marginTop: -4 }}>The message has gaps parents shouldn't see. Fill them in and tap Apply.</p>
      {blanks.map((b) => {
        const k = kindOf(b);
        return (
          <label key={b} className="field" style={{ marginBottom: 10 }}>
            <span>{b}</span>
            <input className="input" type={k === 'date' ? 'date' : k === 'time' ? 'time' : 'text'}
              value={vals[b] || ''} placeholder={k === 'text' ? 'Type the ' + b.slice(1, -1) : undefined}
              onChange={(e) => setVals({ ...vals, [b]: e.target.value })} />
          </label>
        );
      })}
      <button className="btn primary block" disabled={!ready} onClick={apply}>Apply to message</button>
    </div>
  );
}
