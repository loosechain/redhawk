import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { ScopeRule, Tool } from '@redhawk/shared';
import { useApp } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Card, useAsync } from '../ui.js';

interface ObjDraft { title: string; success_criteria: string; }
const STEPS = ['Target & scope', 'Objectives', 'Adversary & tools', 'Review'];

export function NewEngagement() {
  const nav = useNavigate();
  const { refreshEngagements, setCurrentId } = useApp();
  const { data: tools } = useAsync(() => api.tools(), []);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const [name, setName] = useState('');
  const [client, setClient] = useState('Acme Bank');
  const [scope, setScope] = useState<ScopeRule[]>([{ kind: 'domain', value: 'acme-bank.test', effect: 'include' }]);
  const [techAllow, setTechAllow] = useState('T1*');
  const [techDeny, setTechDeny] = useState('T1485, T1486');
  const [destructive, setDestructive] = useState(true);
  const [window, setWindow] = useState({ start: '', end: '', tz: 'Asia/Kolkata' });
  const [objs, setObjs] = useState<ObjDraft[]>([{ title: '', success_criteria: '' }]);
  const [adv, setAdv] = useState({ name: '', hypothesis: '' });
  const [enabled, setEnabled] = useState<string[]>([]);
  const [applied, setApplied] = useState('');
  const [params] = useSearchParams();

  // Apply a template from the Library (?template=id): pre-fills scope or objectives.
  useEffect(() => {
    const id = params.get('template');
    if (!id) return;
    api.templates().then((tpls) => {
      const t = tpls.find((x) => x.id === id);
      if (!t) return;
      if (t.kind === 'scope') {
        const pl = t.payload as { scope?: ScopeRule[]; technique_allow?: string[]; technique_deny?: string[]; windows?: { start: string; end: string; tz: string }[] };
        if (pl.scope) setScope(pl.scope);
        if (pl.technique_allow) setTechAllow(pl.technique_allow.join(', '));
        if (pl.technique_deny) setTechDeny(pl.technique_deny.join(', '));
        if (pl.windows?.[0]) setWindow(pl.windows[0]);
      } else if (t.kind === 'objectives') {
        const pl = t.payload as { objectives?: ObjDraft[] };
        if (pl.objectives) setObjs(pl.objectives);
      }
      setApplied(t.name);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const integrated = (tools ?? []).filter((t: Tool) => t.integrated);
  const addRule = () => setScope([...scope, { kind: 'cidr', value: '', effect: 'include' }]);
  const setRule = (i: number, patch: Partial<ScopeRule>) => setScope(scope.map((r, j) => j === i ? { ...r, ...patch } : r));
  const toggleTool = (id: string) => setEnabled((e) => e.includes(id) ? e.filter((x) => x !== id) : [...e, id]);

  const valid = name.trim() && scope.some((r) => r.effect === 'include' && r.value.trim());

  const create = async () => {
    setBusy(true); setErr('');
    try {
      const eng = await api.createEngagement({
        name, client,
        summary: adv.name ? `Threat-led red-team emulating ${adv.name}.` : undefined,
        adversary: adv.name ? { name: adv.name, hypothesis: adv.hypothesis } : undefined,
      });
      for (const o of objs.filter((o) => o.title.trim())) await api.setObjective(eng.id, { title: o.title, success_criteria: o.success_criteria });
      await api.defineRoE({
        engagement_id: eng.id,
        scope: scope.filter((r) => r.value.trim()),
        technique_allow: techAllow.split(',').map((s) => s.trim()).filter(Boolean),
        technique_deny: techDeny.split(',').map((s) => s.trim()).filter(Boolean),
        windows: window.start && window.end ? [window] : [],
        destructive_requires_approval: destructive,
        enabled_tools: enabled,
      });
      await refreshEngagements();
      setCurrentId(eng.id);
      nav('/roe');
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };

  return (
    <>
      <PageHeader title="New engagement" source="POST /engagement · POST /engagement/:id/objective · POST /roe/define"
        sub="Target & scope, objectives, an adversary-emulation profile, and tool enablement. Creates a draft RoE; the lead and an approver then sign it on the Scope & RoE screen." />

      <div className="card" style={{ display: 'flex', gap: 4, marginBottom: 16, padding: 6 }}>
        {STEPS.map((s, i) => (
          <div key={s} style={{ flex: 1, textAlign: 'center', padding: '8px 4px', borderRadius: 8, fontSize: 12.5, fontWeight: 600,
            background: i === step ? 'var(--accent-soft)' : 'transparent', color: i === step ? 'var(--accent)' : i < step ? 'var(--good)' : 'var(--fg-3)' }}>
            {i < step ? '✓ ' : `${i + 1}. `}{s}
          </div>
        ))}
      </div>

      {applied && <div className="card" style={{ marginBottom: 14, borderColor: 'var(--teal)' }}>Applied template: <b>{applied}</b>. Review and adjust before creating.</div>}
      {err && <div className="card" style={{ marginBottom: 14, borderColor: 'var(--crit)', color: 'var(--crit)' }}>{err}</div>}

      {step === 0 && (
        <Card title="Target & scope">
          <div className="grid c2">
            <div className="field"><label>Engagement name</label><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Q1 Red-Team — Cards" /></div>
            <div className="field"><label>Client</label><input value={client} onChange={(e) => setClient(e.target.value)} /></div>
          </div>
          <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fg-2)' }}>Scope rules (resolve-before-match)</label>
          {scope.map((r, i) => (
            <div key={i} className="rowflex" style={{ margin: '6px 0' }}>
              <select className="sel" value={r.effect} onChange={(e) => setRule(i, { effect: e.target.value as ScopeRule['effect'] })}><option value="include">include</option><option value="exclude">exclude</option></select>
              <select className="sel" value={r.kind} onChange={(e) => setRule(i, { kind: e.target.value as ScopeRule['kind'] })}><option>cidr</option><option>host</option><option>domain</option><option>url</option></select>
              <input style={{ flex: 1 }} className="sel" value={r.value} onChange={(e) => setRule(i, { value: e.target.value })} placeholder="10.0.5.0/24 or host.example.test" />
              <button className="linkbtn" style={{ color: 'var(--crit)' }} onClick={() => setScope(scope.filter((_, j) => j !== i))}>remove</button>
            </div>
          ))}
          <button className="btn ghost" onClick={addRule}>+ Add rule</button>
          <div className="grid c2" style={{ marginTop: 14 }}>
            <div className="field"><label>Technique allow (comma-sep globs)</label><input value={techAllow} onChange={(e) => setTechAllow(e.target.value)} /></div>
            <div className="field"><label>Technique deny</label><input value={techDeny} onChange={(e) => setTechDeny(e.target.value)} /></div>
          </div>
          <div className="rowflex"><label className="rowflex" style={{ gap: 6 }}><input type="checkbox" checked={destructive} onChange={(e) => setDestructive(e.target.checked)} /> Route destructive actions to approval</label></div>
          <div className="grid c3" style={{ marginTop: 12 }}>
            <div className="field"><label>Window start (optional)</label><input value={window.start} onChange={(e) => setWindow({ ...window, start: e.target.value })} placeholder="22:00" /></div>
            <div className="field"><label>Window end</label><input value={window.end} onChange={(e) => setWindow({ ...window, end: e.target.value })} placeholder="04:00" /></div>
            <div className="field"><label>Timezone</label><input value={window.tz} onChange={(e) => setWindow({ ...window, tz: e.target.value })} /></div>
          </div>
        </Card>
      )}

      {step === 1 && (
        <Card title="Objectives">
          {objs.map((o, i) => (
            <div key={i} className="card" style={{ marginBottom: 10, background: 'var(--bg)' }}>
              <div className="field"><label>Objective {i + 1}</label><input value={o.title} onChange={(e) => setObjs(objs.map((x, j) => j === i ? { ...x, title: e.target.value } : x))} placeholder="Reach the payment switch" /></div>
              <div className="field" style={{ marginBottom: 0 }}><label>Success criteria</label><input value={o.success_criteria} onChange={(e) => setObjs(objs.map((x, j) => j === i ? { ...x, success_criteria: e.target.value } : x))} placeholder="Read /etc/payment.conf on PAY-SW-01" /></div>
            </div>
          ))}
          <button className="btn ghost" onClick={() => setObjs([...objs, { title: '', success_criteria: '' }])}>+ Add objective</button>
        </Card>
      )}

      {step === 2 && (
        <Card title="Adversary profile & tool enablement">
          <div className="grid c2">
            <div className="field"><label>Adversary (named actor or hypothesis)</label><input value={adv.name} onChange={(e) => setAdv({ ...adv, name: e.target.value })} placeholder="FIN7" /></div>
            <div className="field"><label>Threat hypothesis</label><input value={adv.hypothesis} onChange={(e) => setAdv({ ...adv, hypothesis: e.target.value })} placeholder="Financially-motivated, targets the payment switch" /></div>
          </div>
          <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fg-2)' }}>Enable tools for this engagement (two-level: integrated → enabled in RoE)</label>
          <div className="grid c2" style={{ marginTop: 8 }}>
            {integrated.map((t) => (
              <label key={t.id} className="rowflex" style={{ gap: 8, padding: '6px 8px', border: '1px solid var(--line)', borderRadius: 8 }}>
                <input type="checkbox" checked={enabled.includes(t.id)} onChange={() => toggleTool(t.id)} />
                <span><b>{t.name}</b> <span className="muted">· {t.category}</span>{t.manifest.destructive && <span className="pill p-missed" style={{ marginLeft: 6, fontSize: 10 }}>destructive</span>}</span>
              </label>
            ))}
          </div>
        </Card>
      )}

      {step === 3 && (
        <Card title="Review">
          <dl className="kv">
            <dt>Name</dt><dd>{name || <span className="muted">— required</span>}</dd>
            <dt>Client</dt><dd>{client}</dd>
            <dt>Adversary</dt><dd>{adv.name || '—'}</dd>
            <dt>Scope</dt><dd>{scope.filter((r) => r.value).map((r) => `${r.effect} ${r.kind} ${r.value}`).join('; ')}</dd>
            <dt>Techniques</dt><dd className="mono">allow {techAllow || '—'} · deny {techDeny || '—'}</dd>
            <dt>Window</dt><dd>{window.start && window.end ? `${window.start}–${window.end} ${window.tz}` : 'always-on'}</dd>
            <dt>Objectives</dt><dd>{objs.filter((o) => o.title).map((o) => o.title).join(', ') || '—'}</dd>
            <dt>Tools</dt><dd>{enabled.length ? enabled.map((id) => integrated.find((t) => t.id === id)?.name).join(', ') : '—'}</dd>
            <dt>Destructive</dt><dd>{destructive ? 'route to approval' : 'inline'}</dd>
          </dl>
          <p className="muted" style={{ marginTop: 10 }}>On create, this writes the engagement, its objectives, and a draft RoE. The RoE must then be signed by a lead and an approver (dual control) before a run can start.</p>
        </Card>
      )}

      <div className="rowflex" style={{ justifyContent: 'space-between', marginTop: 16 }}>
        <button className="btn" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>Back</button>
        {step < STEPS.length - 1
          ? <button className="btn primary" onClick={() => setStep((s) => s + 1)} disabled={step === 0 && !valid}>Next</button>
          : <button className="btn primary" onClick={create} disabled={!valid || busy}>{busy ? 'Creating…' : 'Create engagement & draft RoE'}</button>}
      </div>
    </>
  );
}
