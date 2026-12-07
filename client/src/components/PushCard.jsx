import { useEffect, useState } from 'react';
import { Bell, BellRinging, BellSlash, CheckCircle, DeviceMobile } from '@phosphor-icons/react';
import { pushState, enablePush, disablePush, testPush, playChime, SOUNDS, getSound, setSound } from '../push.js';
import { useToast, Spinner } from './ui.jsx';

const TEXT = {
  on: ['Notifications are on', 'This device pops up a notification with sound when something needs you.'],
  off: ['Notifications are off', 'Turn on to get pop-up alerts on this phone, like WhatsApp or SMS.'],
  blocked: ['Notifications are blocked', 'Allow notifications for this app in your phone or browser settings, then come back.'],
  'ios-install': ['Add the app to your Home Screen first', 'On iPhone: tap Share → Add to Home Screen, open the app from the icon, then turn notifications on here.'],
  unsupported: ['Not supported in this browser', 'Open the app in Chrome (Android) or install it on your iPhone Home Screen.'],
};

// Settings card: turn phone notifications on/off and send a test
export default function PushCard({ compact = false, onDone }) {
  const toast = useToast();
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sound, setSoundState] = useState(getSound());
  const pickSound = (id) => { setSound(id); setSoundState(id); playChime(id); };
  const preview = () => window.dispatchEvent(new CustomEvent('lu-preview', { detail: { kind: 'approval', title: '📝 Approval needed', body: 'Priya Sharma submitted "Art & Craft Day" for Rainbow Toddlers.', url: '/messages?tab=approvals' } }));
  const refresh = () => pushState().then(setState).catch(() => setState('unsupported'));
  useEffect(() => { refresh(); }, []);

  const turnOn = async () => {
    setBusy(true);
    try {
      await enablePush();
      playChime();
      toast('Notifications turned on 🔔');
      await testPush().catch(() => {});
      onDone?.();
    } catch (e) { toast(e.message); }
    setBusy(false); refresh();
  };
  const turnOff = async () => { setBusy(true); await disablePush().catch(() => {}); toast('Notifications turned off'); setBusy(false); refresh(); };
  const test = async () => {
    setBusy(true);
    try { const r = await testPush(); toast(r.sent ? 'Test sent: watch the top of your screen' : 'No device registered yet. Turn notifications on first.'); } catch (e) { toast(e.message); }
    setBusy(false);
  };

  if (!state) return null;
  const [title, sub] = TEXT[state];
  const Icon = state === 'on' ? BellRinging : state === 'blocked' ? BellSlash : state === 'off' ? Bell : DeviceMobile;

  if (compact) {
    if (state !== 'off') return null;
    return (
      <div className="push-nudge">
        <span className="push-ico"><BellRinging size={24} weight="fill" /></span>
        <div className="grow">
          <div className="push-title">Get notified on your phone</div>
          <div className="push-sub">Approvals, replies and sending updates, with a pop-up and sound.</div>
        </div>
        <button className="g-pill" disabled={busy} onClick={turnOn}>{busy ? <><Spinner /> Connecting…</> : 'Turn on'}</button>
      </div>
    );
  }

  return (
    <div className="card push-card">
      <h4><Bell size={18} weight="fill" /> Phone notifications</h4>
      <div className="push-row">
        <span className={`push-ico ${state}`}><Icon size={24} weight="fill" /></span>
        <div className="grow">
          <div className="item-title" style={{ fontSize: 15 }}>{title} {state === 'on' && <CheckCircle size={16} weight="fill" color="var(--green)" style={{ verticalAlign: '-3px' }} />}</div>
          <div className="item-sub">{sub}</div>
        </div>
      </div>
      {busy && state === 'off' && <div className="ok" style={{ marginTop: 12, marginBottom: 0 }}>Connecting to your phone's notification service… this can take up to a minute the first time. Please keep this screen open.</div>}
      <div className="btn-row" style={{ marginTop: 12 }}>
        {state === 'off' && <button className="btn primary" disabled={busy} onClick={turnOn}>{busy ? <Spinner /> : '🔔 Turn on notifications'}</button>}
        {state === 'on' && <>
          <button className="btn primary" disabled={busy} onClick={test}>Send a test</button>
          <button className="btn outline" disabled={busy} onClick={turnOff}>Turn off</button>
        </>}
        {(state === 'blocked' || state === 'unsupported' || state === 'ios-install') && <button className="btn outline" onClick={refresh}>Check again</button>}
      </div>
      <div className="field" style={{ margin: '16px 0 6px' }}>
        <span>Notification sound</span>
        <div className="sound-grid">
          {SOUNDS.map((s) => (
            <button key={s.id} type="button" className={`sound-opt ${sound === s.id ? 'on' : ''}`} onClick={() => pickSound(s.id)}>
              <span className="sound-emoji">{s.emoji}</span>
              <span className="sound-name">{s.name}</span>
              <span className="sound-desc">{s.desc}</span>
              <span className="sound-play">{sound === s.id ? '✓ Selected' : '▶ Play'}</span>
            </button>
          ))}
        </div>
      </div>
      <button className="btn outline block" style={{ marginBottom: 10 }} onClick={preview}>👀 Preview a notification</button>
      <p className="hint" style={{ marginBottom: 0 }}>You'll be notified about: messages waiting for approval, approvals and rejections, sending finished, and WhatsApp disconnects. Turn it on separately on each phone you use.</p>
    </div>
  );
}
