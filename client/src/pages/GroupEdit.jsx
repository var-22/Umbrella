import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { UserPlus, Upload, ListChecks, Trash, Archive, Users, Pencil } from '../icons.jsx';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { readSheetFile } from '../sheet.js';
import { TopBar, Sheet, Spinner, useToast, useData, Empty } from '../components/ui.jsx';

// Pre-school groups are simple: a group name and the students in it
// (child's name, parent's name, parent's WhatsApp number).
const blank = { name: '', parent_name: '', parent_phone: '' };

// CSV columns: Student name, Parent name, WhatsApp number (header row optional)
function mapCsv(rows) {
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const find = (...keys) => head.findIndex((h) => keys.some((k) => h.includes(k)));
  let idx = {
    parent_name: find('parent', 'father', 'mother', 'guardian'),
    parent_phone: find('whatsapp', 'phone', 'mobile', 'number', 'contact'),
    name: find('student', 'child', 'kid', 'name'),
  };
  if (idx.name === idx.parent_name) idx.name = head.findIndex((h, i) => h.includes('name') && i !== idx.parent_name);
  const hasHeader = idx.parent_phone >= 0 && idx.name >= 0;
  if (!hasHeader) idx = { name: 0, parent_name: 1, parent_phone: 2 };
  return rows.slice(hasHeader ? 1 : 0).map((r) => Object.fromEntries(Object.entries(idx).map(([k, i]) => [k, i >= 0 ? (r[i] || '').trim() : ''])));
}

export default function GroupEdit() {
  const { id } = useParams();
  const { user } = useAuth();
  const admin = user.role === 'admin';
  const nav = useNavigate();
  const toast = useToast();
  const fileRef = useRef();
  const [g, setG] = useState({ name: '', teacher_ids: [], members: [] });
  const [loaded, setLoaded] = useState(!id);
  const [draft, setDraft] = useState(blank);
  const [editIndex, setEditIndex] = useState(null); // null = add new
  const [addOpen, setAddOpen] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { data: users } = useData(admin ? '/auth/users' : null);

  useEffect(() => {
    if (!id) return;
    api.get(`/groups/${id}`).then((d) => {
      setG({ name: d.name, teacher_ids: d.teachers.map((t) => t.id), members: d.members });
      setLoaded(true);
    }).catch((e) => setError(e.message));
  }, [id]);

  const set = (k, v) => setG((x) => ({ ...x, [k]: v }));

  const openAdd = () => { setDraft(blank); setEditIndex(null); setAddOpen(true); };
  const openEdit = (i) => { setDraft({ ...blank, ...g.members[i] }); setEditIndex(i); setAddOpen(true); };
  const saveStudent = (e) => {
    e.preventDefault();
    if (editIndex === null) {
      set('members', [...g.members, draft]);
      setDraft(blank);
      toast('Student added. Add another or close');
    } else {
      set('members', g.members.map((m, i) => (i === editIndex ? { ...m, ...draft } : m)));
      setAddOpen(false);
      toast('Student updated');
    }
  };
  const removeMember = (i) => set('members', g.members.filter((_, j) => j !== i));

  const onFile = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    let rows;
    try {
      rows = mapCsv(await readSheetFile(f)).filter((r) => r.name || r.parent_phone);
    } catch (err) {
      toast(err.message);
      return;
    }
    if (!rows.length) { toast(`No students found in ${f.name}. Columns needed: Student name, Parent name, WhatsApp number`); return; }
    set('members', [...g.members, ...rows]);
    toast(`Imported ${rows.length} students from ${f.name}`);
  };

  // show a problem where it can't be missed: message pop-up + scroll to the top
  const fail = (msg) => { setError(msg); toast(msg); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  // One tap saves. A review dialog only appears when some students have problems.
  const review = async (compose = false) => {
    setError('');
    let members = g.members;
    // a student typed into the Add box but never added: include it automatically
    if (editIndex === null && draft.name.trim() && String(draft.parent_phone).trim()) {
      members = [...members, draft];
      set('members', members);
      setDraft(blank);
    }
    if (!g.name.trim()) return fail('Give the group a name, for example "Sunflower Class" or "Toddlers"');
    if (!members.length) return fail('Add at least one student: tap "Add student", fill in the details and tap the Add student button');
    setBusy(true);
    let v;
    try { v = await api.post('/groups/validate', { members }); } catch (e) { setBusy(false); return fail(e.message); }
    setBusy(false);
    if (v.flagged.length) {
      const parents = new Set(members.map((m) => String(m.parent_phone).replace(/\D/g, '').slice(-10))).size;
      setSummary({ ...v, students: members.length, parents, compose, members });
      return;
    }
    await save(compose, members);
  };

  const save = async (compose, members = g.members) => {
    setBusy(true);
    try {
      const body = { name: g.name.trim(), type: 'custom', class_name: null, section: null, teacher_ids: g.teacher_ids, members };
      const res = id ? await api.put(`/groups/${id}`, body) : await api.post('/groups', body);
      toast(`Saved ${res.saved} students${res.flagged.length ? ` (${res.flagged.length} skipped)` : ''}`);
      nav(compose ? `/compose?group=${res.id}` : '/groups', { replace: true });
    } catch (e) {
      setSummary(null);
      fail(e.message);
    } finally {
      setBusy(false);
    }
  };

  const [delOpen, setDelOpen] = useState(false);
  const deleteGroup = async () => {
    setBusy(true);
    try {
      await api.del(`/groups/${id}`);
      toast('Group deleted');
      nav('/groups', { replace: true });
    } catch (e) { toast(e.message); setBusy(false); }
  };

  const archive = async () => {
    if (!confirm('Archive this group? It will no longer appear in your group list.')) return;
    try {
      await api.post(`/groups/${id}/archive`);
      toast('Group archived');
      nav('/groups', { replace: true });
    } catch (e) { toast(e.message); }
  };

  if (!loaded) return <><TopBar title="Group" /><div className="page">{error ? <div className="error">{error}</div> : <Spinner />}</div></>;

  // only real teachers (admins can already message every group)
  const teachers = (users || []).filter((u) => u.roles.includes('teacher') && !u.roles.includes('admin'));
  const flaggedRows = new Set((summary?.flagged || []).map((f) => f.row - 1));

  return (
    <>
      <TopBar
        title={id ? 'Edit Group' : 'New Group'}
        sub={`${g.members.length} student${g.members.length === 1 ? '' : 's'}`}
        right={id && <button className="icon-btn" aria-label="Archive group" onClick={archive}><Archive size={20} /></button>}
      />
      <div className="page">
        {error && <div className="error">{error}</div>}

        {/* step 1: name */}
        <div className="card">
          <div className="step-label"><span className="step-num">1</span> Group name</div>
          <input className="input" value={g.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Sunflower Class, Toddlers, Day Care" />
          {admin && (
            <div className="field" style={{ margin: '14px 0 0' }}>
              <span>Teachers who can message this group <em className="opt">(optional)</em></span>
              <div className="chips">
                {teachers.map((t) => {
                  const on = g.teacher_ids.includes(t.id);
                  return <button key={t.id} type="button" className={`chip ${on ? 'on' : ''}`} onClick={() => set('teacher_ids', on ? g.teacher_ids.filter((x) => x !== t.id) : [...g.teacher_ids, t.id])}>{t.name}</button>;
                })}
                {!teachers.length && <span className="hint">No teachers yet. Add staff in Settings.</span>}
              </div>
            </div>
          )}
        </div>

        {/* step 2: students */}
        <div className="card">
          <div className="step-label"><span className="step-num">2</span> Students in this group</div>
          <div className="btn-row" style={{ marginBottom: 12 }}>
            <button className="btn sm primary" onClick={openAdd}><UserPlus size={16} /> Add student</button>
            <button className="btn sm" onClick={() => setPickOpen(true)}><ListChecks size={16} /> From list</button>
            <button className="btn sm" onClick={() => fileRef.current.click()}><Upload size={16} /> CSV / Excel</button>
            <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,.xlsx" hidden onChange={onFile} />
          </div>
          {!g.members.length && <Empty icon={Users}>No students yet. Tap <b>Add student</b> to add a child and their parent's WhatsApp number.</Empty>}
          {g.members.map((m, i) => (
            <div className="student-row" key={i} style={flaggedRows.has(i) ? { background: 'var(--red-bg)' } : undefined}>
              <span className="student-avatar">{(m.name || '?')[0].toUpperCase()}</span>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="item-title" style={{ fontSize: 14.5 }}>{m.name || <i>No name</i>}</div>
                <div className="item-sub">{m.parent_name || 'Parent'} · {m.parent_phone || <b style={{ color: 'var(--red)' }}>no number</b>}</div>
              </div>
              <button className="btn sm" onClick={() => openEdit(i)} aria-label={`Edit ${m.name}`}><Pencil size={15} /></button>
              <button className="btn sm danger" onClick={() => removeMember(i)} aria-label={`Remove ${m.name}`}><Trash size={15} /></button>
            </div>
          ))}
          <p className="hint" style={{ marginBottom: 0 }}>Upload a CSV or Excel (.xlsx) file with columns: Student name, Parent name, WhatsApp number.</p>
        </div>

        <div className="btn-row save-row">
          <button className="btn outline" disabled={busy} onClick={() => review(true)}>Save &amp; send message</button>
          <button className="btn primary" disabled={busy} onClick={() => review(false)}>{busy ? <Spinner /> : 'Save group'}</button>
        </div>

        {id && (
          <div className="card danger-zone">
            <h4>Remove this group</h4>
            <p className="hint" style={{ marginTop: 0 }}>Archive hides it but you can restore it later. Delete removes it for good. Past messages and reports are kept either way.</p>
            <div className="btn-row">
              <button className="btn outline" disabled={busy} onClick={archive}><Archive size={16} /> Archive</button>
              <button className="btn danger" disabled={busy} onClick={() => setDelOpen(true)}><Trash size={16} /> Delete group</button>
            </div>
          </div>
        )}
        <Sheet open={delOpen} onClose={() => setDelOpen(false)} title="Delete this group?">
          <p style={{ marginTop: 0, lineHeight: 1.55 }}><b>{g.name || 'This group'}</b> ({g.members.length} students) will be deleted for good. The students stay in the school list.</p>
          <button className="btn danger block" disabled={busy} onClick={deleteGroup}>{busy ? <Spinner /> : <><Trash size={16} /> Delete group</>}</button>
          <button className="btn outline block" style={{ marginTop: 10 }} onClick={() => setDelOpen(false)}>Keep it</button>
        </Sheet>
      </div>

      <Sheet open={addOpen} onClose={() => setAddOpen(false)} title={editIndex === null ? 'Add student' : 'Edit student'}>
        <form onSubmit={saveStudent}>
          <label className="field"><span>Student name</span><input className="input" required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Aarav" /></label>
          <label className="field"><span>Parent name</span><input className="input" value={draft.parent_name} onChange={(e) => setDraft({ ...draft, parent_name: e.target.value })} placeholder="e.g. Priya" /></label>
          <label className="field"><span>Parent WhatsApp number</span><input className="input" required type="tel" placeholder="+91 98765 43210" value={draft.parent_phone} onChange={(e) => setDraft({ ...draft, parent_phone: e.target.value })} /></label>
          <button className="btn primary block">{editIndex === null ? 'Add student' : 'Save changes'}</button>
        </form>
      </Sheet>

      <PickStudents open={pickOpen} onClose={() => setPickOpen(false)} existing={g.members} onPick={(list) => { set('members', [...g.members, ...list]); setPickOpen(false); toast(`Added ${list.length} students`); }} />

      <Sheet open={!!summary} onClose={() => setSummary(null)} title="Some students need fixing">
        {summary && (
          <>
            <div className="stats" style={{ gridTemplateColumns: '1fr 1fr 1fr', marginBottom: 14 }}>
              {[['Students', summary.students], ['Parents', summary.parents], ['Problems', summary.flagged.length]].map(([l, n]) => (
                <div key={l} className="card" style={{ margin: 0, textAlign: 'center', padding: 12 }}>
                  <div className="stat-num" style={{ color: l === 'Problems' && n ? 'var(--red)' : undefined }}>{n}</div>
                  <div className="item-sub">{l}</div>
                </div>
              ))}
            </div>
            {summary.flagged.length > 0 && (
              <div className="error">
                These students will be skipped:
                <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                  {summary.flagged.slice(0, 8).map((f) => <li key={f.row}>{f.name || `Row ${f.row}`}: {f.issues.join(', ')}</li>)}
                  {summary.flagged.length > 8 && <li>…and {summary.flagged.length - 8} more</li>}
                </ul>
              </div>
            )}
            <div className="btn-row">
              <button className="btn outline" disabled={busy} onClick={() => setSummary(null)}>Go back and fix</button>
              <button className="btn primary" disabled={busy} onClick={() => save(summary.compose, summary.members)}>{busy ? <Spinner /> : 'Save without them'}</button>
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}

function PickStudents({ open, onClose, existing, onPick }) {
  const [term, setTerm] = useState('');
  const [sel, setSel] = useState([]);
  const { data } = useData(open ? `/students?q=${encodeURIComponent(term)}` : null);
  const have = new Set(existing.map((m) => m.id).filter(Boolean));
  const list = (data || []).filter((s) => !have.has(s.id));
  useEffect(() => { if (!open) setSel([]); }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title="Add from student list">
      <input className="input" placeholder="Search by student, parent or number" value={term} onChange={(e) => setTerm(e.target.value)} style={{ marginBottom: 12 }} />
      {data && !list.length && <Empty icon={Users}>No students found. Students appear here once they're added to any group.</Empty>}
      <div className="list" style={{ marginBottom: 14 }}>
        {list.map((s) => {
          const on = sel.some((x) => x.id === s.id);
          return (
            <button key={s.id} className={`item ${on ? 'selected' : ''}`} onClick={() => setSel(on ? sel.filter((x) => x.id !== s.id) : [...sel, s])}>
              <span className={`check ${on ? 'on' : ''}`}>✓</span>
              <span className="grow"><div className="item-title">{s.name}</div><div className="item-sub">{s.parent_name || 'Parent'} · {s.parent_phone}</div></span>
            </button>
          );
        })}
      </div>
      <button className="btn primary block" disabled={!sel.length} onClick={() => onPick(sel)}>Add {sel.length || ''} students</button>
    </Sheet>
  );
}
