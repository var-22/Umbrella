import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Users, Merge, Send, Pencil, Trash } from '../icons.jsx';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { TopBar, useData, Empty, Sheet, useToast } from '../components/ui.jsx';

const TYPE_LABEL = { class: 'Class', section: 'Section', bus: 'Bus route', club: 'Club', event: 'Event', custom: 'Custom' };

export default function Groups() {
  const { user } = useAuth();
  const admin = user.role === 'admin';
  const nav = useNavigate();
  const toast = useToast();
  const [del, setDel] = useState(null);
  const [delBusy, setDelBusy] = useState(false);
  const doDelete = async () => {
    setDelBusy(true);
    try { await api.del(`/groups/${del.id}`); toast(`"${del.name}" deleted`); setDel(null); reload(); }
    catch (e) { toast(e.message); } finally { setDelBusy(false); }
  };
  const [tab, setTab] = useState('0');
  const [search, setSearch] = useState('');
  const [teacher, setTeacher] = useState('');
  const [merging, setMerging] = useState(false);
  const [picked, setPicked] = useState([]);
  const [mergeName, setMergeName] = useState('');
  const [mergeOpen, setMergeOpen] = useState(false);

  const params = new URLSearchParams({ archived: tab, q: search, ...(teacher && { teacher_id: teacher }) });
  const { data: groups, reload } = useData(`/groups?${params}`);
  const { data: users } = useData(admin ? '/auth/users' : null);
  // only real teachers (admins already see every group)
  const teacherList = (users || []).filter((u) => u.roles.includes('teacher') && !u.roles.includes('admin'));

  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const doMerge = async () => {
    try {
      const { id } = await api.post('/groups/merge', { ids: picked, name: mergeName });
      toast('Groups merged');
      setMergeOpen(false); setMerging(false); setPicked([]); setMergeName('');
      nav(`/groups/${id}`);
    } catch (e) { toast(e.message); }
  };

  return (
    <>
      <TopBar
        back={false}
        title={admin ? 'All Groups' : 'My Groups'}
        sub={admin ? 'Every group of students in the school' : 'Groups you can send messages to'}
        right={admin && (
          <button className="icon-btn" aria-label="Merge groups" onClick={() => { setMerging(!merging); setPicked([]); }}>
            <Merge size={20} />
          </button>
        )}
      />
      <div className="page">
        <div className="tabs">
          <button className={tab === '0' ? 'on' : ''} onClick={() => setTab('0')}>Active</button>
          <button className={tab === '1' ? 'on' : ''} onClick={() => setTab('1')}>Archived</button>
        </div>
        <input className="input" placeholder="Search groups…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ marginBottom: 10 }} />
        {admin && teacherList.length > 0 && (
          <label className="field" style={{ marginBottom: 14 }}>
            <span>Filter the list</span>
            <select className="input" value={teacher} onChange={(e) => setTeacher(e.target.value)}>
              <option value="">Show all groups</option>
              {teacherList.map((u) => <option key={u.id} value={u.id}>Show only {u.name}'s groups</option>)}
            </select>
          </label>
        )}

        {merging && (
          <div className="ok" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="grow">Pick groups to merge ({picked.length} selected)</span>
            <button className="btn sm green" disabled={picked.length < 2} onClick={() => setMergeOpen(true)}>Merge</button>
          </div>
        )}

        {groups && !groups.length && (
          <Empty icon={Users}>{tab === '1' ? 'No archived groups.' : <>No groups yet. Tap <b>+</b> to create one.</>}</Empty>
        )}
        <div className="list">
          {(groups || []).map((g) =>
            merging ? (
              <button key={g.id} className={`item ${picked.includes(g.id) ? 'selected' : ''}`} onClick={() => toggle(g.id)}>
                <span className={`check ${picked.includes(g.id) ? 'on' : ''}`}>✓</span>
                <span className="grow"><div className="item-title">{g.name}</div><div className="item-sub">{g.students} students</div></span>
              </button>
            ) : (
              <div key={g.id} className="item">
                <Link to={`/groups/${g.id}`} style={{ display: 'flex', gap: 12, alignItems: 'center', flex: 1, minWidth: 0 }}>
                  <span className="tile" style={{ width: 44, height: 44 }}><Users size={22} weight="duotone" /></span>
                  <span className="grow">
                    <div className="item-title">{g.name}</div>
                    <div className="item-sub">{g.students} student{g.students === 1 ? '' : 's'} · {g.parents} parent{g.parents === 1 ? '' : 's'}</div>
                    {admin && (() => {
                      const real = g.teachers.filter((t) => teacherList.some((u) => u.id === t.id));
                      return <div className="item-sub">{(() => { const creatorIsTeacher = teacherList.some((u) => u.id === g.created_by); const names = [...new Set([...(creatorIsTeacher ? [g.created_by_name] : []), ...real.map((t) => t.name)])]; return names.length ? `Teacher: ${names.join(', ')} · Admins can also use it` : 'Only admins can use this group'; })()}</div>;
                    })()}
                  </span>
                </Link>
                <div className="g-actions">
                  {tab === '0' ? (
                    <Link to={`/compose?group=${g.id}`} className="btn sm" aria-label={`Message ${g.name}`} title="Send a message"><Send size={16} /></Link>
                  ) : (
                    <button className="btn sm" onClick={async () => { await api.post(`/groups/${g.id}/archive`, { archived: false }); toast('Group restored'); reload(); }}>Restore</button>
                  )}
                  <Link to={`/groups/${g.id}`} className="btn sm" aria-label={`Edit ${g.name}`} title="Edit group / add students"><Pencil size={16} /></Link>
                  {(admin || g.created_by === user.id) && (
                    <button className="btn sm danger" aria-label={`Delete ${g.name}`} title="Delete group" onClick={() => setDel(g)}><Trash size={16} /></button>
                  )}
                </div>
              </div>
            )
          )}
        </div>
      </div>
      <Link to="/groups/new" className="fab" aria-label="New group"><Plus size={28} /></Link>

      <Sheet open={!!del} onClose={() => setDel(null)} title="Delete this group?">
        {del && (
          <>
            <p style={{ marginTop: 0, lineHeight: 1.55 }}>
              <b>{del.name}</b> ({del.students} student{del.students === 1 ? '' : 's'}) will be deleted for good.
            </p>
            <p className="hint">Messages already sent to this group and their reports are kept. The students stay in the school list. If you might need it again, archive it instead (open it and tap the box icon).</p>
            <button className="btn danger block" disabled={delBusy} onClick={doDelete}><Trash size={16} /> Delete group</button>
            <button className="btn outline block" style={{ marginTop: 10 }} onClick={() => setDel(null)}>Keep it</button>
          </>
        )}
      </Sheet>

      <Sheet open={mergeOpen} onClose={() => setMergeOpen(false)} title="Merge groups">
        <p className="hint" style={{ marginTop: 0 }}>A new group is created with every student from the {picked.length} selected groups. The originals are archived.</p>
        <label className="field"><span>New group name</span><input className="input" value={mergeName} onChange={(e) => setMergeName(e.target.value)} /></label>
        <button className="btn primary block" disabled={!mergeName.trim()} onClick={doMerge}>Merge groups</button>
      </Sheet>
    </>
  );
}
