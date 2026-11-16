import { ROLES, ROLE_KEYS, ROLE_PERMISSIONS } from '@redhawk/shared';
import { api } from '../../api/client.js';
import { PageHeader, Card, Empty, Loading, useAsync } from '../../ui.js';

export function Users() {
  const { data, loading, error, reload } = useAsync(() => api.adminUsers(), []);
  if (loading) return <Loading />;
  if (error) return <Empty>{error}</Empty>;

  const setRole = async (id: string, role: string) => { await api.setRole(id, role); reload(); };

  return (
    <>
      <PageHeader title="Users & RBAC" source="GET /admin/users"
        sub="Assign roles (one IdP group per role in production; local accounts here). RBAC is enforced at the Engine API and mirrored in the UI. The matrix below is the single source of truth." />
      <div className="card" style={{ padding: 0, marginBottom: 16 }}>
        <table className="tbl">
          <thead><tr><th>User</th><th>Email</th><th>Role</th><th>Permissions</th></tr></thead>
          <tbody>
            {(data ?? []).map((u) => (
              <tr key={u.user_id}>
                <td><b>{u.display_name}</b></td>
                <td className="mono" style={{ fontSize: 11 }}>{u.email}</td>
                <td>
                  <select className="sel" value={u.role} onChange={(e) => setRole(u.user_id, e.target.value)}>
                    {ROLE_KEYS.map((r) => <option key={r} value={r}>{ROLES[r].name}</option>)}
                  </select>
                </td>
                <td>{ROLE_PERMISSIONS[u.role].map((p) => <span key={p} className="chip" style={{ marginRight: 4, marginBottom: 4 }}>{p}</span>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Card title="Role → permission matrix (source of truth)">
        <table className="tbl">
          <thead><tr><th>Role</th><th>Permissions</th></tr></thead>
          <tbody>
            {ROLE_KEYS.map((r) => (
              <tr key={r}><td><b>{ROLES[r].name}</b><div className="muted">{ROLES[r].exists_to}</div></td>
                <td>{ROLE_PERMISSIONS[r].map((p) => <span key={p} className="chip" style={{ marginRight: 4, marginBottom: 4 }}>{p}</span>)}</td></tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
