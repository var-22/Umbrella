import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useAuth } from './auth.jsx';
import { BottomNav, Spinner } from './components/ui.jsx';
import NotifyBanner from './components/NotifyBanner.jsx';
import { api } from './api.js';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Groups from './pages/Groups.jsx';
import GroupEdit from './pages/GroupEdit.jsx';
import Compose from './pages/Compose.jsx';
import Messages from './pages/Messages.jsx';
import Approval from './pages/Approval.jsx';
import History from './pages/History.jsx';
import HistoryDetail from './pages/HistoryDetail.jsx';
import Settings from './pages/Settings.jsx';
import WhatsApp from './pages/WhatsApp.jsx';
import Staff from './pages/Staff.jsx';
import Templates from './pages/Templates.jsx';

function Shell({ children }) {
  const { user } = useAuth();
  const loc = useLocation();
  const [pending, setPending] = useState(0);
  useEffect(() => {
    if (user?.role !== 'admin') return;
    api.get('/messages?status=pending').then((m) => setPending(m.length)).catch(() => {});
  }, [user, loc.pathname]);
  return (
    <div className="app">
      {children}
      <BottomNav pending={pending} />
      <NotifyBanner />
    </div>
  );
}

export default function App() {
  const { user, loading } = useAuth();
  const loc = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector('.scroller')?.scrollTo(0, 0);
  }, [loc.pathname]);

  if (loading) {
    return <div className="app no-nav" style={{ display: 'grid', placeItems: 'center', color: 'var(--accent)' }}><Spinner size={32} /></div>;
  }
  if (!user) return <div className="app no-nav"><Login /></div>;

  const admin = user.role === 'admin';
  return (
    <Shell>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/groups" element={<Groups />} />
        <Route path="/groups/new" element={<GroupEdit />} />
        <Route path="/groups/:id" element={<GroupEdit />} />
        <Route path="/compose" element={<Compose />} />
        <Route path="/compose/:id" element={<Compose />} />
        <Route path="/messages" element={<Messages />} />
        <Route path="/approvals/:id" element={admin ? <Approval /> : <Navigate to="/messages" />} />
        <Route path="/history" element={<History />} />
        <Route path="/history/:id" element={<HistoryDetail />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/settings/whatsapp" element={<WhatsApp />} />
        <Route path="/settings/staff" element={admin ? <Staff /> : <Navigate to="/settings" />} />
        <Route path="/settings/templates" element={<Templates />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </Shell>
  );
}
