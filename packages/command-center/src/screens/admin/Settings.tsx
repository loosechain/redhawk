import { useEffect, useState } from 'react';
import type { TenantSettings } from '@redhawk/shared';
import { useBranding } from '../../state.js';
import { api } from '../../api/client.js';
import { PageHeader, Card, Loading } from '../../ui.js';

export function Settings() {
  const { reloadBranding } = useBranding();
  const [s, setS] = useState<TenantSettings | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => { api.settings().then(setS).catch(() => {}); }, []);
  if (!s) return <Loading />;

  const set = (patch: Partial<TenantSettings>) => setS({ ...s, ...patch });
  const save = async () => { await api.saveSettings(s); reloadBranding(); setSaved(true); setTimeout(() => setSaved(false), 2000); };

  return (
    <>
      <PageHeader title="Retention, branding & licensing" source="GET/POST /settings"
        actions={saved ? <span className="badge b-run">saved</span> : undefined}
        sub="White-label branding, evidence/audit retention policy, and entitlement. Semantic state colours (success/warning/danger) are never rebranded." />

      <div className="grid c2">
        <Card title="Branding (white-label)">
          <div className="field"><label>Display name</label><input value={s.brand_name} onChange={(e) => set({ brand_name: e.target.value })} /></div>
          <div className="field"><label>Accent colour</label>
            <div className="rowflex">
              <input type="color" value={s.accent_hex} onChange={(e) => set({ accent_hex: e.target.value })} style={{ width: 48, height: 36, padding: 2, border: '1px solid var(--line)', borderRadius: 8, background: 'var(--surface)' }} />
              <input className="sel" style={{ flex: 1 }} value={s.accent_hex} onChange={(e) => set({ accent_hex: e.target.value })} />
              <span style={{ width: 36, height: 36, borderRadius: 8, background: s.accent_hex, border: '1px solid var(--line)' }} />
            </div>
          </div>
          <p className="muted" style={{ fontSize: 11 }}>The Redhawk warm-red theme is the default. Exact palette match is a per-bank deployment step; saving applies the accent live across the app.</p>
        </Card>

        <Card title="Retention">
          <div className="field"><label>Evidence & audit retention (days)</label><input type="number" value={s.retention_days} onChange={(e) => set({ retention_days: Number(e.target.value) })} /></div>
          <p className="muted" style={{ fontSize: 12 }}>Evidence bytes live in bank-controlled object storage; the platform holds metadata, the manifest, and the audit chain. After {s.retention_days} days, records past policy are eligible for purge (purge is itself an audited, governed action).</p>
        </Card>

        <Card title="Licensing / entitlement">
          <dl className="kv">
            <dt>Tier</dt><dd><span className="tag">{s.license_tier}</span></dd>
            <dt>Seats</dt><dd>{s.license_seats}</dd>
            <dt>Expiry</dt><dd>{s.license_expiry}</dd>
            <dt>Model</dt><dd>Closed licensed engine (source escrow, AMC) + source-visible Command Center</dd>
          </dl>
          <div className="grid c2" style={{ marginTop: 10 }}>
            <div className="field" style={{ marginBottom: 0 }}><label>Seats</label><input type="number" value={s.license_seats} onChange={(e) => set({ license_seats: Number(e.target.value) })} /></div>
            <div className="field" style={{ marginBottom: 0 }}><label>Expiry</label><input type="date" value={s.license_expiry} onChange={(e) => set({ license_expiry: e.target.value })} /></div>
          </div>
        </Card>

        <Card title="Preview">
          <div className="rowflex" style={{ gap: 10 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: s.accent_hex, color: '#fff', display: 'grid', placeItems: 'center', fontFamily: 'var(--disp)', fontWeight: 700 }}>{s.brand_name.slice(0, 1)}</div>
            <div><b>{s.brand_name}</b><div className="muted" style={{ fontSize: 11 }}>Command Center · {s.license_tier}</div></div>
          </div>
          <button className="btn" style={{ background: s.accent_hex, color: '#fff', border: 'none', marginTop: 12 }}>Sample button</button>
        </Card>
      </div>

      <div className="rowflex" style={{ marginTop: 16, justifyContent: 'space-between' }}>
        <button className="btn primary" onClick={save}>Save settings</button>
        <button className="btn danger" onClick={async () => { if (confirm('Reset all demo data to the seeded state? This wipes engagements, runs, findings and evidence.')) { await api.reseed(); location.reload(); } }}>Reset demo data</button>
      </div>
    </>
  );
}
