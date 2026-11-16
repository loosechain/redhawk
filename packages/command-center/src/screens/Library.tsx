import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Template } from '@redhawk/shared';
import { useApp, useAuth } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Card, Empty, Loading, useAsync } from '../ui.js';

const KIND_LABEL: Record<Template['kind'], string> = { scope: 'Scope templates', objectives: 'Objective sets', report: 'Report templates' };

export function Library() {
  const nav = useNavigate();
  const { principal } = useAuth();
  const { current } = useApp();
  const { data, loading, reload } = useAsync(() => api.templates(), []);
  const canUse = principal?.permissions.includes('set_obj');
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({ kind: 'scope' as Template['kind'], name: '', description: '', sections: '' });
  const [capture, setCapture] = useState('');

  const create = async () => {
    if (!draft.name) return;
    let payload: Record<string, unknown> = {};
    if (draft.kind === 'scope' && current) {
      const { policy } = await api.roePolicy(current.id);
      payload = { scope: policy.scope, technique_allow: policy.technique_allow, technique_deny: policy.technique_deny, windows: policy.windows };
    } else if (draft.kind === 'objectives' && current) {
      const objs = await api.objectives(current.id);
      payload = { objectives: objs.map((o) => ({ title: o.title, success_criteria: o.success_criteria })) };
    } else if (draft.kind === 'report') {
      payload = { sections: draft.sections.split('\n').map((s) => s.trim()).filter(Boolean) };
    }
    await api.saveTemplate({ kind: draft.kind, name: draft.name, description: draft.description, payload });
    setDraft({ kind: 'scope', name: '', description: '', sections: '' }); setCreating(false); setCapture(''); reload();
  };
  const previewCapture = async () => {
    if (!current) { setCapture('Select an engagement first.'); return; }
    if (draft.kind === 'scope') { const { policy } = await api.roePolicy(current.id); setCapture(`Will capture ${policy.scope.length} scope rules + techniques + windows from “${current.name}”.`); }
    else if (draft.kind === 'objectives') { const objs = await api.objectives(current.id); setCapture(`Will capture ${objs.length} objectives from “${current.name}”.`); }
  };

  if (loading) return <Loading />;
  const templates = data ?? [];
  const byKind = (k: Template['kind']) => templates.filter((t) => t.kind === k);

  const summarize = (t: Template): string => {
    if (t.kind === 'scope') { const s = t.payload.scope as unknown[] | undefined; return `${s?.length ?? 0} scope rules · ${(t.payload.technique_allow as string[] | undefined)?.join(', ') ?? ''}`; }
    if (t.kind === 'objectives') { const o = t.payload.objectives as unknown[] | undefined; return `${o?.length ?? 0} objectives`; }
    return `${(t.payload.sections as string[] | undefined)?.length ?? 0} sections`;
  };

  return (
    <>
      <PageHeader title="Template Library" source="GET /templates · POST /templates"
        sub="Reusable scope templates (e.g. an RBI-TLP external scope), objective sets, and report templates — to speed the next engagement and enforce consistency. Instantiating a template pre-fills the new-engagement wizard."
        actions={canUse ? <button className="btn primary" onClick={() => setCreating((c) => !c)}>{creating ? 'Cancel' : '+ New template'}</button> : undefined} />

      {creating && (
        <Card title="Create a template">
          <div className="grid c3">
            <div className="field"><label>Kind</label><select className="sel" style={{ width: '100%' }} value={draft.kind} onChange={(e) => { setDraft({ ...draft, kind: e.target.value as Template['kind'] }); setCapture(''); }}><option value="scope">scope</option><option value="objectives">objectives</option><option value="report">report</option></select></div>
            <div className="field"><label>Name</label><input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Template name" /></div>
            <div className="field"><label>Description</label><input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></div>
          </div>
          {(draft.kind === 'scope' || draft.kind === 'objectives') && (
            <div className="rowflex" style={{ marginBottom: 10 }}>
              <button className="btn ghost" onClick={previewCapture}>Capture from current engagement</button>
              {capture && <span className="muted">{capture}</span>}
            </div>
          )}
          {draft.kind === 'report' && <div className="field"><label>Sections (one per line)</label><textarea style={{ width: '100%', minHeight: 90, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, padding: 10, color: 'var(--fg)', fontFamily: 'inherit', fontSize: 13 }} value={draft.sections} onChange={(e) => setDraft({ ...draft, sections: e.target.value })} placeholder={'Executive summary\nOffence findings\nDetection & purple-team\nRemediation roadmap'} /></div>}
          <button className="btn primary" onClick={create}>Save template</button>
        </Card>
      )}

      {!templates.length && <Empty>No templates.</Empty>}
      {(['scope', 'objectives', 'report'] as const).map((kind) => byKind(kind).length > 0 && (
        <Card key={kind} title={KIND_LABEL[kind]}>
          {byKind(kind).map((t) => (
            <div key={t.id} className="sigslot" style={{ borderStyle: 'solid', marginBottom: 10, alignItems: 'flex-start' }}>
              <div style={{ flex: 1 }}>
                <div className="rowflex" style={{ justifyContent: 'space-between' }}>
                  <b>{t.name} <span className="tag" style={{ marginLeft: 6 }}>{t.kind}</span></b>
                  <span className="muted mono" style={{ fontSize: 11 }}>{summarize(t)}</span>
                </div>
                <div className="muted" style={{ marginTop: 4 }}>{t.description}</div>
              </div>
              {canUse && (kind === 'scope' || kind === 'objectives') &&
                <button className="btn" onClick={() => nav(`/new?template=${t.id}`)}>Use in new engagement</button>}
              {kind === 'report' && <span className="muted" style={{ fontSize: 11 }}>feeds the report builder</span>}
            </div>
          ))}
        </Card>
      ))}
    </>
  );
}
