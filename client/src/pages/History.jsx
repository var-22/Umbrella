import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RotateCcwClock, ChevronRight } from '../icons.jsx';
import { fmtWhen } from '../api.js';
import { TopBar, useData, StatusPill, Empty } from '../components/ui.jsx';

export function Progress({ s }) {
  const t = s.total || 1;
  const parts = [
    ['read', '#0f8a3c'], ['delivered', '#17a34a'], ['sent', '#7dd3a0'], ['queued', '#f6d3d5'], ['failed', '#e5372b'],
  ];
  return (
    <div className="progress">
      {parts.map(([k, c]) => {
        const v = k === 'queued' ? (s.queued || 0) + (s.sending || 0) : s[k] || 0;
        return v ? <span key={k} style={{ width: `${(v / t) * 100}%`, background: c }} /> : null;
      })}
    </div>
  );
}

export default function History() {
  const [sp] = useSearchParams();
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const failedOnly = sp.get('status') === 'failed';
  const params = new URLSearchParams({
    status: 'sent,sending,paused,scheduled,approved', q: search,
    ...(group && { group_id: group }), ...(from && { from }), ...(to && { to }),
  });
  const { data } = useData(`/messages?${params}`);
  const { data: groups } = useData('/groups?archived=0');
  const list = (data || []).filter((m) => !failedOnly || m.stats.failed > 0);

  return (
    <>
      <TopBar back={false} title="Message History" sub={failedOnly ? 'Messages with failed deliveries' : 'Status of every message you sent'} />
      <div className="page">
        <input className="input" placeholder="Search messages…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ marginBottom: 10 }} />
        <select className="input" value={group} onChange={(e) => setGroup(e.target.value)} style={{ marginBottom: 10 }}>
          <option value="">All groups</option>
          {(groups || []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <div className="row" style={{ marginBottom: 14 }}>
          <label className="field" style={{ margin: 0 }}><span>From</span><input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="field" style={{ margin: 0 }}><span>To</span><input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        {data && !list.length && <Empty icon={RotateCcwClock}>No messages found.</Empty>}
        <div className="list">
          {list.map((m) => (
            <Link key={m.id} to={`/history/${m.id}`} className="item" style={{ alignItems: 'flex-start' }}>
              <span className="grow">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <div className="item-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.title}</div>
                  <StatusPill status={m.status} />
                </div>
                <div className="item-sub" style={{ marginBottom: 8 }}>To: {m.groups.map((g) => g.name).join(', ')} • {fmtWhen(m.sent_at || m.scheduled_at || m.updated_at)}</div>
                <Progress s={m.stats} />
                <div className="item-sub" style={{ marginTop: 6 }}>
                  {m.stats.delivered + m.stats.read} delivered • {m.stats.read} read • {m.stats.sent} sent
                  {m.stats.failed ? <b style={{ color: 'var(--red)' }}> • {m.stats.failed} failed</b> : ''} of {m.stats.total}
                </div>
              </span>
              <ChevronRight className="chev" size={18} />
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
