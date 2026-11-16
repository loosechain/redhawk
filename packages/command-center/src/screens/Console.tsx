import { useState } from 'react';
import type { Action, ModelCall } from '@redhawk/shared';
import { useApp, useAuth } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Empty, Loading, useAsync } from '../ui.js';

// The full Engine console (CyberStrike native + RTL overlay), separate from the reduced
// Live Run stream (UI-4). Operator/Lead only. A dense, technical log with the RTL
// gate/evidence overlay and interleaved model-plane calls.
export function Console() {
  const { current } = useApp();
  const { principal } = useAuth();
  const [showModel, setShowModel] = useState(true);
  const { data, loading } = useAsync(() => current
    ? Promise.all([api.runActions(current.id), api.modelCalls(current.id)])
    : Promise.resolve(null), [current?.id]);

  if (!current) return <Empty>Select an engagement.</Empty>;
  if (!principal?.permissions.includes('run')) return <Empty>The Engine console is Operator/Lead only.</Empty>;
  if (loading || !data) return <Loading />;
  const [actions, modelCalls] = data;

  const verdictColor = (v: string) => v === 'denied' || v === 'rejected' ? 'var(--crit)' : v === 'awaiting_approval' ? 'var(--warn)' : 'var(--good)';
  const callForSeq = (seq: number): ModelCall | undefined => modelCalls[seq - 1];

  return (
    <>
      <PageHeader title="Engine console" source="GET /run/actions + GET /model/calls (CyberStrike native + RTL overlay)"
        actions={<label className="rowflex" style={{ gap: 6 }}><input type="checkbox" checked={showModel} onChange={(e) => setShowModel(e.target.checked)} /> model plane</label>}
        sub="The full technical console, separate from the reduced Live Run stream. Every normalized action with its RTL gate verdict, resolved IPs, evidence, and (optionally) the model-plane call that reasoned the step." />

      <div className="card" style={{ background: 'var(--bg)', padding: 14, fontFamily: 'var(--mono)', fontSize: 12, lineHeight: 1.7 }}>
        {actions.length === 0 && <div className="muted">No actions. Start a run from Live Run.</div>}
        {actions.map((a: Action) => {
          const mc = showModel ? callForSeq(a.seq) : undefined;
          return (
            <div key={a.id} style={{ borderBottom: '1px solid var(--line)', padding: '6px 0' }}>
              {mc && (
                <div style={{ color: 'var(--teal)', opacity: 0.9 }}>
                  ├─ [M7 model] plane={mc.plane} provider={mc.provider} sens={mc.sensitivity} redacted={String(mc.redacted)} secrets={mc.secrets_removed} → {mc.outcome}
                </div>
              )}
              <div>
                <span style={{ color: 'var(--fg-3)' }}>#{String(a.seq).padStart(2, '0')} {new Date(a.ts).toLocaleTimeString()}</span>{' '}
                <span style={{ color: 'var(--accent)' }}>[{a.agent}]</span>{' '}
                <b>{a.tool}</b> <span style={{ color: 'var(--fg-2)' }}>{a.target}</span>{' '}
                <span style={{ color: 'var(--teal)' }}>({a.technique}/{a.tactic})</span>{' '}
                <span style={{ color: verdictColor(a.verdict), fontWeight: 700 }}>{a.verdict.toUpperCase()}</span>
                {a.destructive && <span style={{ color: 'var(--crit)' }}> ⚠destructive</span>}
              </div>
              <div style={{ color: 'var(--fg-2)' }}>│ cmd: {a.command}</div>
              {a.resolved_ips && a.resolved_ips.length > 0 && <div style={{ color: 'var(--fg-3)' }}>│ [M1 gate] resolved {a.resolved_ips.join(', ')} · noise {a.noise}</div>}
              {a.deny_reason && <div style={{ color: 'var(--crit)' }}>│ [M1 gate] DENY: {a.deny_reason}</div>}
              {a.output_summary && <div style={{ color: 'var(--good)' }}>│ out: {a.output_summary}</div>}
              {a.evidence_ids.length > 0 && <div style={{ color: 'var(--fg-3)' }}>│ [M5 evidence] {a.evidence_ids.length} artifact(s) hash-chained</div>}
            </div>
          );
        })}
      </div>
    </>
  );
}
