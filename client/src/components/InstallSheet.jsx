import { useEffect, useState } from 'react';
import { DownloadSimple, Export, PlusSquare, DotsThreeVertical, DotsThree, CheckCircle } from '@phosphor-icons/react';
import { Sheet } from './ui.jsx';
import { useInstall, promptInstall, device } from '../install.js';

const ico = { verticalAlign: '-3px' };

// Step-by-step install help for this exact phone or computer
const STEPS = {
  'ios-safari': ['Tap the Share button', <Export key="i" size={18} weight="bold" style={ico} />, 'at the bottom of Safari', '→ Add to Home Screen', <PlusSquare key="p" size={18} weight="bold" style={ico} />, '→ Add.'],
  'ios-other': ['On iPhone, apps can only be installed from Safari. Open this page in Safari, tap Share', <Export key="i" size={18} weight="bold" style={ico} />, '→ Add to Home Screen.'],
  android: ['Tap the menu', <DotsThreeVertical key="d" size={18} weight="bold" style={ico} />, 'at the top right of Chrome → Install app (or Add to Home screen → Install).'],
  samsung: ['Tap the menu ☰ at the bottom → Add page to → Home screen.'],
  edge: ['Click the menu', <DotsThree key="d" size={18} weight="bold" style={ico} />, 'at the top right of Edge → Apps → Install this site as an app → Install.'],
  chrome: ['Click the install icon at the right end of the address bar, or the menu', <DotsThreeVertical key="d" size={18} weight="bold" style={ico} />, '→ Cast, save and share → Install page as app.'],
  'mac-safari': ['In Safari, click File → Add to Dock.'],
  firefox: ['Firefox can\'t install apps. Open this page in Chrome or Edge to install it.'],
};

export const openInstall = () => window.dispatchEvent(new Event('umbrella:install'));

// One install sheet for the whole app; any button opens it with openInstall()
export function InstallSheetHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const fn = () => setOpen(true);
    window.addEventListener('umbrella:install', fn);
    return () => window.removeEventListener('umbrella:install', fn);
  }, []);
  return <InstallSheet open={open} onClose={() => setOpen(false)} />;
}

export default function InstallSheet({ open, onClose }) {
  const { canPrompt, installed } = useInstall();
  const steps = STEPS[device()] || STEPS.chrome;

  const install = async () => { if (await promptInstall()) onClose(); };

  return (
    <Sheet open={open} onClose={onClose} title="Install the app">
      {installed ? (
        <p className="item-sub" style={{ fontSize: 16 }}><CheckCircle size={20} weight="fill" style={{ ...ico, color: '#11865a' }} /> The app is installed on this device. Open it from your home screen, Start menu or dock.</p>
      ) : (
        <>
          <p className="item-sub" style={{ fontSize: 15, marginTop: 0 }}>Get The Learning Umbrella on your home screen: it opens full-screen like a normal app, works offline and shows notifications.</p>
          {canPrompt && (
            <button className="btn primary block" onClick={install} style={{ marginBottom: 14 }}>
              <DownloadSimple size={19} weight="bold" style={ico} /> Install now
            </button>
          )}
          <div style={{ background: 'var(--soft, #fff3ee)', borderRadius: 14, padding: '12px 14px', fontSize: 15, lineHeight: 1.6 }}>
            <b>{canPrompt ? 'Or by hand:' : 'How to install on this device:'}</b>
            <div style={{ marginTop: 4 }}>{steps.map((s, i) => (typeof s === 'string' ? <span key={i}> {s} </span> : s))}</div>
          </div>
        </>
      )}
    </Sheet>
  );
}
