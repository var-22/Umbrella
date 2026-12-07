import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, Repeat, LogOut, UserCog, FileText, KeyRound, Check, Palette, ListChecks, Download } from '../icons.jsx';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { TopBar, Sheet, useToast, useData, WhatsAppIcon, UmbrellaLogo } from '../components/ui.jsx';
import { THEMES, getTheme, applyTheme } from '../theme.js';
import PushCard from '../components/PushCard.jsx';
import { openInstall } from '../components/InstallSheet.jsx';
import { isStandalone } from '../install.js';

function Row({ to, href, onClick, icon: Icon, title, sub, right }) {
  const inner = (
    <>
      <span className="tile" style={{ width: 44, height: 44 }}><Icon size={22} /></span>
      <span className="grow"><div className="item-title">{title}</div>{sub && <div className="item-sub">{sub}</div>}</span>
      {right}
      <ChevronRight className="chev" size={18} />
    </>
  );
  if (href) return <a href={href} className="item">{inner}</a>; // a separate page (not part of the app's routes)
  return to ? <Link to={to} className="item">{inner}</Link> : <button className="item" onClick={onClick}>{inner}</button>;
}

export default function Settings() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const admin = user.role === 'admin';
  const { data: wa } = useData('/whatsapp');
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [theme, setTheme] = useState(getTheme());
  const pickTheme = (t) => {
    setTheme(applyTheme(t.id, { animate: true }));
    toast(`${t.name} colour applied`);
  };

  const changePw = async (e) => {
    e.preventDefault();
    try { await api.post('/auth/password', pw); toast('Password changed'); setPwOpen(false); setPw({ current: '', next: '' }); }
    catch (err) { toast(err.message); }
  };

  return (
    <>
      <TopBar back={false} title="Settings" />
      <div className="page">
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span className="avatar" style={{ background: 'var(--grad)', color: '#fff' }}>{user.name[0]?.toUpperCase()}</span>
          <div className="grow">
            <div className="item-title" style={{ fontSize: 17 }}>{user.name}</div>
            <div className="item-sub">{user.email || user.phone}</div>
            <span className="pill solid" style={{ marginTop: 6, textTransform: 'capitalize' }}>{user.role}</span>
          </div>
        </div>

        <PushCard />

        <div className="card">
          <h4><Palette size={18} weight="fill" /> App colour</h4>
          <div className="theme-grid" role="radiogroup" aria-label="App colour">
            {THEMES.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={theme === t.id}
                className={`theme-swatch ${theme === t.id ? 'on' : ''}`} onClick={() => pickTheme(t)}>
                <span className="theme-dot" style={{ background: `linear-gradient(135deg, ${t.colors[0]}, ${t.colors[1]} 55%, ${t.colors[2]})` }}>
                  {theme === t.id && <Check size={22} weight="bold" />}
                </span>
                {t.name}
              </button>
            ))}
          </div>
          <div className="theme-preview">
            <UmbrellaLogo size={44} />
            <div>
              <div style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: 16 }}>The Learning Umbrella</div>
              <div style={{ fontSize: 12.5, opacity: .92 }}>Preview of your app colour</div>
            </div>
          </div>
        </div>

        <div className="list">
          <Row to="/settings/whatsapp" icon={WhatsAppIcon} title="WhatsApp numbers"
            sub={wa ? `${wa.summary.connected} of ${wa.summary.numbers} connected · ${wa.summary.sentToday}/${wa.summary.dailyTotal} sent today` : 'School numbers messages are sent from'}
            right={<span className={`pill ${wa?.summary.connected ? 'green' : 'red'}`}>{wa?.summary.connected ? 'Online' : 'Offline'}</span>} />
          <Row to="/settings/templates" icon={FileText} title="Message templates" sub={admin ? 'Create and manage templates' : 'Browse templates'} />
          {admin && <Row to="/settings/staff" icon={UserCog} title="Staff & roles" sub="Add teachers, assign classes, reset passwords" />}
          {!isStandalone() && <Row onClick={openInstall} icon={Download} title="Install the app" sub="Put it on your home screen or desktop: full-screen, offline, notifications" />}
          <Row href="/guide.html" icon={ListChecks} title="User guide" sub="Features, every module and the sending limits. Works offline" />
          <Row onClick={() => setPwOpen(true)} icon={KeyRound} title="Change password" />
          <Row onClick={logout} icon={LogOut} title="Sign out" />
        </div>
      </div>

      <Sheet open={pwOpen} onClose={() => setPwOpen(false)} title="Change password">
        <form onSubmit={changePw}>
          <label className="field"><span>Current password</span><input className="input" type="password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></label>
          <label className="field"><span>New password</span><input className="input" type="password" required minLength={8} autoComplete="new-password" placeholder="At least 8 characters" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></label>
          <button className="btn primary block">Update password</button>
        </form>
      </Sheet>
    </>
  );
}
