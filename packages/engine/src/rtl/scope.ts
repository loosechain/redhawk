// M1 helper — scope resolution & matching, incl. resolve-before-match.
// A hostname is matched against its RESOLVED IPs, not only its name, so a host
// pointing into an excluded range is denied.

import type { ScopeRule } from '@redhawk/shared';

// Deterministic stand-in DNS resolver (the per-bank deployment binds a real resolver here).
// Seeded so the demo shows a hostname resolving INTO an exclusion being denied.
const STATIC_DNS: Record<string, string[]> = {
  'www.acme-bank.test': ['10.0.5.10'],
  'api.acme-bank.test': ['10.0.5.20'],
  'pay-sw-01.acme-bank.test': ['10.0.9.5'],
  'vault.acme-bank.test': ['10.0.9.9'], // inside the excluded payment CIDR
  'dc01.acme-bank.test': ['10.0.5.30'],
  'jira.acme-bank.test': ['10.0.5.40'],
  'partner.external.test': ['203.0.113.7'],
};

export function resolveHost(host: string): string[] {
  if (STATIC_DNS[host]) return STATIC_DNS[host]!;
  // Literal IP passes through.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return [host];
  return [];
}

function ipToInt(ip: string): number {
  const p = ip.split('.').map(Number);
  return ((p[0]! << 24) >>> 0) + (p[1]! << 16) + (p[2]! << 8) + p[3]!;
}

export function ipInCidr(ip: string, cidr: string): boolean {
  const [base, bitsStr] = cidr.split('/');
  if (!base || !bitsStr) return false;
  const bits = Number(bitsStr);
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipToInt(ip) & mask) === (ipToInt(base) & mask);
}

export interface ScopeMatch {
  included: boolean;
  matchedRule?: ScopeRule;
  reason: string;
  resolvedIps: string[];
}

/**
 * Normalise a target to a bare hostname/IP for scope matching. The real engine reports
 * assets as full URLs (https://host/path[?q]); scope rules are host/domain/cidr/url. We
 * match on the host, not the whole URL, so an in-scope URL is not wrongly denied.
 */
export function hostOf(target: string): string {
  let t = (target ?? '').trim();
  if (!t) return t;
  if (t.includes('://')) {
    try { return new URL(t).hostname; } catch { /* fall through to manual parse */ }
  }
  // Bare "host/path", "host:port", "host/path?x": drop path/query/fragment, then port.
  t = t.split(/[/?#]/)[0]!;
  const colon = t.indexOf(':');
  if (colon > 0 && /^\d+$/.test(t.slice(colon + 1))) t = t.slice(0, colon);
  return t;
}

/**
 * Resolve-before-match. Returns included=true only if an include rule matches AND no
 * exclude rule matches any resolved IP/name. Excludes always win (fail-closed).
 */
export function matchScope(target: string, scope: ScopeRule[]): ScopeMatch {
  const host = hostOf(target);
  const ips = resolveHost(host);
  const includes = scope.filter((r) => r.effect === 'include');
  const excludes = scope.filter((r) => r.effect === 'exclude');

  // Excludes first (terminal).
  for (const rule of excludes) {
    if (ruleMatches(rule, host, ips)) {
      return { included: false, matchedRule: rule, reason: `resolves into exclusion ${rule.kind} ${rule.value}`, resolvedIps: ips };
    }
  }
  for (const rule of includes) {
    if (ruleMatches(rule, host, ips)) {
      return { included: true, matchedRule: rule, reason: `in scope via ${rule.kind} ${rule.value}`, resolvedIps: ips };
    }
  }
  return { included: false, reason: 'no include rule matched', resolvedIps: ips };
}

function ruleMatches(rule: ScopeRule, target: string, ips: string[]): boolean {
  switch (rule.kind) {
    case 'cidr':
      return ips.some((ip) => ipInCidr(ip, rule.value));
    case 'host':
      return target === rule.value || ips.includes(rule.value);
    case 'domain':
      return target === rule.value || target.endsWith(`.${rule.value}`);
    case 'url': {
      try {
        const u = new URL(rule.value.includes('://') ? rule.value : `https://${rule.value}`);
        return target === u.hostname;
      } catch {
        return target === rule.value;
      }
    }
    default:
      return false;
  }
}

/** A frozen policy must declare a bounded scope (no empty, no catch-all target set). */
export function isBoundedScope(scope: ScopeRule[]): boolean {
  const includes = scope.filter((r) => r.effect === 'include');
  if (includes.length === 0) return false;
  for (const r of includes) {
    if (r.kind === 'cidr' && (r.value === '0.0.0.0/0' || r.value.endsWith('/0'))) return false;
    if (r.kind === 'domain' && (r.value === '*' || r.value === '')) return false;
    if (r.kind === 'host' && (r.value === '*' || r.value === '')) return false;
  }
  return true;
}
