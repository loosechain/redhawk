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

import { spawn, spawnSync } from 'node:child_process';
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

/**
 * Async sibling of wslExec: spawns the WSL process and resolves when it closes, WITHOUT
 * blocking Node's event loop. Used for the long-running live scan so the engine (WebSocket
 * feed, other requests) stays responsive while CyberStrike works. Never rejects — failures
 * come back as { ok:false, error }.
 */
export function wslExecAsync(script: string, timeoutMs = 20_000): Promise<BridgeResult> {
  const { distro, user } = bridgeConfig();
  return new Promise<BridgeResult>((resolve) => {
    let settled = false;
    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    const child = spawn('wsl.exe', ['-d', distro, '-u', user, '--', 'bash', '-s'], { windowsHide: true });
    const finish = (r: BridgeResult) => { if (settled) return; settled = true; clearTimeout(timer); resolve(r); };
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch { /* already gone */ }
      finish({ ok: false, code: null, stdout: Buffer.concat(outChunks).toString('utf8'), stderr: Buffer.concat(errChunks).toString('utf8'), error: `timeout after ${timeoutMs}ms` });
    }, timeoutMs);
    child.stdout.on('data', (d: Buffer) => outChunks.push(Buffer.from(d)));
    child.stderr.on('data', (d: Buffer) => errChunks.push(Buffer.from(d)));
    child.on('error', (err) => finish({ ok: false, code: null, stdout: '', stderr: '', error: err.message }));
    child.on('close', (code) => finish({ ok: code === 0, code, stdout: Buffer.concat(outChunks).toString('utf8'), stderr: Buffer.concat(errChunks).toString('utf8') }));
    child.stdin.on('error', () => { /* ignore EPIPE if the child died early */ });
    child.stdin.write(script);
    child.stdin.end();
  });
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
    'export PATH=/usr/local/bin:/usr/bin:/bin:$HOME/.local/bin:$HOME/go/bin:/root/.local/bin:/root/go/bin\n' +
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

/**
 * Every confirmed CyberStrike finding seals EXACTLY ONE evidence artifact into the hash
 * chain, so the chain of custody is never empty and the report's manifest hash actually
 * commits to proof. When the run returned a raw proof-of-concept (request/response or tool
 * output) we seal that verbatim (kind 'http'). Otherwise we seal a deterministic record of
 * exactly what CyberStrike reported for the finding — the real, confirmed facts, nothing
 * synthesised — as command output. Either path populates the finding's evidence_ids.
 */
function evidenceForFinding(
  f: CyberstrikeFinding,
  tool: string,
  technique: string | null,
): NonNullable<MoveOutcome['evidence']> {
  if (f.poc && f.poc.trim()) {
    return { kind: 'http', label: `${tool} proof-of-concept — ${f.asset}`, bytes: f.poc.slice(0, 4000) };
  }
  const record = [
    '# CyberStrike confirmed finding',
    `title:       ${f.title}`,
    `severity:    ${f.severity}`,
    `asset:       ${f.asset}`,
    `tool:        ${tool}`,
    `technique:   ${technique ?? '(none reported)'}`,
    ...(f.cwe ? [`cwe:         ${f.cwe}`] : []),
    `description: ${f.description ?? '(none reported)'}`,
    `impact:      ${f.impact ?? '(none reported)'}`,
    `remediation: ${f.remediation ?? '(none reported)'}`,
  ].join('\n');
  return { kind: 'command-output', label: `${tool} finding record — ${f.asset}`, bytes: record.slice(0, 4000) };
}

/** Translate one CyberStrike finding into a Redhawk ScriptedMove (one beat move). */
export function mapFindingToMove(f: CyberstrikeFinding, objectiveId: string | undefined): ScriptedMove {
  const sev = SEVERITY_MAP[f.severity];
  const tool = f.tool ?? 'cyberstrike';
  // A finding may omit an ATT&CK id; under a technique-restricted RoE a null technique is
  // denied fail-closed, so default discoveries to Active Scanning (T1595, recon).
  const technique = f.technique ?? 'T1595';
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
    evidence: evidenceForFinding(f, tool, technique),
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

// Cache the auth-store check briefly: `cyberstrike auth list` spawns a WSL process.
let authCache: { at: number; value: boolean } | undefined;
const AUTH_TTL_MS = Number(process.env.CYBERSTRIKE_AUTH_TTL_MS ?? 30_000);

/**
 * True when CyberStrike's own credential store (in WSL, ~/.local/share/cyberstrike/auth.json)
 * has at least one provider configured. This covers OAuth / Claude-subscription logins
 * (`cyberstrike auth login`), where there is NO API key in this process's environment —
 * the credential lives on the WSL side of the bridge, so we must ask CyberStrike directly.
 */
export function cyberstrikeHasCredentials(force = false): boolean {
  if (!force && authCache && Date.now() - authCache.at < AUTH_TTL_MS) return authCache.value;
  // Read CyberStrike's auth store directly (deterministic) rather than parsing the CLI's
  // box-drawing TUI output. $HOME resolves to the BRIDGE USER's home — credentials from
  // `cyberstrike auth login` (incl. Claude Max OAuth) are stored per-user there, so this
  // honours CYBERSTRIKE_WSL_USER. The engine never logs the secret; it only checks presence.
  const res = wslExec(
    'f="$HOME/.local/share/cyberstrike/auth.json"; ' +
      'if [ -s "$f" ]; then node -e \'try{const d=require(process.argv[1]);process.stdout.write(Object.keys(d).length?"HASKEYS":"NONE")}catch(e){process.stdout.write("NONE")}\' "$f"; else printf NONE; fi\n',
    15_000,
  );
  const value = (res.stdout ?? '').includes('HASKEYS');
  authCache = { at: Date.now(), value };
  return value;
}

function hasProviderKey(): boolean {
  if (
    process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY ||
    process.env.OPENROUTER_API_KEY || process.env.CYBERSTRIKE_API_KEY
  ) return true;
  // OAuth / Claude Max and other `cyberstrike auth login` credentials are not in env —
  // they live in CyberStrike's WSL auth store. Consult it directly.
  return cyberstrikeHasCredentials();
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
function preflightCyberstrike(): void {
  const health = probe();
  if (!health.bridge) throw new CyberstrikeUnavailable(health.error ? `WSL bridge: ${health.error}` : 'WSL bridge unreachable');
  if (!health.cli) throw new CyberstrikeUnavailable('CyberStrike CLI not installed in WSL');
  if (!liveEnabled()) throw new CyberstrikeUnavailable('live run not enabled (set CYBERSTRIKE_LIVE=1 with an authorized target)');
  if (!hasProviderKey()) throw new CyberstrikeUnavailable('no LLM provider key for CyberStrike');
}

/** Build the single scoped, non-interactive `cyberstrike run` command for this engagement. */
function planLiveRun(objectives: Objective[], policy: RoEPolicy): { cmd: string; obj: string | undefined } {
  const target = scopeTarget(policy);
  if (!target) throw new CyberstrikeUnavailable('no in-scope target resolved from RoE');
  const obj = objectives[0]?.id;
  const goal = objectives[0]?.success_criteria ?? 'assess the in-scope target and report findings';
  // CyberStrike's agent otherwise returns free-form prose, so we require each confirmed
  // finding as ONE compact JSON line — parseFindings() then lifts them off stdout
  // deterministically. Keep this schema in sync with CyberstrikeFinding.
  const message =
    `You are performing an AUTHORIZED security assessment of ${target} — a sanctioned, in-scope test target. ` +
    `Stay strictly within scope (${target} only). Objective: ${goal}. ` +
    `Use your reconnaissance and web vulnerability tools (httpx, nuclei, sqlmap, curl) to confirm issues. ` +
    `OUTPUT CONTRACT: for EACH confirmed finding, print EXACTLY ONE line to stdout that is a compact JSON object and nothing else on that line, no code fences, of this exact shape: ` +
    `{"title":"...","severity":"critical|high|medium|low|info","asset":"<url or host>","tool":"<tool>","technique":"<ATT&CK id or omit>","description":"<one sentence>","impact":"<one sentence>","remediation":"<one sentence>","poc":"<short raw proof: the request+response excerpt or tool output that confirms it, single-line-escaped, <=1500 chars>"}. ` +
    `The "poc" field is the evidence sealed into the chain of custody — always include the actual confirming output you observed, truncated, never fabricated. ` +
    `Emit these JSON lines as you confirm each finding, then stop.`;
  const cmd = `export PATH=/usr/local/bin:/usr/bin:/bin:$HOME/.local/bin:$HOME/go/bin:/root/.local/bin:/root/go/bin:$PATH; cyberstrike run --print-logs ${JSON.stringify(message)}`;
  return { cmd, obj };
}

function beatsFromOutput(stdout: string, obj: string | undefined): Beat[] {
  const findings = parseFindings(stdout);
  // A clean run with no parseable findings still shouldn't silently vanish.
  if (findings.length === 0) throw new CyberstrikeUnavailable('run produced no parseable findings');
  return findings.map((f) => ({ moves: [mapFindingToMove(f, obj)] }));
}

const runTimeoutMs = (): number => Number(process.env.CYBERSTRIKE_TIMEOUT_MS ?? 15 * 60_000);

/**
 * Synchronous live run (blocks the event loop for the whole scan). Kept for parity/tests;
 * the run orchestrator uses buildScenarioFromCyberStrikeAsync so the UI stays responsive.
 */
export function buildScenarioFromCyberStrike(
  _engagement: Engagement, objectives: Objective[], policy: RoEPolicy,
): Beat[] {
  preflightCyberstrike();
  const { cmd, obj } = planLiveRun(objectives, policy);
  const res = wslExec(cmd, runTimeoutMs());
  if (res.error) throw new CyberstrikeUnavailable(`run failed: ${res.error}`);
  return beatsFromOutput(res.stdout, obj);
}

/**
 * Async live run — spawns the CyberStrike scan without blocking Node's event loop, so the
 * Command Center stays live (and can show a 'planning' phase) while the real engine works.
 * This is the path the run orchestrator uses.
 */
export async function buildScenarioFromCyberStrikeAsync(
  _engagement: Engagement, objectives: Objective[], policy: RoEPolicy,
): Promise<Beat[]> {
  preflightCyberstrike();
  const { cmd, obj } = planLiveRun(objectives, policy);
  const res = await wslExecAsync(cmd, runTimeoutMs());
  if (res.error) throw new CyberstrikeUnavailable(`run failed: ${res.error}`);
  return beatsFromOutput(res.stdout, obj);
}
