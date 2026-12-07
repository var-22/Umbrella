// Premium in-app notification: a glass banner that slides down from the top (iPhone style).
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X } from '@phosphor-icons/react';
import { UmbrellaMark } from './ui.jsx';
import { listenForPushes, playChime } from '../push.js';

const ACCENT = { approval: '#ff7a1f', approved: '#10b981', rejected: '#f59e0b', sent: '#3b82f6', whatsapp: '#ef4444', general: '#ff3d6e' };

export default function NotifyBanner() {
  const nav = useNavigate();
  const [items, setItems] = useState([]); // newest first, at most 3
  const timers = useRef({});

  const close = useCallback((id) => {
    setItems((list) => list.map((n) => (n.id === id ? { ...n, leaving: true } : n)));
    setTimeout(() => setItems((list) => list.filter((n) => n.id !== id)), 320);
    clearTimeout(timers.current[id]);
  }, []);

  useEffect(() => {
    const show = (d) => {
      const id = Date.now() + Math.random();
      setItems((list) => [{ id, ...d }, ...list].slice(0, 3));
      timers.current[id] = setTimeout(() => close(id), 6000);
    };
    const offPush = listenForPushes(show);
    const onPreview = (e) => { playChime(); show(e.detail); };
    window.addEventListener('lu-preview', onPreview);
    return () => { offPush(); window.removeEventListener('lu-preview', onPreview); };
  }, [close]);

  if (!items.length) return null;
  return (
    <div className="nb-stack" role="status" aria-live="polite">
      {items.map((n) => (
        <div key={n.id} className={`nb ${n.leaving ? 'out' : ''}`} style={{ '--nb': ACCENT[n.kind] || ACCENT.general }}
          onClick={() => { close(n.id); if (n.url) nav(n.url); }}>
          <span className="nb-icon"><UmbrellaMark size={30} labels={false} /></span>
          <div className="nb-body">
            <div className="nb-top"><span className="nb-app">THE LEARNING UMBRELLA</span><span className="nb-time">now</span></div>
            <div className="nb-title">{n.title}</div>
            <div className="nb-text">{n.body}</div>
          </div>
          <button className="nb-x" aria-label="Dismiss" onClick={(e) => { e.stopPropagation(); close(n.id); }}><X size={14} weight="bold" /></button>
          <span className="nb-bar" />
        </div>
      ))}
    </div>
  );
}
