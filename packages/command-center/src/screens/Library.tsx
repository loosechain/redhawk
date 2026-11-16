import { useNavigate } from 'react-router-dom';
import type { Template } from '@redhawk/shared';
import { useAuth } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Card, Empty, Loading, useAsync } from '../ui.js';

const KIND_LABEL: Record<Template['kind'], string> = { scope: 'Scope templates', objectives: 'Objective sets', report: 'Report templates' };

export function Library() {
  const nav = useNavigate();
  const { principal } = useAuth();
  const { data, loading } = useAsync(() => api.templates(), []);
  const canUse = principal?.permissions.includes('set_obj');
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
      <PageHeader title="Template Library" source="GET /templates"
        sub="Reusable scope templates (e.g. an RBI-TLP external scope), objective sets, and report templates — to speed the next engagement and enforce consistency. Instantiating a template pre-fills the new-engagement wizard." />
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
