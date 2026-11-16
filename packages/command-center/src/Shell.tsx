import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import type { Permission } from '@redhawk/shared';
import { ROLES } from '@redhawk/shared';
import { useAuth, useApp, useBranding } from './state.js';

interface NavItem { to: string; label: string; perm?: Permission; roles?: string[]; }
interface NavGroup { title: string; items: NavItem[]; }

const NAV: NavGroup[] = [
  { title: 'Workspace', items: [
    { to: '/', label: 'Dashboard' },
    { to: '/portfolio', label: 'Portfolio' },
    { to: '/new', label: 'New engagement', perm: 'set_obj' },
    { to: '/library', label: 'Template Library' },
    { to: '/scheduler', label: 'Scheduler' },
    { to: '/portal', label: 'Client portal' },
  ] },
  { title: 'Engagement', items: [
    { to: '/engagement', label: 'Overview' },
    { to: '/roe', label: 'Scope & RoE' },
    { to: '/objectives', label: 'Objectives' },
    { to: '/run', label: 'Live Run' },
    { to: '/console', label: 'Engine console', perm: 'run' },
    { to: '/findings', label: 'Findings' },
    { to: '/scorecard', label: 'Purple-team scorecard', perm: 'read_detection' },
    { to: '/testcases', label: 'Test-cases' },
    { to: '/evidence', label: 'Evidence' },
    { to: '/report', label: 'Report' },
    { to: '/retest', label: 'Retest' },
  ] },
  { title: 'Governance', items: [
    { to: '/approvals', label: 'Approvals', perm: 'approve' },
    { to: '/audit', label: 'Audit log', perm: 'read_audit' },
  ] },
  { title: 'Admin', items: [
    { to: '/admin/users', label: 'Users & RBAC', perm: 'admin' },
    { to: '/admin/integrations', label: 'Integrations', perm: 'admin' },
    { to: '/admin/tools', label: 'Tool catalog', perm: 'admin' },
    { to: '/admin/model', label: 'Model & residency', perm: 'admin' },
    { to: '/admin/settings', label: 'Retention & branding', perm: 'admin' },
  ] },
];

export function Shell() {
  const { principal, logout } = useAuth();
  const { engagements, current, setCurrentId } = useApp();
  const { settings } = useBranding();
  const loc = useLocation();
  const [theme, setTheme] = useState<string>(() => localStorage.getItem('rh_theme') ?? 'auto');

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', theme);
    localStorage.setItem('rh_theme', theme);
  }, [theme]);

  if (!principal) return null;
  const can = (p?: Permission) => !p || principal.permissions.includes(p);

  return (
    <div className="shell">
      <nav className="rail">
        <div className="brand">
          <div className="m">{(settings?.brand_name ?? 'Redhawk').slice(0, 1)}</div>
          <div><b>{settings?.brand_name ?? 'Redhawk'}</b><span>Command Center</span></div>
        </div>
        {NAV.map((g) => {
          const items = g.items.filter((i) => can(i.perm));
          if (!items.length) return null;
          return (
            <div key={g.title}>
              <div className="ngroup">{g.title}</div>
              {items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => `nitem${isActive ? ' on' : ''}`}>
                  {i.label}
                </NavLink>
              ))}
            </div>
          );
        })}
        <div style={{ flex: 1 }} />
        <button className="nitem" onClick={() => setTheme(theme === 'dark' ? 'light' : theme === 'light' ? 'auto' : 'dark')}>
          Theme: {theme}
        </button>
      </nav>

      <div>
        <header className="top">
          <div className="crumb"><b>{current?.name ?? 'No engagement'}</b> · {current?.client}</div>
          <div className="sp" />
          <select className="sel" value={current?.id ?? ''} onChange={(e) => setCurrentId(e.target.value)}>
            {engagements.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
          <div className="rolewrap">
            <label>ROLE</label>
            <span className="sel" style={{ cursor: 'default' }}>{ROLES[principal.role].name}</span>
          </div>
          <button className="btn ghost" onClick={logout}>Sign out</button>
        </header>
        <main key={loc.pathname + (current?.id ?? '')}><Outlet /></main>
      </div>
    </div>
  );
}
