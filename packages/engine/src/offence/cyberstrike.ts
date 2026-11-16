// The REAL offence source — CyberStrike behind M9's adapter seam. This replaces the
// scripted stand-in with calls to the real CyberStrike CLI, which lives in WSL (Ubuntu)
// alongside its 22 external security tools, while this engine runs on Windows Node. The
// Windows↔WSL boundary is crossed with `wsl.exe -d <distro> -- bash -lc "…"`.
//
// Safety: a live CyberStrike run performs real reconnaissance/exploitation against a
// target. It is therefore OFF unless the operator explicitly opts in (CYBERSTRIKE_LIVE=1)
// AND supplies an authorized target + an LLM provider key. Without those, the scenario
// builder throws CyberstrikeUnavailable and the source selector falls back to scripted.
// The health probe is always safe to call — it only runs `--version` and `command -v`.

import { spawnSync } from 'node:child_process';
import type { Engagement, Objective, RoEPolicy, ScopeRule } from '@redhawk/shared';
import type { Beat, MoveOutcome, ScriptedMove } from './scripted.js';

// The 22 external CLIs CyberStrike orchestrates (mirrors ensure-tools.ts upstream).
export const CYBERSTRIKE_TOOLS = [
  'nmap', 'nuclei', 'ffuf', 'httpx', 'subfinder', 'amass', 'waybackurls', 'gau',
  'hakrawler', 'katana', 'dalfox', 'sqlmap', 'nikto', 'wpscan', 'gospider', 'arjun',
  'paramspider', 'commix', 'ssrfmap', 'nosqlmap', 'crlfuzz', 'git-dumper',
] as const;

export class CyberstrikeUnavailable extends Error {
  constructor(public reason: string) {
    super(`CyberStrike offence source unavailable: ${reason}`);
    this.name = 'CyberstrikeUnavailable';
  }
}

interface BridgeConfig {
  distro: string;
  user: string;
}

function bridgeConfig(): BridgeConfig {
  return {
    distro: process.env.CYBERSTRIKE_WSL_DISTRO ?? 'Ubuntu',
    user: process.env.CYBERSTRIKE_WSL_USER ?? 'root',
  };
}

interface BridgeResult {
  ok: boolean;
  code: number | null;
  stdout: string;
  stderr: string;
  error?: string;
}

/**
 * Run a bash script inside the WSL distro from Windows Node. The script is piped via
 * STDIN to `bash -s` (not passed as an argv element), so wsl.exe never re-parses it —
 * `$(...)`, quotes and pipes survive the Windows→WSL boundary intact. Program stdout is UTF-8.
 */
export function wslExec(script: string, timeoutMs = 20_000): BridgeResult {
  const { distro, user } = bridgeConfig();
  const res = spawnSync(
    'wsl.exe',
    ['-d', distro, '-u', user, '--', 'bash', '-s'],
    { input: script, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024 * 1024 },
  );
  if (res.error) return { ok: false, code: null, stdout: '', stderr: '', error: res.error.message };
  return {
    ok: res.status === 0,
    code: res.status,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
  };
}

export interface ToolStatus {
  name: string;
  present: boolean;
  path?: string;
}

export interface CyberstrikeProbe {
  bridge: boolean; // could we reach WSL + bash at all
  distro: string;
  cli: boolean; // is the cyberstrike CLI installed in WSL
  version?: string; // CyberStrike CLI version
  node?: string; // Node version inside WSL
  tools: ToolStatus[];
  installed: number;
  missing: number;
  ok: boolean; // bridge && cli && installed >= 1
  error?: string;
}

// probe() runs a blocking spawnSync (~1–3s). Cache the result briefly so a status
// endpoint hit repeatedly doesn't stall the engine's event loop each time.
let probeCache: { at: number; value: CyberstrikeProbe } | undefined;
const PROBE_TTL_MS = Number(process.env.CYBERSTRIKE_PROBE_TTL_MS ?? 10_000);

/**
 * Health-probe the real engine across the WSL boundary. Safe to call anytime — it only
 * reads versions and resolves tool paths; it never runs a scan. The Command Center uses
 * this to show real-engine readiness. Result is cached for PROBE_TTL_MS.
 */
export function probe(timeoutMs = 25_000, force = false): CyberstrikeProbe {
  if (!force && probeCache && Date.now() - probeCache.at < PROBE_TTL_MS) return probeCache.value;
  const value = runProbe(timeoutMs);
  probeCache = { at: Date.now(), value };
  return value;
}

function runProbe(timeoutMs: number): CyberstrikeProbe {
  const { distro } = bridgeConfig();
  const tools = CYBERSTRIKE_TOOLS.join(' ');
  // One round-trip: version line, node line, then a TOOL line per tool with its resolved path.
  const script =
    'export PATH=/usr/local/bin:/usr/bin:/bin:/root/.local/bin:/root/go/bin\n' +
    'if command -v cyberstrike >/dev/null 2>&1; then echo "VER=$(cyberstrike --version 2>/dev/null | tail -1)"; else echo "VER="; fi\n' +
    'echo "NODE=$(node --version 2>/dev/null)"\n' +
    `for t in ${tools}; do echo "TOOL $t $(command -v "$t" 2>/dev/null)"; done\n`;

  const res = wslExec(script, timeoutMs);
  const base: CyberstrikeProbe = {
    bridge: false, distro, cli: false, tools: [], installed: 0, missing: CYBERSTRIKE_TOOLS.length, ok: false,
  };
  if (res.error) return { ...base, error: res.error };
  if (!res.ok && !res.stdout.includes('TOOL ')) {
    return { ...base, error: res.stderr.trim() || `wsl exited ${res.code}` };
  }

  const lines = res.stdout.split('\n');
  let version: string | undefined;
  let node: string | undefined;
  const statusByName = new Map<string, ToolStatus>();
  for (const line of lines) {
    if (line.startsWith('VER=')) { const v = line.slice(4).trim(); if (v) version = v; continue; }
    if (line.startsWith('NODE=')) { const v = line.slice(5).trim(); if (v) node = v; continue; }
    if (line.startsWith('TOOL ')) {
      const rest = line.slice(5);
      const sp = rest.indexOf(' ');
      const name = sp === -1 ? rest : rest.slice(0, sp);
      const path = sp === -1 ? '' : rest.slice(sp + 1).trim();
      statusByName.set(name, { name, present: path.length > 0, ...(path ? { path } : {}) });
    }
  }

  const toolStatus = CYBERSTRIKE_TOOLS.map(
    (name) => statusByName.get(name) ?? { name, present: false },
  );
  const installed = toolStatus.filter((t) => t.present).length;

  return {
    bridge: true,
    distro,
    cli: Boolean(version),
    ...(version ? { version } : {}),
    ...(node ? { node } : {}),
    tools: toolStatus,
    installed,
    missing: CYBERSTRIKE_TOOLS.length - installed,
    ok: Boolean(version) && installed >= 1,
  };
}

// ---------------------------------------------------------------------------
// Finding → move mapping. CyberStrike reports vulnerabilities (its own schema);
// we translate each into a Redhawk move that flows through the real gate/evidence/
// governance exactly as a scripted move does. Pure + unit-testable (no bridge needed).
// ---------------------------------------------------------------------------

export interface CyberstrikeFinding {
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  asset: string; // host/url the finding is about
  tool?: string; // tool that surfaced it
  technique?: string | null; // ATT&CK id if CyberStrike tagged one
  category?: string;
  description?: string;
  impact?: string;
  remediation?: string;
  cwe?: string;
  poc?: string; // proof-of-concept request/output
}

type RedhawkSeverity = 'critical' | 'high' | 'medium' | 'low' | 'positive';
const SEVERITY_MAP: Record<CyberstrikeFinding['severity'], RedhawkSeverity> = {
  critical: 'critical', high: 'high', medium: 'medium', low: 'low', info: 'positive',
};

const CONFIDENCE_BY_SEVERITY: Record<CyberstrikeFinding['severity'], number> = {
  critical: 0.9, high: 0.82, medium: 0.68, low: 0.55, info: 0.5,
};

function categoryFor(f: CyberstrikeFinding): string {
  if (f.category) return f.category;
  const a = f.asset.toLowerCase();
  if (a.includes('api') || a.startsWith('http')) return 'Web & API';
  return 'Web & API';
}

/** Translate one CyberStrike finding into a Redhawk ScriptedMove (one beat move). */
export function mapFindingToMove(f: CyberstrikeFinding, objectiveId: string | undefined): ScriptedMove {
  const sev = SEVERITY_MAP[f.severity];
  const tool = f.tool ?? 'cyberstrike';
  const technique = f.technique ?? null;
  const outcome: MoveOutcome = {
    output_summary: f.description?.slice(0, 200) || f.title,
    discovers: `${tool} finding on ${f.asset}: ${f.title}`,
    finding: {
      title: f.title,
      category: categoryFor(f),
      severity: sev,
      asset: f.asset,
      business_impact: f.impact || f.description || 'See CyberStrike finding detail.',
      recommendation: f.remediation || 'Remediate per CyberStrike guidance.',
      compliance_tags: [
        ...(f.cwe ? [f.cwe] : []),
        ...(technique ? [`ATT&CK ${technique}`] : []),
      ],
    },
    ...(f.poc
      ? { evidence: { kind: 'http' as const, label: `${tool} proof-of-concept`, bytes: f.poc.slice(0, 4000) } }
      : {}),
  };
  return {
    id: `cs-${Math.random().toString(36).slice(2, 9)}`,
    description: f.title,
    agent: 'cyberstrike',
    tool,
    target: f.asset,
    technique,
    destructive: false, // discoveries; the gate still applies. Exploit moves set this upstream.
    confidence: CONFIDENCE_BY_SEVERITY[f.severity],
    noise: f.severity === 'critical' ? 18 : f.severity === 'high' ? 12 : 8,
    advances_objective: objectiveId,
    reaches_objective: false,
    outcome,
  };
}

// ---------------------------------------------------------------------------
// Live run orchestration (opt-in). Produces beats from a real CyberStrike run.
// ---------------------------------------------------------------------------

function scopeTarget(policy: RoEPolicy): string | undefined {
  if (process.env.CYBERSTRIKE_TARGET) return process.env.CYBERSTRIKE_TARGET;
  const prefer = (k: ScopeRule['kind']) => policy.scope.find((s) => s.effect === 'include' && s.kind === k)?.value;
  return prefer('url') ?? prefer('host') ?? prefer('domain') ?? prefer('cidr');
}

function liveEnabled(): boolean {
  return process.env.CYBERSTRIKE_LIVE === '1';
}

function hasProviderKey(): boolean {
  return Boolean(
    process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY ||
    process.env.OPENROUTER_API_KEY || process.env.CYBERSTRIKE_API_KEY,
  );
}

/** Best-effort parse of CyberStrike run output into findings (JSON lines if present). */
export function parseFindings(raw: string): CyberstrikeFinding[] {
  const out: CyberstrikeFinding[] = [];
  for (const line of raw.split('\n')) {
    const t = line.trim();
    if (!t.startsWith('{') || !t.includes('"severity"')) continue;
    try {
      const o = JSON.parse(t) as Partial<CyberstrikeFinding> & { name?: string; target?: string };
      if (!o.title && !o.name) continue;
      out.push({
        title: o.title ?? o.name ?? 'Untitled finding',
        severity: (o.severity ?? 'medium') as CyberstrikeFinding['severity'],
        asset: o.asset ?? o.target ?? 'unknown',
        ...(o.tool ? { tool: o.tool } : {}),
        ...(o.technique ? { technique: o.technique } : {}),
        ...(o.category ? { category: o.category } : {}),
        ...(o.description ? { description: o.description } : {}),
        ...(o.impact ? { impact: o.impact } : {}),
        ...(o.remediation ? { remediation: o.remediation } : {}),
        ...(o.cwe ? { cwe: o.cwe } : {}),
        ...(o.poc ? { poc: o.poc } : {}),
      });
    } catch { /* not a finding line */ }
  }
  return out;
}

/**
 * Build a kill-chain for an engagement by running real CyberStrike. Throws
 * CyberstrikeUnavailable (→ selector falls back to scripted) unless the operator has
 * opted into a live run with an authorized target and a provider key.
 */
export function buildScenarioFromCyberStrike(
  _engagement: Engagement, objectives: Objective[], policy: RoEPolicy,
): Beat[] {
  const health = probe();
  if (!health.bridge) throw new CyberstrikeUnavailable(health.error ? `WSL bridge: ${health.error}` : 'WSL bridge unreachable');
  if (!health.cli) throw new CyberstrikeUnavailable('CyberStrike CLI not installed in WSL');
  if (!liveEnabled()) throw new CyberstrikeUnavailable('live run not enabled (set CYBERSTRIKE_LIVE=1 with an authorized target)');
  if (!hasProviderKey()) throw new CyberstrikeUnavailable('no LLM provider key for CyberStrike');

  const target = scopeTarget(policy);
  if (!target) throw new CyberstrikeUnavailable('no in-scope target resolved from RoE');

  const obj = objectives[0]?.id;
  const goal = objectives[0]?.success_criteria ?? 'assess the in-scope target and report findings';
  // Non-interactive run, scoped to the single authorized target.
  const message = `Pentest ${target}. Objective: ${goal}. Stay strictly within scope. Report each finding.`;
  const cmd = `export PATH=/usr/local/bin:/usr/bin:/bin:/root/.local/bin:/root/go/bin:$PATH; cyberstrike run --print-logs ${JSON.stringify(message)}`;
  const res = wslExec(cmd, Number(process.env.CYBERSTRIKE_TIMEOUT_MS ?? 15 * 60_000));
  if (res.error) throw new CyberstrikeUnavailable(`run failed: ${res.error}`);

  const findings = parseFindings(res.stdout);
  if (findings.length === 0) {
    // A clean run with no parseable findings still shouldn't silently vanish.
    throw new CyberstrikeUnavailable('run produced no parseable findings');
  }
  return findings.map((f) => ({ moves: [mapFindingToMove(f, obj)] }));
}
