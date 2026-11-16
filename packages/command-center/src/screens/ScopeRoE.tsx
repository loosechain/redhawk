import { useState } from 'react';
import { useApp, useAuth } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Card, Empty, Loading, StepUpModal, useAsync } from '../ui.js';

export function ScopeRoE() {
  const { current } = useApp();
  const { principal } = useAuth();
  const [stepup, setStepUp] = useState(false);
  const [msg, setMsg] = useState('');
  const { data, loading, error, reload } = useAsync(() => current ? api.roePolicy(current.id) : Promise.resolve(null), [current?.id]);

  if (!current) return <Empty>Select an engagement.</Empty>;
  if (loading) return <Loading />;
  if (error || !data) return <Empty>No RoE policy yet for this engagement.</Empty>;

  const { policy, signatures } = data;
  const canSign = principal?.permissions.includes('sign_roe');
  const alreadySigned = signatures.some((s) => s.signer_id === principal?.user_id);
  const frozen = policy.status === 'frozen';

  const onSigned = async (nonce: string) => {
    setStepUp(false);
    try { const r = await api.signRoE(policy.id, nonce); setMsg(`Signed (${r.signatures}/2).`); reload(); }
    catch (e) { setMsg((e as Error).message); }
  };
  const activate = async () => {
    try { await api.activateRoE(policy.id); setMsg('RoE frozen — engagement armed.'); reload(); }
    catch (e) { setMsg((e as Error).message); }
  };

  return (
    <>
      <PageHeader title="Scope & Rules of Engagement" source="POST /roe/activate · GET /roe/policy"
        sub="The spine. A dual-control signature (lead + approver) freezes the RoE. The engine trusts only a frozen, bounded policy." />
      {msg && <div className="card" style={{ marginBottom: 14, borderColor: 'var(--accent)' }}>{msg}</div>}

      <div className="grid c2">
        <Card title={`Policy v${policy.version} · ${policy.status}`}>
          <dl className="kv">
            <dt>Destructive</dt><dd>{policy.destructive_requires_approval ? 'route to approval' : 'allowed inline'}</dd>
            <dt>Technique allow</dt><dd className="mono">{policy.technique_allow.join(', ') || '—'}</dd>
            <dt>Technique deny</dt><dd className="mono">{policy.technique_deny.join(', ') || '—'}</dd>
            <dt>Windows</dt><dd>{policy.windows.length ? policy.windows.map((w) => `${w.start}–${w.end} ${w.tz}`).join(', ') : 'always-on'}</dd>
          </dl>
          {policy.diff && <p className="muted" style={{ marginTop: 10 }}>{policy.diff}</p>}
        </Card>

        <Card title="Scope (resolve-before-match)">
          <table className="tbl">
            <thead><tr><th>Effect</th><th>Kind</th><th>Value</th></tr></thead>
            <tbody>
              {policy.scope.map((r, i) => (
                <tr key={i}>
                  <td><span className={`pill ${r.effect === 'exclude' ? 'p-missed' : 'p-prevented'}`}>{r.effect}</span></td>
                  <td>{r.kind}</td><td className="mono">{r.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted" style={{ marginTop: 8 }}>A hostname resolving into an excluded range is denied before it runs.</p>
        </Card>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <h3 style={{ marginBottom: 10 }}>Dual-control signatures</h3>
        <div className="grid c2">
          {[0, 1].map((i) => {
            const s = signatures[i];
            return (
              <div key={i} className={`sigslot${s ? ' signed' : ''}`}>
                <div style={{ fontSize: 20 }}>{s ? '✓' : '○'}</div>
                <div>{s ? <><b>{s.signer_name}</b><div className="muted mono">nonce {s.nonce.slice(0, 10)}… · {new Date(s.mfa_verified_at).toLocaleString()}</div></> : <span className="muted">Awaiting signature {i + 1} of 2</span>}</div>
              </div>
            );
          })}
        </div>
        <div className="rowflex" style={{ marginTop: 14 }}>
          {!frozen && canSign && !alreadySigned && <button className="btn primary" onClick={() => setStepUp(true)}>Sign with step-up MFA</button>}
          {!frozen && canSign && alreadySigned && <span className="muted">You have signed. A different principal must provide the second signature.</span>}
          {!frozen && signatures.length >= 2 && canSign && <button className="btn" onClick={activate}>Activate (freeze RoE)</button>}
          {frozen && <span className="badge b-armed">RoE frozen — engine armed</span>}
          {!canSign && !frozen && <span className="muted">Your role cannot sign. Scope signing is Lead + Approver.</span>}
        </div>
      </div>

      {stepup && <StepUpModal reason="Sign the Rules of Engagement" onCancel={() => setStepUp(false)} onVerified={onSigned} />}
    </>
  );
}
