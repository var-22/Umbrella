import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, Bell, Users, UsersTwo, GraduationCap, Clock, Warning, ChevronRight, ArrowRight, ArrowUp, ArrowDown,
  Send, CalendarDays, RotateCcwClock, Check, CircleX, PencilLine, Layers, Inbox, UserPlus, ChartBar, Settings,
  Lightning, CaretDown,
} from '../icons.jsx';
import { useAuth } from '../auth.jsx';
import { api, fmtNum, fmtWhen } from '../api.js';
import { UmbrellaLogo, WhatsAppIcon, StatusPill, Sheet, useData, Empty } from '../components/ui.jsx';
import { SchoolBuilding } from '../components/art.jsx';
import PushCard from '../components/PushCard.jsx';
import { NumbersPanel } from './WhatsApp.jsx';
import LiveQueue from '../components/LiveQueue.jsx';

function Growth({ v }) {
  if (!v) return null;
  const up = v > 0;
  return (
    <span className={`growth ${up ? '' : 'down'}`}>
      {up ? <ArrowUp size={12} weight="bold" /> : <ArrowDown size={12} weight="bold" />}
      {Math.abs(v)}%
    </span>
  );
}

function Stat({ to, icon: Icon, num, label, growth }) {
  return (
    <Link to={to} className="d-stat">
      <span className="g-tile"><Icon size={26} weight="fill" /></span>
      <span className="d-stat-body">
        <span className="d-stat-num">{fmtNum(num)}</span>
        <span className="d-stat-label">{label} <Growth v={growth} /></span>
      </span>
      <span className="chev-circle"><ChevronRight size={14} weight="bold" /></span>
    </Link>
  );
}

function Action({ to, icon: Icon, title, sub }) {
  return (
    <Link to={to} className="d-action">
      <span className="g-tile sm"><Icon size={22} weight="bold" /></span>
      <span className="d-action-title">{title}</span>
      <span className="d-action-sub">{sub}</span>
      <span className="chev-circle sm"><ChevronRight size={11} weight="bold" /></span>
    </Link>
  );
}

const ACT_ICON = { sent: Check, scheduled: CalendarDays, pending: Clock, rejected: CircleX, sending: Send, paused: Clock, approved: Check, draft: PencilLine };

export default function Dashboard() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const admin = user.role === 'admin';
  const [menuOpen, setMenuOpen] = useState(false);
  const { data: d } = useData('/dashboard');
  const { data: notes, reload: reloadNotes } = useData('/notifications');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const unread = (notes || []).filter((n) => !n.read).length;

  const openNotes = () => {
    setNotesOpen(true);
    if (unread) api.post('/notifications/read').then(reloadNotes);
  };

  const s = d || {};
  return (
    <>
      <header className="d-hero">
        <svg className="d-hero-wave" viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 70 C90 120 190 30 290 60 C340 75 375 60 400 40 L400 120 L0 120 Z" fill="rgba(255,255,255,.10)" />
          <path d="M0 95 C110 135 220 55 400 85 L400 120 L0 120 Z" fill="rgba(255,255,255,.08)" />
        </svg>
        <div className="d-desk-title">
          <h1>{admin ? 'Dashboard' : 'My dashboard'}</h1>
          <p>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        </div>
        <div className="d-greet">
          <UmbrellaLogo size={40} />
          <div className="d-greet-text">
            <div className="d-greet-hi">Hi, {user.name.split(' ')[0]} <span aria-hidden="true">👋</span></div>
            <div className="d-greet-date">{(() => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; })()} · {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</div>
          </div>
        </div>
        <div className="d-brand">
          <UmbrellaLogo size={64} />
          <div className="d-brand-text">
            <div className="d-brand-the">The</div>
            <div className="d-brand-name">Learning<br />Umbrella</div>
            <div className="d-brand-tag">Pre-School &amp; Day Care</div>
            <span className={`role-pill ${admin ? 'admin' : 'teacher'}`}>{admin ? '★ ADMIN' : '✎ TEACHER'}</span>
          </div>
        </div>
        <div className="d-hero-actions">
          <button className="glass-btn" aria-label="Search" onClick={() => setSearchOpen(true)}><Search size={21} weight="bold" /></button>
          <button className="glass-btn" aria-label="Notifications" onClick={openNotes}>
            <Bell size={21} weight="bold" />
            {unread > 0 && <span className="red-dot" />}
          </button>
          <button className="d-avatar" aria-label="Account menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
            <span>{user.name[0]?.toUpperCase()}</span>
            <CaretDown size={14} weight="bold" />
          </button>
          {menuOpen && (
            <>
              <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
              <div className="acct-menu" role="menu">
                <div className="acct-head">
                  <span className="acct-avatar">{user.name[0]?.toUpperCase()}</span>
                  <div style={{ minWidth: 0 }}>
                    <div className="item-title">{user.name}</div>
                    <div className="item-sub" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.email || user.phone}</div>
                  </div>
                </div>
                <div className="acct-role">Signed in as <b className={`role-pill sm ${admin ? 'admin' : 'teacher'}`}>{admin ? 'Admin' : 'Teacher'}</b></div>
                <button className="acct-item" role="menuitem" onClick={() => { setMenuOpen(false); nav('/settings'); }}>⚙ Settings</button>
                <button className="acct-item danger" role="menuitem" onClick={logout}>⎋ Sign out</button>
              </div>
            </>
          )}
        </div>
      </header>

      <div className="page d-page">
        <section className="d-welcome">
          <div className="d-welcome-text">
            <h2>Welcome back, {admin ? 'Admin' : user.name.split(' ')[0]}! <span aria-hidden="true">👋</span></h2>
            <p>{admin
              ? 'You manage all groups, approve teacher messages and link the school’s WhatsApp numbers.'
              : 'You message your own groups. After the admin approves, tap Send and it goes out from the school’s WhatsApp numbers.'}</p>
          </div>
          <div className="d-welcome-art"><SchoolBuilding width={150} /></div>
        </section>

        {admin && <NumbersPanel compact />}
        {admin && <LiveQueue limit={8} />}
        {!admin && d && (
          <section className="d-wa">
            <span className="d-wa-ico"><WhatsAppIcon size={28} /></span>
            <div className="d-wa-text">
              <div className="d-wa-title">{d.whatsapp.connected ? `School WhatsApp: ${d.whatsapp.connected} number${d.whatsapp.connected > 1 ? 's' : ''} online` : 'School WhatsApp is offline'}</div>
              <div className="d-wa-sub">
                {d.whatsapp.connected ? `${fmtNum(d.whatsapp.leftToday)} more parents can be messaged today` : 'Ask the admin to link a school number'}
              </div>
            </div>
            <span className={`pill ${d.whatsapp.connected ? 'green' : 'red'}`}>{d.whatsapp.connected ? 'Online' : 'Offline'}</span>
          </section>
        )}

        <div className="d-push"><PushCard compact /></div>

        <div className="d-stats">
          {admin
            ? <Stat to="/groups" icon={Users} num={s.students} label="Total Students" growth={s.studentsGrowth} />
            : <Stat to="/groups" icon={Layers} num={s.groups} label="My Groups" />}
          <Stat to="/groups" icon={UsersTwo} num={s.parents} label="Total Parents" growth={s.parentsGrowth} />
          {admin
            ? <Stat to="/groups" icon={GraduationCap} num={s.groups} label="Total Groups" />
            : <Stat to="/messages?tab=drafts" icon={PencilLine} num={s.drafts} label="Drafts" />}
          <Stat to="/history" icon={WhatsAppIcon} num={s.sent} label="Messages Sent" growth={s.sentGrowth} />
          <Stat to={admin ? '/messages?tab=approvals' : '/messages?tab=pending'} icon={Clock} num={s.pending} label={admin ? 'Pending Messages' : 'Awaiting Approval'} />
          <Stat to="/history?status=failed" icon={Warning} num={s.failed} label="Failed Messages" />
        </div>

        <div className="d-section-head">
          <h3><Lightning size={22} weight="fill" className="bolt" /> Quick Actions</h3>
          <Link to="/messages" className="d-link">View All <ArrowRight size={17} weight="bold" /></Link>
        </div>
        <div className="d-actions">
          <Action to="/compose" icon={Send} title="Send Message" sub="Notify your community" />
          <Action to="/groups/new" icon={UserPlus} title="Create Group" sub="Manage groups" />
          <Action to="/history" icon={ChartBar} title="View Reports" sub="Check analytics" />
          <Action to="/settings" icon={Settings} title="Settings" sub="Customize app" />
        </div>

        <div className="d-section-head">
          <h3><RotateCcwClock size={21} weight="bold" className="bolt" /> Recent Activity</h3>
          <Link to="/history" className="d-link">View All <ArrowRight size={17} weight="bold" /></Link>
        </div>
        <section className="d-card">
          {d && !d.recent.length && <Empty icon={Inbox}>No messages yet. Tap <b>Send Message</b> to get started.</Empty>}
          <ul className="activity">
            {(d?.recent || []).map((m) => {
              const Icon = ACT_ICON[m.status] || Send;
              const to = admin && m.status === 'pending' ? `/approvals/${m.id}` : m.status === 'rejected' ? `/compose/${m.id}` : `/history/${m.id}`;
              return (
                <li key={m.id}>
                  <Link to={to}>
                    <span className="round-ico"><Icon size={18} weight="bold" /></span>
                    <span className="act-body">
                      <div className="act-title">{m.title}</div>
                      <div className="act-sub">To: {m.groups.join(', ') || '—'} • {fmtWhen(m.at)}</div>
                    </span>
                    <StatusPill status={m.status} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <SearchSheet open={searchOpen} onClose={() => setSearchOpen(false)} />
      <Sheet open={notesOpen} onClose={() => setNotesOpen(false)} title="Notifications">
        {!notes?.length && <Empty icon={Bell}>You're all caught up.</Empty>}
        <div className="list">
          {(notes || []).map((n) => (
            <button key={n.id} className="item" onClick={() => { setNotesOpen(false); if (n.link) nav(n.link); }}>
              <span className="round-ico"><Bell size={18} /></span>
              <span className="grow">
                <div style={{ fontSize: 14, fontWeight: n.read ? 400 : 600 }}>{n.text}</div>
                <div className="item-sub">{fmtWhen(n.created_at)}</div>
              </span>
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}

function SearchSheet({ open, onClose }) {
  const nav = useNavigate();
  const [term, setTerm] = useState('');
  const [res, setRes] = useState({ groups: [], messages: [] });
  useEffect(() => {
    if (!open || !term.trim()) { setRes({ groups: [], messages: [] }); return; }
    const t = setTimeout(async () => {
      const [groups, messages] = await Promise.all([
        api.get(`/groups?q=${encodeURIComponent(term)}`).catch(() => []),
        api.get(`/messages?q=${encodeURIComponent(term)}`).catch(() => []),
      ]);
      setRes({ groups: groups.slice(0, 6), messages: messages.slice(0, 8) });
    }, 250);
    return () => clearTimeout(t);
  }, [term, open]);
  const go = (to) => { onClose(); nav(to); };
  return (
    <Sheet open={open} onClose={onClose} title="Search">
      <input className="input" autoFocus placeholder="Groups or messages…" value={term} onChange={(e) => setTerm(e.target.value)} />
      {res.groups.length > 0 && <h4 style={{ margin: '16px 0 8px' }}>Groups</h4>}
      <div className="list">
        {res.groups.map((g) => (
          <button key={g.id} className="item" onClick={() => go(`/groups/${g.id}`)}>
            <span className="round-ico"><Users size={18} /></span>
            <span className="grow"><div className="item-title">{g.name}</div><div className="item-sub">{g.students} students</div></span>
          </button>
        ))}
      </div>
      {res.messages.length > 0 && <h4 style={{ margin: '16px 0 8px' }}>Messages</h4>}
      <div className="list">
        {res.messages.map((m) => (
          <button key={m.id} className="item" onClick={() => go(`/history/${m.id}`)}>
            <span className="grow"><div className="item-title">{m.title}</div><div className="item-sub">{fmtWhen(m.sent_at || m.updated_at)}</div></span>
            <StatusPill status={m.status} />
          </button>
        ))}
      </div>
      {term && !res.groups.length && !res.messages.length && <Empty icon={Search}>No matches yet.</Empty>}
    </Sheet>
  );
}
