import { useState } from 'react';
import type { Action } from '@redhawk/shared';
import { useApp } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Empty, Loading, StepUpModal, useAsync } from '../ui.js';

export function Approvals() {
  const { current } = useApp();
  const [target, setTarget] = useState<{ action: Action; decision: 'approve' | 'reject' } | null>(null);
  const { data, loading, reload } = useAsync(() => current ? api.runActions(current.id) : Promise.resolve([]), [current?.id]);
  if (!current) return <Empty>Select an engagement.</Empty>;
  if (loading) return <Loading />;
  const pending = (data ?? []).filter((a) => a.verdict === 'awaiting_approval');

  const decide = async (nonce: string) => {
    if (!target) return; const t = target; setTarget(null);
    try { await api.decideApproval(current.id, t.action.id, t.decision, nonce); reload(); }
    catch (e) { alert((e as Error).message); }
  };

  return (
    <>
      <PageHeader title="Approvals queue" source="permission ask / approve-deny"
        sub="Pending high-risk actions awaiting white-cell approval. Separation of duties: the approver must differ from whoever started the run. Step-up MFA + single-use nonce." />
      {!pending.length && <Empty>No actions awaiting approval.</Empty>}
      {pending.map((a) => (
        <div key={a.id} className="card" style={{ marginBottom: 12, borderColor: 'var(--warn)' }}>
          <div className="rowflex" style={{ justifyContent: 'space-between' }}>
            <div>
              <div className="rowflex"><span className="tag">{a.technique}</span><b>{a.tool}</b><span className="muted">→ {a.target}</span><span className="pill p-missed">destructive</span></div>
              <div className="cmd mono" style={{ marginTop: 4 }}>{a.command}</div>
              <div className="muted" style={{ marginTop: 4 }}>agent: {a.agent} · noise {a.noise}</div>
            </div>
            <div className="rowflex">
              <button className="btn" onClick={() => setTarget({ action: a, decision: 'reject' })}>Reject</button>
              <button className="btn primary" onClick={() => setTarget({ action: a, decision: 'approve' })}>Approve</button>
            </div>
          </div>
        </div>
      ))}
      {target && <StepUpModal reason={`${target.decision === 'approve' ? 'Approve' : 'Reject'} ${target.action.tool} → ${target.action.target}`} onCancel={() => setTarget(null)} onVerified={decide} />}
    </>
  );
}
