import { useState } from 'react';
import { useApp } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Card, Empty, Loading, useAsync } from '../ui.js';

export function EvidenceView() {
  const { current } = useApp();
  const [verify, setVerify] = useState<{ ok: boolean; broken_at?: number; reason?: string; manifest_hash: string } | null>(null);
  const { data, loading } = useAsync(() => current ? Promise.all([api.evidence(current.id), api.manifest(current.id)]) : Promise.resolve(null), [current?.id]);

  if (!current) return <Empty>Select an engagement.</Empty>;
  if (loading) return <Loading />;
  const [evidence, manifest] = data ?? [[], null];

  const runVerify = async () => { setVerify(await api.verifyEvidence(current.id)); };

  return (
    <>
      <PageHeader title="Evidence — chain of custody" source="GET /evidence · /evidence/verify · /evidence/manifest"
        sub="Every artifact is SHA-256 hashed at capture and sealed into a hash chain. Any edit, reorder or deletion breaks verification. The report cites one manifest hash." />
      <div className="grid c3" style={{ marginBottom: 14 }}>
        <div className="tile"><div className="k">Artifacts</div><div className="v">{evidence.length}</div></div>
        <div className="tile"><div className="k">Manifest hash</div><div className="v mono" style={{ fontSize: 13 }}>{manifest?.manifest_hash.slice(0, 18)}…</div></div>
        <Card title="Verify">
          <button className="btn primary" onClick={runVerify}>Verify chain now</button>
          {verify && <div style={{ marginTop: 10 }} className={verify.ok ? '' : ''}>
            {verify.ok ? <span className="badge b-run">✓ chain intact ({evidence.length} links)</span>
              : <span className="badge b-halt">✗ broken at #{verify.broken_at} — {verify.reason}</span>}
          </div>}
        </Card>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <table className="tbl">
          <thead><tr><th>#</th><th>Artifact</th><th>Kind</th><th>SHA-256</th><th>Chain hash</th><th>Captured</th></tr></thead>
          <tbody>
            {evidence.map((e) => (
              <tr key={e.id}>
                <td className="mono">{e.seq}</td>
                <td>{e.label}<div className="muted mono" style={{ fontSize: 10 }}>{e.storage_ref}</div></td>
                <td>{e.kind}</td>
                <td className="mono" style={{ fontSize: 10 }}>{e.sha256.slice(0, 16)}…</td>
                <td className="mono" style={{ fontSize: 10 }}>{e.chain_hash.slice(0, 16)}…</td>
                <td className="muted">{new Date(e.captured_at).toLocaleTimeString()}</td>
              </tr>
            ))}
            {!evidence.length && <tr><td colSpan={6}><div className="empty">No evidence captured yet.</div></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
