import { api } from '../../api/client.js';
import { PageHeader, Card, Loading, Empty, useAsync } from '../../ui.js';

export function ToolCatalog() {
  const { data, loading, reload } = useAsync(() => api.tools(), []);
  if (loading) return <Loading />;
  const tools = data ?? [];

  return (
    <>
      <PageHeader title="Tool catalog" source="POST /tools/list|register|disable|test"
        sub="Two-level governance: a tool is INTEGRATED at admin level in the registry (credential by reference, never inline) and ENABLED for an engagement only by being listed in its signed RoE. An un-manifested tool is treated as destructive and untargeted." />
      <div className="card" style={{ padding: 0 }}>
        <table className="tbl">
          <thead><tr><th>Tool</th><th>Category</th><th>Source</th><th>Technique</th><th>Destructive</th><th>Integrated</th><th>Credential</th></tr></thead>
          <tbody>
            {tools.map((t) => (
              <tr key={t.id}>
                <td><b>{t.name}</b></td>
                <td>{t.category}</td>
                <td>{t.source}</td>
                <td><span className="tag">{t.manifest.technique}</span></td>
                <td>{t.manifest.destructive ? <span className="pill p-missed">yes</span> : <span className="muted">no</span>}</td>
                <td>{t.integrated ? <span className="pill p-prevented">integrated</span> : <span className="muted">disabled</span>}</td>
                <td className="mono" style={{ fontSize: 11 }}>{t.credential_ref ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!tools.length && <Empty>No tools.</Empty>}
      <Card title="Adapter contract"><p className="muted">Each tool follows an adapter manifest: declared technique, target argument, and a destructive flag. Kali tooling and Cobalt Strike are examples. Offensive tools run as isolated tool-runners on the execution plane (Kubernetes), reached via Bolt/MCP.</p></Card>
    </>
  );
}
