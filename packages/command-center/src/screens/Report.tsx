import { useState } from 'react';
import type { Finding, Scorecard, TestCase } from '@redhawk/shared';
import { useApp, useAuth } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Card, Empty, Loading, Sev, Outcome, useAsync } from '../ui.js';

export function Report() {
  const { current } = useApp();
  const { principal } = useAuth();
  const [comment, setComment] = useState('');
  const [section, setSection] = useState('findings');
  const { data, loading } = useAsync(() => current
    ? Promise.all([api.reportOffence(current.id), api.scorecard(current.id), api.testcases(current.id)])
    : Promise.resolve(null), [current?.id]);
  const comments = useAsync(() => current ? api.reportComments(current.id) : Promise.resolve([]), [current?.id]);
  const snaps = useAsync(() => current ? api.snapshots(current.id) : Promise.resolve([]), [current?.id]);
  const narrative = useAsync(() => current ? api.narrative(current.id) : Promise.resolve(null), [current?.id]);
  const [narrText, setNarrText] = useState<string | null>(null);
  const [narrSaved, setNarrSaved] = useState(false);
  const [cmpA, setCmpA] = useState<number | null>(null);
  const [cmpB, setCmpB] = useState<number | null>(null);
  if (!current) return <Empty>Select an engagement.</Empty>;
  if (loading) return <Loading />;
  const [report, score, testcases] = data!;
  const canGen = principal?.permissions.includes('run') || principal?.role === 'lead' || principal?.role === 'operator';
  const canComment = principal?.role === 'lead';

  const lock = async () => { await api.lockSnapshot(current.id, `${new Date().toLocaleDateString()} review`); snaps.reload(); };
  const narrVal = narrText ?? narrative.data?.body ?? '';
  const saveNarrative = async () => { await api.saveNarrative(current.id, narrVal); setNarrSaved(true); setTimeout(() => setNarrSaved(false), 2000); };
  const snapList = snaps.data ?? [];
  const sA = snapList.find((s) => s.version === cmpA);
  const sB = snapList.find((s) => s.version === cmpB);
  const delta = (a?: number, b?: number) => (a == null || b == null) ? '—' : (b - a > 0 ? `+${b - a}` : `${b - a}`);

  const addComment = async () => { if (!comment.trim()) return; await api.addComment(current.id, section, comment); setComment(''); comments.reload(); };
  const toggleResolve = async (id: string) => { await api.resolveComment(id); comments.reload(); };

  const exportReport = () => {
    const html = buildReportHtml(current.name, current.client, report!, score!, testcases!, narrVal);
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `redhawk-report-${current.id}.html`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHeader title="Red-team report" source="GET /report/offence (engine) + CC detection & roadmap"
        sub="The CC assembles the final deliverable: engine offence (risk-rated findings with evidence) plus the CC detection section (scorecard, MTTD, response time), remediation roadmap and compliance mapping. Metrics and the RoE attestation are derived and locked; narrative is editable."
        actions={canGen ? <button className="btn primary" onClick={exportReport}>Export deliverable</button> : <span className="muted">Viewer: read-only</span>} />
      <div className="grid" style={{ gridTemplateColumns: 'repeat(5,1fr)', marginBottom: 14 }}>
        <div className="tile"><div className="k">Findings</div><div className="v">{report?.totals.findings}</div></div>
        <div className="tile"><div className="k">Critical</div><div className="v" style={{ color: 'var(--crit)' }}>{report?.totals.critical}</div></div>
        <div className="tile"><div className="k">Detected / Missed</div><div className="v" style={{ fontSize: 18 }}>{score?.detected}/{score?.missed}</div></div>
        <div className="tile"><div className="k">MTTD</div><div className="v">{score?.mttd_seconds ?? '—'}<small>s</small></div></div>
        <div className="tile"><div className="k">Manifest</div><div className="v mono" style={{ fontSize: 12 }}>{report?.manifest_hash.slice(0, 12)}…</div></div>
      </div>
      <Card title="Engagement narrative (editable)" right={narrSaved ? <span className="badge b-run">saved</span> : narrative.data?.updated_by ? <span className="muted" style={{ fontSize: 11 }}>last edited by {narrative.data.updated_by}</span> : undefined}>
        {canGen
          ? <textarea style={{ width: '100%', minHeight: 110, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, padding: 11, color: 'var(--fg)', fontFamily: 'inherit', fontSize: 13 }}
              value={narrVal} onChange={(e) => setNarrText(e.target.value)} placeholder="Write the engagement narrative — context, approach, and headline outcomes. Metrics and the RoE attestation are derived and locked; only the narrative is editable." />
          : <p className="muted">{narrVal || 'No narrative yet.'}</p>}
        {canGen && <div className="rowflex" style={{ marginTop: 10 }}><button className="btn primary" onClick={saveNarrative}>Save narrative</button></div>}
      </Card>

      <Card title="Offence — findings (deterministic, UTC-stamped)">
        <table className="tbl">
          <thead><tr><th>Severity</th><th>Finding</th><th>Asset</th><th>Detection</th><th>Compliance</th></tr></thead>
          <tbody>
            {report?.findings.map((f) => (
              <tr key={f.id}>
                <td><Sev s={f.severity} /></td><td>{f.title}</td><td className="mono">{f.asset}</td>
                <td><Outcome o={f.detection_outcome} /></td>
                <td>{f.compliance_tags.map((t) => <span key={t} className="chip" style={{ marginRight: 4 }}>{t}</span>)}</td>
              </tr>
            ))}
            {!report?.findings.length && <tr><td colSpan={5}><div className="empty">No findings yet.</div></td></tr>}
          </tbody>
        </table>
      </Card>
      <Card title="Versioned snapshots" right={canGen ? <button className="btn" onClick={lock}>Lock snapshot</button> : undefined}>
        <p className="muted" style={{ marginBottom: 10 }}>A snapshot freezes the derived metrics and the evidence manifest at a point in time, so successive reviews can be compared. Narrative stays editable; metrics and the RoE attestation are locked.</p>
        {!snapList.length && <span className="muted">No snapshots yet. Lock one to capture the current state.</span>}
        {snapList.length > 0 && (
          <table className="tbl">
            <thead><tr><th>Version</th><th>Captured</th><th>By</th><th>Findings (C/H)</th><th>Prev/Det/Miss</th><th>MTTD</th><th>Manifest</th></tr></thead>
            <tbody>
              {snapList.map((s) => (
                <tr key={s.id}>
                  <td><b>v{s.version}</b></td>
                  <td className="muted">{new Date(s.created_at).toLocaleString()}</td>
                  <td>{s.created_by}</td>
                  <td className="mono">{s.totals.findings} ({s.totals.critical}/{s.totals.high})</td>
                  <td className="mono">{s.detection.prevented}/{s.detection.detected}/{s.detection.missed}</td>
                  <td className="mono">{s.detection.mttd_seconds ?? '—'}s</td>
                  <td className="mono" style={{ fontSize: 10 }}>{s.manifest_hash.slice(0, 10)}…</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {snapList.length >= 2 && (
          <div style={{ marginTop: 14 }}>
            <div className="rowflex" style={{ gap: 8, marginBottom: 10 }}>
              <span className="muted">Compare</span>
              <select className="sel" value={cmpA ?? ''} onChange={(e) => setCmpA(Number(e.target.value) || null)}><option value="">base…</option>{snapList.map((s) => <option key={s.id} value={s.version}>v{s.version}</option>)}</select>
              <span className="muted">→</span>
              <select className="sel" value={cmpB ?? ''} onChange={(e) => setCmpB(Number(e.target.value) || null)}><option value="">target…</option>{snapList.map((s) => <option key={s.id} value={s.version}>v{s.version}</option>)}</select>
            </div>
            {sA && sB && (
              <table className="tbl">
                <thead><tr><th>Metric</th><th>v{sA.version}</th><th>v{sB.version}</th><th>Δ</th></tr></thead>
                <tbody>
                  <tr><td>Findings</td><td>{sA.totals.findings}</td><td>{sB.totals.findings}</td><td>{delta(sA.totals.findings, sB.totals.findings)}</td></tr>
                  <tr><td>Critical</td><td>{sA.totals.critical}</td><td>{sB.totals.critical}</td><td>{delta(sA.totals.critical, sB.totals.critical)}</td></tr>
                  <tr><td>Detected</td><td>{sA.detection.detected}</td><td>{sB.detection.detected}</td><td>{delta(sA.detection.detected, sB.detection.detected)}</td></tr>
                  <tr><td>Missed</td><td>{sA.detection.missed}</td><td>{sB.detection.missed}</td><td>{delta(sA.detection.missed, sB.detection.missed)}</td></tr>
                  <tr><td>MTTD (s)</td><td>{sA.detection.mttd_seconds ?? '—'}</td><td>{sB.detection.mttd_seconds ?? '—'}</td><td>{delta(sA.detection.mttd_seconds ?? undefined, sB.detection.mttd_seconds ?? undefined)}</td></tr>
                  <tr><td>Manifest changed</td><td colSpan={2} className="mono" style={{ fontSize: 11 }}>{sA.manifest_hash === sB.manifest_hash ? 'unchanged' : 'evidence changed'}</td><td>{sA.manifest_hash === sB.manifest_hash ? '=' : '≠'}</td></tr>
                </tbody>
              </table>
            )}
          </div>
        )}
      </Card>

      <Card title="QA workflow — comments">
        {canComment && (
          <div className="rowflex" style={{ marginBottom: 12, gap: 6 }}>
            <select className="sel" value={section} onChange={(e) => setSection(e.target.value)}>
              <option value="findings">Findings</option><option value="detection">Detection</option><option value="roadmap">Roadmap</option><option value="general">General</option>
            </select>
            <input className="sel" style={{ flex: 1 }} placeholder="Add a QA comment…" value={comment} onChange={(e) => setComment(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addComment()} />
            <button className="btn primary" onClick={addComment}>Comment</button>
          </div>
        )}
        {!canComment && <p className="muted" style={{ marginBottom: 10 }}>QA comments are authored by the Engagement Lead. You can read the thread.</p>}
        {(comments.data ?? []).length === 0 && <span className="muted">No QA comments yet.</span>}
        {(comments.data ?? []).map((c) => (
          <div key={c.id} className="sigslot" style={{ marginBottom: 8, borderStyle: 'solid', opacity: c.resolved ? 0.6 : 1 }}>
            <div style={{ flex: 1 }}>
              <div className="rowflex" style={{ justifyContent: 'space-between' }}>
                <b>{c.author_name} <span className="tag" style={{ marginLeft: 6 }}>{c.section}</span></b>
                <span className="muted" style={{ fontSize: 11 }}>{new Date(c.created_at).toLocaleString()}</span>
              </div>
              <div style={{ marginTop: 3, textDecoration: c.resolved ? 'line-through' : 'none' }}>{c.body}</div>
            </div>
            {canComment && <button className="linkbtn" onClick={() => toggleResolve(c.id)}>{c.resolved ? 'reopen' : 'resolve'}</button>}
          </div>
        ))}
      </Card>

      <Card title="Remediation roadmap (prioritised by severity)">
        <table className="tbl">
          <thead><tr><th>Priority</th><th>Finding</th><th>Recommendation</th><th>Owner</th></tr></thead>
          <tbody>
            {report?.findings.map((f, i) => (
              <tr key={f.id}><td>P{Math.min(4, i + 1)}</td><td>{f.title}</td><td className="muted">{f.recommendation}</td><td className="muted">unassigned</td></tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}

function esc(s: string): string { return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!)); }

function buildReportHtml(name: string, client: string, report: { generated_at: string; manifest_hash: string; findings: Finding[]; totals: { findings: number; critical: number; high: number } }, score: Scorecard, testcases: TestCase[], narrative: string): string {
  const row = (f: Finding) => `<tr><td class="s-${f.severity}">${f.severity}</td><td><b>${esc(f.title)}</b><br><small>${esc(f.category)} · ${esc(f.asset)}</small></td><td>${esc(f.business_impact)}</td><td>${esc(f.recommendation)}</td><td>${f.compliance_tags.map((t) => `<span class="tag">${esc(t)}</span>`).join(' ')}</td><td>${f.detection_outcome}</td></tr>`;
  const tc = (t: TestCase) => `<tr><td class="r-${t.result}">${t.result}</td><td>${esc(t.control)}</td><td>${esc(t.technique)}</td><td>${t.repro_steps.map(esc).join(' → ')}</td></tr>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Redhawk Report — ${esc(name)}</title>
<style>
body{font:14px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;max-width:900px;margin:40px auto;padding:0 20px;color:#191e26}
h1{font-size:26px;margin:0} h2{font-size:18px;border-bottom:2px solid #d8381f;padding-bottom:4px;margin-top:34px}
.meta{color:#525c69;margin:6px 0 20px} table{width:100%;border-collapse:collapse;margin:10px 0;font-size:12.5px}
th,td{border:1px solid #dadee3;padding:7px 9px;text-align:left;vertical-align:top} th{background:#f5f6f8}
.tag{background:#e0eef0;color:#1c6b73;padding:1px 6px;border-radius:4px;font-size:11px}
.s-critical{color:#ad231a;font-weight:700}.s-high{color:#8f6400;font-weight:700}.s-medium{color:#2a5aa6}.s-low{color:#525c69}
.r-pass{color:#1d784b;font-weight:700}.r-fail{color:#ad231a;font-weight:700}.r-blocked{color:#525c69}
.tiles{display:flex;gap:12px;flex-wrap:wrap}.tile{border:1px solid #dadee3;border-radius:8px;padding:10px 16px;flex:1}
.tile .k{font-size:11px;text-transform:uppercase;color:#8792a0}.tile .v{font-size:22px;font-weight:700}
.att{background:#f5f6f8;border:1px solid #dadee3;border-radius:8px;padding:12px;font-size:12px;margin-top:10px}
</style></head><body>
<h1>Red-Team Engagement Report</h1>
<div class="meta">${esc(name)} · ${esc(client)} · generated ${new Date(report.generated_at).toUTCString()}</div>
<div class="tiles">
<div class="tile"><div class="k">Findings</div><div class="v">${report.totals.findings}</div></div>
<div class="tile"><div class="k">Critical</div><div class="v">${report.totals.critical}</div></div>
<div class="tile"><div class="k">Prevented/Detected/Missed</div><div class="v">${score.prevented}/${score.detected}/${score.missed}</div></div>
<div class="tile"><div class="k">MTTD</div><div class="v">${score.mttd_seconds ?? '—'}s</div></div>
<div class="tile"><div class="k">Response</div><div class="v">${score.response_seconds ?? '—'}s</div></div>
</div>
${narrative.trim() ? `<h2>1. Engagement narrative</h2><p>${esc(narrative).replace(/\n/g, '<br>')}</p>` : ''}
<h2>${narrative.trim() ? '2' : '1'}. Offence — findings</h2>
<table><thead><tr><th>Severity</th><th>Finding</th><th>Business impact</th><th>Recommendation</th><th>Compliance</th><th>Detection</th></tr></thead><tbody>${report.findings.map(row).join('')}</tbody></table>
<h2>2. Detection — purple-team</h2>
<p>Prevented ${score.prevented} · Detected ${score.detected} · Missed ${score.missed}. Mean time to detect ${score.mttd_seconds ?? '—'}s; mean response time ${score.response_seconds ?? '—'}s.</p>
<table><thead><tr><th>Tactic</th><th>Detected / Ran</th></tr></thead><tbody>${score.coverage.map((c) => `<tr><td>${esc(c.tactic)}</td><td>${c.detected} / ${c.total}</td></tr>`).join('')}</tbody></table>
<h2>3. Test-case register</h2>
<table><thead><tr><th>Result</th><th>Control</th><th>Technique</th><th>Reproduction</th></tr></thead><tbody>${testcases.map(tc).join('')}</tbody></table>
<h2>4. Evidence attestation</h2>
<div class="att">All findings are backed by tamper-evident evidence sealed in a SHA-256 hash chain. This report cites manifest hash <b>${report.manifest_hash}</b>. Any edit, reorder or deletion of the underlying evidence breaks verification against this manifest.</div>
<p class="meta" style="margin-top:30px">Redhawk Command Center · deterministic report · facts render identically for the same engagement state.</p>
</body></html>`;
}
