import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Send, Trash, FileText } from '../icons.jsx';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { TopBar, Sheet, useData, useToast, TEMPLATE_ICONS } from '../components/ui.jsx';

export default function Templates() {
  const { user } = useAuth();
  const admin = user.role === 'admin';
  const nav = useNavigate();
  const toast = useToast();
  const { data, reload } = useData('/messages/templates');
  const [f, setF] = useState(null);

  const save = async (e) => {
    e.preventDefault();
    try { await api.post('/messages/templates', f); toast('Template added'); setF(null); reload(); } catch (err) { toast(err.message); }
  };
  const remove = async (t) => {
    if (!confirm(`Delete "${t.name}"?`)) return;
    await api.del(`/messages/templates/${t.id}`);
    reload();
  };

  return (
    <>
      <TopBar title="Message Templates" sub="Send common messages with one click" />
      <div className="page">
        <div className="list">
          {(data || []).map((t) => {
            const Icon = TEMPLATE_ICONS[t.icon] || FileText;
            return (
              <div key={t.id} className="item" style={{ alignItems: 'flex-start' }}>
                <span className="tile" style={{ width: 44, height: 44 }}><Icon size={22} /></span>
                <span className="grow">
                  <div className="item-title">{t.name}</div>
                  <div className="item-sub" style={{ marginTop: 4, lineHeight: 1.5 }}>{t.body}</div>
                  <div className="btn-row" style={{ marginTop: 10 }}>
                    <button className="btn sm primary" onClick={() => nav(`/compose?template=${t.id}`)}><Send size={14} /> Use</button>
                    {admin && <button className="btn sm danger" onClick={() => remove(t)}><Trash size={14} /></button>}
                  </div>
                </span>
              </div>
            );
          })}
        </div>
      </div>
      {admin && <button className="fab" aria-label="New template" onClick={() => setF({ name: '', body: 'Dear {parent_name}, ', icon: 'file' })}><Plus size={28} /></button>}

      <Sheet open={!!f} onClose={() => setF(null)} title="New template">
        {f && (
          <form onSubmit={save}>
            <label className="field"><span>Name</span><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
            <div className="field"><span>Icon</span>
              <div className="chips">
                {Object.entries(TEMPLATE_ICONS).map(([k, Icon]) => (
                  <button type="button" key={k} className={`chip ${f.icon === k ? 'on' : ''}`} onClick={() => setF({ ...f, icon: k })} aria-label={k}><Icon size={16} /></button>
                ))}
              </div>
            </div>
            <label className="field"><span>Text — use {'{parent_name}'}, {'{student_name}'}, {'{class}'}</span><textarea className="input" required value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
            <button className="btn primary block">Save template</button>
          </form>
        )}
      </Sheet>
    </>
  );
}
