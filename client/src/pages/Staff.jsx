import { useState } from 'react';
import { Plus, Trash } from '../icons.jsx';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { TopBar, Sheet, useData, useToast } from '../components/ui.jsx';

const blank = { id: null, name: '', email: '', phone: '', password: '', role: 'teacher', classes: '' };

export default function Staff() {
  const { user } = useAuth();
  const toast = useToast();
  const { data: users, reload } = useData('/auth/users');
  const [f, setF] = useState(null);

  const save = async (e) => {
    e.preventDefault();
    const body = { ...f, classes: [], roles: undefined };
    try {
      if (f.id) await api.put(`/auth/users/${f.id}`, body);
      else await api.post('/auth/users', body);
      toast('Saved');
      setF(null);
      reload();
    } catch (err) { toast(err.message); }
  };

  const remove = async () => {
    if (!confirm(`Remove ${f.name}?`)) return;
    try { await api.del(`/auth/users/${f.id}`); toast('Removed'); setF(null); reload(); } catch (err) { toast(err.message); }
  };


  return (
    <>
      <TopBar title="Staff & Roles" sub={`${users?.length || 0} accounts`} />
      <div className="page">
        <div className="list">
          {(users || []).map((u) => (
            <button key={u.id} className="item" onClick={() => setF({ ...blank, ...u, role: u.roles[0] === 'admin' ? 'admin' : 'teacher', email: u.email || '', phone: u.phone || '', password: '', classes: u.classes.join(', ') })}>
              <span className="avatar" style={{ width: 42, height: 42, fontSize: 18 }}>{u.name[0]}</span>
              <span className="grow">
                <div className="item-title">{u.name}</div>
                <div className="item-sub">{u.email || u.phone}</div>
              </span>
              <span className={`role-pill sm ${u.roles[0] === 'admin' ? 'admin' : 'teacher'}`}>{u.roles[0] === 'admin' ? 'Admin' : 'Teacher'}</span>
            </button>
          ))}
        </div>
      </div>
      <button className="fab" aria-label="Add staff" onClick={() => setF({ ...blank })}><Plus size={28} /></button>

      <Sheet open={!!f} onClose={() => setF(null)} title={f?.id ? 'Edit staff' : 'Add staff'}>
        {f && (
          <form onSubmit={save}>
            <label className="field"><span>Name</span><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
            {!f.id && (
              <>
                <label className="field"><span>Email</span><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
                <label className="field"><span>Phone</span><input className="input" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
              </>
            )}
            <label className="field"><span>{f.id ? 'New password (leave blank to keep)' : 'Password'}</span><input className="input" type="text" required={!f.id} minLength={8} autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
            <div className="field"><span>Role (one per person)</span>
              <div className="chips" role="radiogroup">
                {[['teacher', 'Teacher'], ['admin', 'Admin']].map(([r, l]) => (
                  <button type="button" key={r} role="radio" aria-checked={f.role === r} disabled={f.id === user.id}
                    className={`chip ${f.role === r ? 'on' : ''}`} onClick={() => setF({ ...f, role: r })}>{l}</button>
                ))}
              </div>
              <p className="hint" style={{ margin: '6px 0 0' }}>
                {f.role === 'admin'
                  ? 'Admin: sees every group, approves teacher messages, manages staff. Cannot act as a teacher.'
                  : 'Teacher: only their own groups. Messages need admin approval, then the teacher taps Send.'}
              </p>
            </div>
            <button className="btn primary block">Save</button>
            {f.id && f.id !== user.id && <button type="button" className="btn danger block" style={{ marginTop: 10 }} onClick={remove}><Trash size={16} /> Remove</button>}
          </form>
        )}
      </Sheet>
    </>
  );
}
