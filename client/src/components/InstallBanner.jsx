import { useState } from 'react';
import { DownloadSimple, X, Export, PlusSquare } from '@phosphor-icons/react';
import { PhoneArt } from './art.jsx';
import { useInstall, promptInstall, isStandalone } from '../install.js';

const KEY = 'umbrella_install_dismissed';
const wasDismissed = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// Phones only: a small "Install the app" banner while the app is open in a browser tab.
// (On every device, Settings → Install the app is always there too.)
export default function InstallBanner() {
  const { canPrompt, installed } = useInstall();
  const [hidden, setHidden] = useState(wasDismissed);
  const [iosHelp, setIosHelp] = useState(false);

  const dismiss = () => {
    setHidden(true);
    try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ }
  };

  const install = async () => {
    if (canPrompt) { if (await promptInstall()) setHidden(true); }
    else setIosHelp(true);
  };

  const phone = window.innerWidth <= 820;
  if (hidden || installed || isStandalone() || !phone || !(canPrompt || isIOS())) return null;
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
