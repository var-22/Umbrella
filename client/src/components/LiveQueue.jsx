// Live sending view: every school WhatsApp number as a lane (queue → sending now → sent count),
// and a running feed of each message as it goes out.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CircleX, Clock, Send } from '../icons.jsx';
import { api, toDate, fmtNum } from '../api.js';
import { Spinner } from './ui.jsx';
import '../whatsapp.css';

function ago(s) {
  const d = toDate(s);
  if (!d) return '';
  const sec = Math.max(0, Math.round((Date.now() - d) / 1000));
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

const TICKS = { sent: ['✓', 'Sent'], delivered: ['✓✓', 'Delivered'], read: ['✓✓', 'Read'] };

function Lane({ n }) {
  const done = n.sentToday >= n.daily_limit;
  const online = n.status === 'open';
  const pct = Math.min(100, Math.round((n.sentToday / Math.max(1, n.daily_limit)) * 100));
  const state = done ? 'done' : n.current ? 'sending' : n.waiting ? (online ? 'sending' : 'paused') : 'idle';
  return (
    <div className={`lq-lane ${state}`}>
      <div className="lq-lane-head">
        <span className={`wn-badge ${online ? 'on' : ''}`}>{n.position}</span>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="wn-name">{n.label}</div>
          <div className="wn-sub">{n.phone ? `+${n.phone}` : 'Not linked'}</div>
        </div>
        <span className={`lq-state ${state}`}>
          {state === 'done' ? 'Done for today' : state === 'sending' ? 'Sending' : state === 'paused' ? 'Offline' : 'Idle'}
        </span>
      </div>

      <div className="lq-count">
        <b>{n.sentToday}</b><span>/ {n.daily_limit} sent</span>
      </div>
      <div className="wn-meter big"><div className={`wn-meter-bar ${done ? 'ok' : ''} ${state === 'sending' ? 'live' : ''}`} style={{ width: `${pct}%` }} /></div>

      {done ? (
        <div className="lq-done"><Check size={16} weight="bold" /> {n.sentToday} sent successfully. This number rests until tomorrow.</div>
      ) : (
        <>
          <div className="lq-now">
            {n.current ? (
              <><Spinner size={14} /> <span>Sending to <b>{n.current.parent_name || 'Parent'}</b> <span className="hint">of {n.current.student_name}</span></span></>
            ) : n.waiting && !online ? (
              <><Clock size={14} /> <span>Waiting for this phone to reconnect</span></>
            ) : n.waiting ? (
              <><Clock size={14} /> <span>Short pause before the next message…</span></>
            ) : (
              <span className="hint">Nothing in the queue</span>
            )}
          </div>
          {n.next.length > 0 && (
            <div className="lq-next">
              <span className="lq-next-label">Up next</span>
              {n.next.map((r) => <span key={r.id} className="lq-chip">{r.parent_name || r.student_name}</span>)}
              {n.waiting > n.next.length + (n.current ? 1 : 0) && <span className="lq-chip more">+{n.waiting - n.next.length - (n.current ? 1 : 0)}</span>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function LiveQueue({ limit = 12 }) {
  const [data, setData] = useState(null);
  const seen = useRef(null); // feed ids already shown, so new ones can animate in
  const [fresh, setFresh] = useState(new Set());

  useEffect(() => {
    let alive = true;
    const load = () => api.get('/whatsapp/live').then((d) => {
      if (!alive) return;
      const ids = d.feed.map((f) => f.id);
      if (seen.current) setFresh(new Set(ids.filter((id) => !seen.current.has(id))));
      seen.current = new Set(ids);
      setData(d);
    }).catch(() => {});
    load();
    const t = setInterval(load, 1500);
    return () => { alive = false; clearInterval(t); };
  }, []);

  if (!data) return <section className="lq"><Spinner /></section>;
  const { numbers, feed, tomorrow, summary: s } = data;
  const sendingNow = numbers.some((n) => n.current || (n.waiting && n.status === 'open'));
  const inQueue = numbers.reduce((a, n) => a + n.waiting, 0);

  return (
    <section className="lq">
      <div className="lq-head">
        <span className={`lq-pulse ${sendingNow ? 'on' : ''}`} />
        <div className="grow">
          <div className="wn-panel-title">Live sending</div>
          <div className="wn-panel-sub">{sendingNow ? 'Messages are going out now' : 'All quiet. Nothing is being sent'}</div>
        </div>
      </div>

      <div className="lq-stats">
        <div><b>{fmtNum(inQueue)}</b><span>In queue</span></div>
        <div><b>{fmtNum(s.sentToday)}</b><span>Sent today</span></div>
        <div><b>{fmtNum(s.leftToday)}</b><span>Room left today</span></div>
        <div className={tomorrow ? 'warn' : ''}><b>{fmtNum(tomorrow)}</b><span>Waiting for tomorrow</span></div>
      </div>

      {numbers.length ? (
        <div className="lq-lanes">{numbers.map((n) => <Lane key={n.id} n={n} />)}</div>
      ) : (
        <p className="hint">Link a WhatsApp number to start sending.</p>
      )}

      <h4 className="lq-feed-title"><Send size={16} /> Latest messages</h4>
      {!feed.length && <p className="hint" style={{ margin: 0 }}>Nothing sent yet.</p>}
      <ul className="lq-feed">
        {feed.slice(0, limit).map((f) => {
          const failed = f.status === 'failed';
          const [tick, word] = TICKS[f.status] || ['', f.status];
          return (
            <li key={f.id} className={fresh.has(f.id) ? 'new' : ''}>
              <Link to={`/history/${f.message_id}`}>
                <span className={`lq-ico ${failed ? 'bad' : 'good'}`}>{failed ? <CircleX size={16} weight="bold" /> : <Check size={16} weight="bold" />}</span>
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="lq-feed-line"><b>{f.parent_name || 'Parent'}</b> <span className="hint">of {f.student_name}</span></span>
                  <span className="lq-feed-sub">
                    {f.title}{f.number_label ? ` · via ${f.number_label}` : ''}{failed && f.error ? ` · ${f.error}` : ''}
                  </span>
                </span>
                <span className="lq-feed-right">
                  {failed ? <span className="lq-tick bad">Failed</span> : <span className={`lq-tick ${f.status}`} title={word}>{tick} {word}</span>}
                  <span className="lq-time">{ago(f.at)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
