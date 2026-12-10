import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { CONFIG } from '../adminConfig';
import { db } from '../adminDb';
import { Empty, PageState, Pager, SearchBox, SortTh, hit, sortRows, ts, useAdminUI, useLoad, usePaged, useSort } from '../ui';
import { formatDate, initialsOf, removeStorageFolder } from '../institutionShared';

async function loadInstitutions() {
  if (db.demo) return { rows: [], demo: true };
  const { data, error } = await supabase
    .from('institutions')
    .select('id, name, location, logo_url, created_at, plants(count)')
    .eq('plants.status', 'published')
    .order('name', { ascending: true });
  if (error) throw error;
  return { rows: data ?? [], demo: false };
}

const GET = {
  name: r => r.name || '',
  plants: r => r.plants?.[0]?.count ?? 0,
  added: r => ts(r.created_at)
};

export default function Institutions() {
  const { toast, confirm } = useAdminUI();
  const st = useLoad(loadInstitutions, []);
  const [busyId, setBusyId] = useState('');

  async function remove(row) {
    const ok = await confirm({
      title: `Delete ${row.name}?`,
      body: 'This removes the institution page and its photos. Its plants stay on CebFlora but are no longer listed under it.',
      danger: true,
      okLabel: 'Delete',
    });
    if (!ok) return;

    setBusyId(row.id);
    const { data, error } = await supabase.from('institutions').delete().eq('id', row.id).select('id');
    if (error || !data || data.length === 0) {
      toast(error ? error.message : 'We couldn’t delete this institution. Check that your account is an admin.');
      setBusyId('');
      return;
    }
    await removeStorageFolder(row.id);
    setBusyId('');
    toast('Institution deleted.');
    st.reload();
  }

  return (
    <>
      <div className="adm-toolbar">
        <Link className="adm-btn adm-btn-gold" to={`${CONFIG.BASE}/institutions/new`}>Add institution</Link>
      </div>

      <PageState st={st}>
        {({ rows, demo }) => {
          if (demo) {
            return (
              <div className="adm-card">
                <h2>Connect Supabase to manage institutions</h2>
                <p className="adm-muted">Demo mode has no database, so there is nothing to list or save yet.</p>
              </div>
            );
          }
          return <InstitutionTable rows={rows} busyId={busyId} onRemove={remove} />;
        }}
      </PageState>
    </>
  );
}

function InstitutionTable({ rows, busyId, onRemove }) {
  const [q, setQ] = useState('');
  const [sort, onSort] = useSort('name');

  const visible = useMemo(() => sortRows(rows.filter(r => hit(q, r.name, r.location)), sort, GET), [rows, q, sort]);
  const pg = usePaged(visible, 10, `${q}|${sort.key}|${sort.dir}`);

  return (
    <div className="adm-panel">
      <div className="adm-tools">
        <SearchBox value={q} onChange={setQ} placeholder="Search name or location" />
        <span className="adm-tools-end">{visible.length} of {rows.length} institutions</span>
      </div>
      <div className="adm-table-card">
        <table className="adm-table">
          <thead>
            <tr>
              <SortTh k="name" sort={sort} onSort={onSort}>Institution</SortTh>
              <SortTh k="plants" sort={sort} onSort={onSort} className="adm-num">Published plants</SortTh>
              <SortTh k="added" sort={sort} onSort={onSort}>Added</SortTh>
              <th scope="col" className="adm-act"><span className="adm-sr">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="adm-table-empty">
                  <Empty>No institutions yet. Add the first one to give it a public page.</Empty>
                </td>
              </tr>
            )}
            {rows.length > 0 && pg.slice.length === 0 && (
              <tr>
                <td colSpan={4} className="adm-table-empty">
                  No institutions match “{q.trim()}”.
                  <div><button type="button" className="adm-btn" onClick={() => setQ('')}>Clear search</button></div>
                </td>
              </tr>
            )}
            {pg.slice.map((row) => (
              <tr key={row.id}>
                <td>
                  <div className="adm-inst">
                    <span className="adm-inst-logo">
                      {row.logo_url ? <img src={row.logo_url} alt="" /> : <span aria-hidden="true">{initialsOf(row.name)}</span>}
                    </span>
                    <div>
                      <Link className="adm-plain" to={`${CONFIG.BASE}/institutions/${row.id}`}>{row.name}</Link>
                      {row.location && <div className="adm-sci">{row.location}</div>}
                    </div>
                  </div>
                </td>
                <td className="adm-num">{row.plants?.[0]?.count ?? 0}</td>
                <td>{formatDate(row.created_at)}</td>
                <td className="adm-act">
                  <div className="adm-row-actions">
                    <Link className="adm-pill" to={`${CONFIG.BASE}/institutions/${row.id}`}>Edit</Link>
                    <button
                      type="button"
                      className="adm-pill adm-pill-danger"
                      disabled={busyId === row.id}
                      onClick={() => onRemove(row)}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager p={pg} />
    </div>
  );
}