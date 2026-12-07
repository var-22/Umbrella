import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Inbox, ChevronRight, Undo, Trash } from '../icons.jsx';
import { useAuth } from '../auth.jsx';
import { api, fmtWhen } from '../api.js';
import { TopBar, useData, StatusPill, Empty, useToast } from '../components/ui.jsx';

const ADMIN_TABS = [
  ['approvals', 'Approvals', 'status=pending'],
  ['scheduled', 'Scheduled', 'status=scheduled'],
  ['sending', 'Sending', 'status=sending,paused,approved'],
  ['drafts', 'My drafts', 'status=draft&mine=1'],
];
const TEACHER_TABS = [
  ['drafts', 'Drafts', 'status=draft,rejected'],
  ['pending', 'Pending', 'status=pending'],
  ['tosend', 'Ready to send', 'status=approved'],
  ['sent', 'Sent', 'status=scheduled,sending,paused,sent'],
];

export default function Messages() {
  const { user } = useAuth();
  const admin = user.role === 'admin';
  const tabs = admin ? ADMIN_TABS : TEACHER_TABS;
  const [sp, setSp] = useSearchParams();
  const tab = tabs.find((t) => t[0] === sp.get('tab')) || tabs[0];
  const { data, reload } = useData(`/messages?${tab[2]}`);
  const nav = useNavigate();
  const toast = useToast();

  const linkFor = (m) => {
    if (admin && m.status === 'pending') return `/approvals/${m.id}`;
    if (['draft', 'rejected'].includes(m.status)) return `/compose/${m.id}`;
    return `/history/${m.id}`;
  };

  const act = async (e, fn, msg) => {
    e.preventDefault();
    e.stopPropagation();
    try { await fn(); toast(msg); reload(); } catch (err) { toast(err.message); }
  };

  return (
    <>
      <TopBar back={false} title="Messages" sub={admin ? 'Approve, schedule and track sends' : 'Your drafts and submissions'} />
      <div className="page">
        <button className="btn primary block" style={{ marginBottom: 16 }} onClick={() => nav('/compose')}><Plus size={18} /> New message</button>
        <div className="tabs">
          {tabs.map(([k, label]) => <button key={k} className={tab[0] === k ? 'on' : ''} onClick={() => setSp({ tab: k })}>{label}</button>)}
        </div>
        {data && !data.length && <Empty icon={Inbox}>Nothing here right now.</Empty>}
        <div className="list">
          {(data || []).map((m) => (
            <Link key={m.id} to={linkFor(m)} className="item" style={{ alignItems: 'flex-start' }}>
              <span className="grow">
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
                  <div className="item-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.title}</div>
                  <StatusPill status={m.status} />
                </div>
                <div className="item-sub" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', margin: '4px 0' }}>{m.body}</div>
                <div className="item-sub">
                  To: {m.groups.map((g) => g.name).join(', ') || '—'}
                  {admin && m.author ? ` • by ${m.author}` : ''} • {fmtWhen(m.status === 'scheduled' ? m.scheduled_at : m.updated_at)}
                </div>
                {m.status === 'rejected' && m.review_comment && <div className="item-sub" style={{ color: 'var(--red)', marginTop: 4 }}>“{m.review_comment}”</div>}
                {!admin && m.status === 'pending' && (
                  <button className="btn sm outline" style={{ marginTop: 8 }} onClick={(e) => act(e, () => api.post(`/messages/${m.id}/withdraw`), 'Withdrawn to drafts')}><Undo size={14} /> Withdraw</button>
                )}
                {['draft', 'rejected'].includes(m.status) && (
                  <button className="btn sm danger" style={{ marginTop: 8 }} onClick={(e) => act(e, () => api.del(`/messages/${m.id}`), 'Draft deleted')}><Trash size={14} /> Delete</button>
                )}
              </span>
              <ChevronRight className="chev" size={18} />
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
