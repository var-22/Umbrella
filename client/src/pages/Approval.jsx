import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Check, Pencil, X } from '../icons.jsx';
import { api, fmtWhen } from '../api.js';
import { TopBar, Sheet, Spinner, StatusPill, useToast, WhatsAppIcon } from '../components/ui.jsx';
import { BubbleMedia } from '../components/media.jsx';

export default function Approval() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const [m, setM] = useState(null);
  const [rec, setRec] = useState(null);
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState('');
  const [title, setTitle] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(`/messages/${id}`).then((d) => {
      setM(d); setBody(d.body); setTitle(d.title);
      api.post('/messages/recipients', { group_ids: d.group_ids, excluded: d.excluded, body: d.body }).then(setRec);
    }).catch((e) => setError(e.message));
  }, [id]);

  const approve = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/messages/${id}/approve`, editing ? { body, title } : {});
      toast(`Approved. The teacher can now send it to ${r.recipients} parents`);
      nav(`/history/${id}`, { replace: true });
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const reject = async () => {
    setBusy(true);
    try {
      await api.post(`/messages/${id}/reject`, { comment });
      toast('Sent back to the teacher');
      nav('/messages?tab=approvals', { replace: true });
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  if (!m) return <><TopBar title="Review" /><div className="page">{error ? <div className="error">{error}</div> : <Spinner />}</div></>;
  const pending = m.status === 'pending';

  return (
    <>
      <TopBar title="Admin Approval" sub={`From ${m.author} • ${fmtWhen(m.updated_at)}`} />
      <div className="page">
        {error && <div className="error">{error}</div>}
        {!pending && <div className="ok">This message is already <StatusPill status={m.status} />.</div>}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h4 style={{ margin: 0 }}>{m.title}</h4>
            <StatusPill status={m.status} />
          </div>
          <div className="item-sub">To: {m.groups.map((g) => g.name).join(', ')} • <b>{rec ? rec.count : '…'} parents</b></div>
          {m.scheduled_at && <div className="item-sub">Scheduled: {fmtWhen(m.scheduled_at)}</div>}
          {m.note && <div className="ok" style={{ marginTop: 10, marginBottom: 0 }}><b>Note from teacher:</b> {m.note}</div>}
        </div>

        <div className="card">
          <h4 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><WhatsAppIcon size={18} /> {editing ? 'Edit message' : 'Message'}</h4>
          {editing ? (
            <>
              <label className="field"><span>Title</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
              <textarea className="input" value={body} onChange={(e) => setBody(e.target.value)} />
            </>
          ) : (
            <div className="wa-preview"><div className="bubble"><BubbleMedia attachments={m.attachments} />{rec?.preview || m.body}</div></div>
          )}
        </div>

        {pending && (
          <>
            <button className="btn primary block" disabled={busy} onClick={approve} style={{ marginBottom: 10 }}>
              {busy ? <Spinner /> : <><Check size={18} /> {editing ? 'Save edits & approve' : 'Approve'}</>}
            </button>
            <div className="btn-row">
              <button className="btn outline" onClick={() => setEditing(!editing)}><Pencil size={16} /> {editing ? 'Cancel edit' : 'Edit'}</button>
              <button className="btn danger" onClick={() => setRejectOpen(true)}><X size={16} /> Reject</button>
            </div>
          </>
        )}
      </div>

      <Sheet open={rejectOpen} onClose={() => setRejectOpen(false)} title="Send back to teacher">
        <label className="field"><span>What should they change?</span>
          <textarea className="input" style={{ minHeight: 100 }} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="e.g. Please add the PTM time and room number" />
        </label>
        <button className="btn danger block" disabled={busy || !comment.trim()} onClick={reject}>Reject with comment</button>
      </Sheet>
    </>
  );
}
