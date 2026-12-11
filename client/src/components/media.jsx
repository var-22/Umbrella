// Attachments: photos, videos and PDFs sent with a WhatsApp message
import { useRef, useState } from 'react';
import { Image as PhImage, VideoCamera, FilePdf, X, Paperclip } from '@phosphor-icons/react';
import { api, fileType } from '../api.js';

const LIMIT = 100; // same as WhatsApp lets you share at once
const ACCEPT = {
  image: 'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif',
  video: 'video/*,.mp4,.mov,.m4v,.3gp,.mkv,.webm,.avi',
  document: 'application/pdf',
};
// iPhone HEIC photos can't be shown by most browsers: show a file tile instead
const heic = (x) => /hei[cf]/i.test(`${x.mime || ''} ${x.name || ''}`);
const fmtSize = (n) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// Picker + thumbnails used in Compose
export function AttachPicker({ value = [], onChange, onError }) {
  const inputs = { image: useRef(), video: useRef(), document: useRef() };
  const [uploading, setUploading] = useState([]); // [{ key, name, kind, progress, preview }]

  const pick = (kind) => inputs[kind].current?.click();

  const onFiles = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    let count = value.length;
    for (const file of files) {
      if (count + 1 > LIMIT) { onError?.(`You can attach up to ${LIMIT} files`); break; }
      count += 1;
      const key = `${file.name}-${Date.now()}-${Math.random()}`;
      const type = fileType(file);
      const kind = type.startsWith('image/') ? 'image' : type.startsWith('video/') ? 'video' : 'document';
      const preview = kind !== 'document' ? URL.createObjectURL(file) : null;
      setUploading((u) => [...u, { key, name: file.name, kind, progress: 0, preview }]);
      try {
        const meta = await api.upload(file, (p) => setUploading((u) => u.map((x) => (x.key === key ? { ...x, progress: p } : x))));
        onChange((prev) => [...prev, meta]); // add to the latest list (uploads can overlap)
      } catch (err) {
        count -= 1;
        onError?.(err.message);
      } finally {
        setUploading((u) => u.filter((x) => x.key !== key));
        if (preview) setTimeout(() => URL.revokeObjectURL(preview), 30000);
      }
    }
  };

  const remove = (id) => onChange((prev) => prev.filter((a) => a.id !== id));

  return (
    <div className="attach">
      <div className="attach-head">
        <span className="attach-title"><Paperclip size={17} weight="bold" /> Attachments</span>
        <span className="attach-count">{value.length}/{LIMIT}</span>
      </div>
      <div className="attach-actions">
        <button type="button" className="attach-btn" onClick={() => pick('image')}><PhImage size={20} weight="duotone" /> Photo</button>
        <button type="button" className="attach-btn" onClick={() => pick('video')}><VideoCamera size={20} weight="duotone" /> Video</button>
        <button type="button" className="attach-btn" onClick={() => pick('document')}><FilePdf size={20} weight="duotone" /> PDF</button>
        {Object.entries(inputs).map(([k, ref]) => (
          <input key={k} ref={ref} type="file" accept={ACCEPT[k]} multiple={k !== 'video'} hidden onChange={onFiles} />
        ))}
      </div>
      {(value.length > 0 || uploading.length > 0) && (
        <div className="attach-grid">
          {value.map((a) => (
            <div key={a.id} className="attach-tile">
              <MediaThumb a={a} />
              <button type="button" className="attach-x" aria-label={`Remove ${a.name}`} onClick={() => remove(a.id)}><X size={13} weight="bold" /></button>
            </div>
          ))}
          {uploading.map((u) => (
            <div key={u.key} className="attach-tile loading">
              {u.preview && u.kind === 'image' && !heic(u) ? <img src={u.preview} alt="" /> : <div className="attach-doc">{u.kind === 'video' ? <VideoCamera size={26} weight="duotone" /> : <FilePdf size={26} weight="duotone" />}</div>}
              <div className="attach-progress"><span style={{ width: `${u.progress}%` }} /></div>
            </div>
          ))}
        </div>
      )}
      <p className="hint" style={{ marginBottom: 0 }}>Photos, videos and PDFs of any size up to 2 GB (WhatsApp’s limit). A photo or video over 16 MB reaches parents as a file they tap to download. The message text is sent as the caption.</p>
    </div>
  );
}

function MediaThumb({ a }) {
  if (a.kind === 'image' && !heic(a)) return <img src={a.url} alt={a.name} loading="lazy" />;
  if (a.kind === 'image') return <div className="attach-doc"><PhImage size={26} weight="duotone" /><span>{a.name}</span></div>;
  if (a.kind === 'video') return (
    <div className="attach-video">
      <video src={`${a.url}#t=0.5`} muted preload="metadata" playsInline />
      <span className="attach-play"><VideoCamera size={16} weight="fill" /></span>
    </div>
  );
  return (
    <div className="attach-doc">
      <FilePdf size={26} weight="duotone" />
      <span>{a.name}</span>
    </div>
  );
}

// Media shown inside the WhatsApp-style preview bubble
export function BubbleMedia({ attachments = [] }) {
  if (!attachments.length) return null;
  return (
    <div className="bubble-media">
      {attachments.map((a) =>
        a.kind === 'image' && !heic(a) ? <img key={a.id} src={a.url} alt={a.name} loading="lazy" />
        : a.kind === 'image' ? (
          <a key={a.id} className="bubble-doc" href={a.url} target="_blank" rel="noreferrer">
            <PhImage size={28} weight="duotone" />
            <span><b>{a.name}</b><small>Photo · {fmtSize(a.size)}</small></span>
          </a>
        )
        : a.kind === 'video' ? <video key={a.id} src={a.url} controls preload="metadata" playsInline />
        : (
          <a key={a.id} className="bubble-doc" href={a.url} target="_blank" rel="noreferrer">
            <FilePdf size={28} weight="duotone" />
            <span><b>{a.name}</b><small>PDF · {fmtSize(a.size)}</small></span>
          </a>
        ),
      )}
    </div>
  );
}
