import { useEffect, useState } from 'react';
import { DownloadSimple, X, Export, PlusSquare } from '@phosphor-icons/react';
import { PhoneArt } from './art.jsx';

const KEY = 'umbrella_install_dismissed';
const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// Shows "Install app" on phones when the app is opened in a browser tab.
export default function InstallBanner() {
  const [prompt, setPrompt] = useState(null);
  const [show, setShow] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);

  useEffect(() => {
    let dismissed = false;
    try { dismissed = localStorage.getItem(KEY) === '1'; } catch { /* ignore */ }
    if (isStandalone() || dismissed || window.innerWidth > 820) return;

    const onPrompt = (e) => { e.preventDefault(); setPrompt(e); setShow(true); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    if (isIOS()) setShow(true); // iOS has no install prompt: show instructions instead
    const onInstalled = () => setShow(false);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const dismiss = () => {
    setShow(false);
    try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ }
  };

  const install = async () => {
    if (prompt) {
      prompt.prompt();
      const { outcome } = await prompt.userChoice;
      if (outcome === 'accepted') setShow(false);
      setPrompt(null);
    } else {
      setIosHelp(true);
    }
  };

  if (!show) return null;
  return (
    <div className="install-banner" role="dialog" aria-label="Install app">
      <span className="install-art"><PhoneArt width={58} /></span>
      <div className="grow">
        <div className="install-title">Install the app</div>
        {iosHelp ? (
          <div className="item-sub">
            Tap <Export size={14} weight="bold" style={{ verticalAlign: '-2px' }} /> <b>Share</b>, then <PlusSquare size={14} weight="bold" style={{ verticalAlign: '-2px' }} /> <b>Add to Home Screen</b>
          </div>
        ) : (
          <div className="item-sub">Open full-screen from your home screen</div>
        )}
      </div>
      {!iosHelp && <button className="g-pill" onClick={install}><DownloadSimple size={17} weight="bold" /> Install</button>}
      <button className="icon-close" onClick={dismiss} aria-label="Dismiss"><X size={16} weight="bold" /></button>
    </div>
  );
}
