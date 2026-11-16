import { Link } from 'react-router-dom';
import type { Finding } from '@redhawk/shared';
import { useApp, useBranding } from '../state.js';
import { api } from '../api/client.js';
import { Empty, Loading, Sev, Outcome, useAsync } from '../ui.js';

// White-label client portal: a read-only external view for the bank's clients or
// stakeholders — findings, report visuals, remediation and retest status only.
// No run controls, no scope editing (phased backlog item).
export function Portal() {
  const { current, engagements, setCurrentId } = useApp();
  const { settings } = useBranding();
  const { data, loading } = useAsync(() => current
    ? Promise.all([api.findings(current.id), api.scorecard(current.id), api.narrative(current.id).catch(() => null)])
    : Promise.resolve(null), [current?.id]);

  const brand = settings?.brand_name ?? 'Redhawk';
  const accent = settings?.accent_hex ?? 'var(--accent)';

  if (!current) return <Empty>No engagement selected.</Empty>;
  if (loading || !data) return <Loading />;
  const [findings, score, narrative] = data;
  const total = score.prevented + score.detected + score.missed || 1;
  const sev = (s: string) => findings.filter((f: Finding) => f.severity === s).length;
  const remediated = findings.filter((f) => f.retest?.state === 'retest-pass').length;

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <header style={{ background: accent, color: '#fff', padding: '18px 28px', display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 38, height: 38, borderRadius: 9, background: 'rgba(255,255,255,.2)', display: 'grid', placeItems: 'center', fontFamily: 'var(--disp)', fontWeight: 700, fontSize: 18 }}>{brand.slice(0, 1)}</div>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: 'var(--disp)', fontWeight: 600, fontSize: 18 }}>{brand}</div>
          <div style={{ fontSize: 12, opacity: 0.85 }}>Client portal · read-only stakeholder view</div>
        </div>
        <select className="sel" style={{ background: 'rgba(255,255,255,.15)', color: '#fff', border: 'none' }} value={current.id} onChange={(e) => setCurrentId(e.target.value)}>
          {engagements.map((e) => <option key={e.id} value={e.id} style={{ color: 'var(--fg)' }}>{e.name}</option>)}
        </select>
        <Link to="/" style={{ color: '#fff', textDecoration: 'underline', fontSize: 13 }}>Command Center →</Link>
      </header>

      <div style={{ maxWidth: 980, margin: '0 auto', padding: '24px 20px 60px' }}>
        <h1 style={{ fontSize: 22 }}>{current.name}</h1>
        <p className="sub">{current.summary ?? current.client}. This portal shows findings, assessment outcomes and remediation status only — no operational controls.</p>

        {narrative?.body && <div className="card" style={{ marginBottom: 16 }}><h3 style={{ marginBottom: 6 }}>Summary</h3><p className="muted" style={{ fontSize: 13.5 }}>{narrative.body}</p></div>}

        <div className="grid c4" style={{ marginBottom: 16 }}>
          <div className="tile"><div className="k">Findings</div><div className="v">{findings.length}</div></div>
          <div className="tile"><div className="k">Critical / High</div><div className="v" style={{ fontSize: 20 }}>{sev('critical')} / {sev('high')}</div></div>
          <div className="tile"><div className="k">Detection coverage</div><div className="v">{Math.round(((score.prevented + score.detected) / total) * 100)}<small>%</small></div></div>
          <div className="tile"><div className="k">Remediated</div><div className="v" style={{ color: 'var(--good)' }}>{remediated}<small>/{findings.length}</small></div></div>
        </div>

        <div className="card" style={{ marginBottom: 16 }}>
          <h3 style={{ marginBottom: 8 }}>Assessment outcomes</h3>
          <div style={{ display: 'flex', height: 26, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--line)' }}>
            <div style={{ width: `${(score.prevented / total) * 100}%`, background: 'var(--good)' }} />
            <div style={{ width: `${(score.detected / total) * 100}%`, background: 'var(--info)' }} />
            <div style={{ width: `${(score.missed / total) * 100}%`, background: 'var(--crit)' }} />
          </div>
          <div className="rowflex" style={{ marginTop: 8 }}><span className="pill p-prevented">prevented {score.prevented}</span><span className="pill p-detected">detected {score.detected}</span><span className="pill p-missed">missed {score.missed}</span></div>
        </div>

        <div className="card" style={{ padding: 0 }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--line)' }}><h3>Findings & remediation status</h3></div>
          <table className="tbl">
            <thead><tr><th>Severity</th><th>Finding</th><th>Asset</th><th>Detection</th><th>Remediation</th></tr></thead>
            <tbody>
              {findings.map((f) => (
                <tr key={f.id}>
                  <td><Sev s={f.severity} /></td>
                  <td><b>{f.title}</b><div className="muted" style={{ fontSize: 11 }}>{f.recommendation}</div></td>
                  <td className="mono">{f.asset}</td>
                  <td><Outcome o={f.detection_outcome} /></td>
                  <td><span className={`pill ${f.retest?.state === 'retest-pass' ? 'p-prevented' : f.retest?.state === 'retest-fail' ? 'p-missed' : 'p-pending'}`}>{f.retest?.state ?? 'open'}</span></td>
                </tr>
              ))}
              {!findings.length && <tr><td colSpan={5}><div className="empty">No findings published yet.</div></td></tr>}
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ fontSize: 11, marginTop: 16, textAlign: 'center' }}>Powered by Redhawk · evidence is tamper-evident and verifiable against a sealed manifest.</p>
      </div>
    </div>
  );
}
