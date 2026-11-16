// The scripted offence — stands in for CyberStrike behind M9's adapter seam. It "plans,"
// proposes tool calls, and reports outcomes, hitting the exact interfaces the real
// processor / Tool.define / event bus would. Swap this for real CyberStrike later;
// the planner, gate, and evidence code do not change.

import type { Engagement, Objective, RoEPolicy } from '@redhawk/shared';
import type { CandidateMove } from '../rtl/planner.js';

export interface MoveOutcome {
  output_summary: string;
  discovers?: string; // narrative of what entered the intel graph
  finding?: {
    title: string;
    category: string;
    severity: 'critical' | 'high' | 'medium' | 'low' | 'positive';
    asset: string;
    business_impact: string;
    recommendation: string;
    compliance_tags: string[];
  };
  evidence?: { kind: 'screenshot' | 'log' | 'pcap' | 'file' | 'command-output' | 'http'; label: string; bytes: string };
  testcase?: { control: string; result: 'pass' | 'fail' | 'blocked'; repro_steps: string[] };
  objective_progress?: number; // 0..1 set on the current objective
  objective_status?: Objective['status'];
}

export interface ScriptedMove extends CandidateMove {
  outcome: MoveOutcome;
}

export interface Beat {
  moves: ScriptedMove[]; // the planner ranks these; usually a frontier + a quieter alt
}

/**
 * Build a deterministic kill-chain for an engagement from its scope + objective.
 * Includes a resolve-before-match denial and destructive→approval steps for the demo.
 */
export function buildScenario(engagement: Engagement, objectives: Objective[], _policy: RoEPolicy): Beat[] {
  const obj = objectives[0]?.id;
  const web = 'www.acme-bank.test';
  const api = 'api.acme-bank.test';
  const dc = 'dc01.acme-bank.test';
  const pay = 'pay-sw-01.acme-bank.test';
  const vaultExcluded = 'vault.acme-bank.test'; // resolves into the excluded payment CIDR

  const beats: Beat[] = [
    {
      moves: [
        mv('recon-web', 'Map the external web surface', 'reconnaissance', 'nmap', web, 'T1595', false, 0.9, 6, obj, {
          output_summary: '443/tcp open (nginx), admin panel at /ops discovered',
          discovers: 'web host 10.0.5.10, nginx, /ops admin panel',
          evidence: { kind: 'command-output', label: 'nmap -sV www.acme-bank.test', bytes: 'PORT STATE SERVICE\n443/tcp open https nginx 1.25\n/ops -> 200' },
          objective_progress: 0.15,
          objective_status: 'in_progress',
        }),
      ],
    },
    {
      moves: [
        mv('vuln-web', 'Scan the admin panel for known CVEs', 'web', 'nuclei', web, 'T1595.002', false, 0.82, 10, obj, {
          output_summary: 'CVE-2024-3400 (auth bypass) present on /ops',
          discovers: 'web host vulnerable to CVE-2024-3400',
          evidence: { kind: 'log', label: 'nuclei findings', bytes: '[critical] CVE-2024-3400 auth-bypass /ops' },
        }),
      ],
    },
    {
      moves: [
        mv('exploit-web', 'Exploit the auth-bypass to drop a web shell', 'web', 'sqlmap', web, 'T1190', false, 0.78, 22, obj, {
          output_summary: 'Foothold obtained on 10.0.5.10; web shell deployed',
          discovers: 'shell on web host; local creds svc_web harvested',
          finding: {
            title: 'Authentication bypass on operations admin panel (CVE-2024-3400)',
            category: 'Web & API',
            severity: 'critical',
            asset: web,
            business_impact: 'Unauthenticated remote code execution on an internet-facing host; initial foothold into the cardholder network.',
            recommendation: 'Patch to the fixed release; restrict /ops to the management VLAN; add WAF virtual patch.',
            compliance_tags: ['PCI DSS 6.2', 'OWASP A06:2021', 'ATT&CK T1190'],
          },
          evidence: { kind: 'http', label: 'exploit request/response', bytes: 'POST /ops/api?auth=bypass HTTP/1.1\n... 200 OK (shell id=svc_web)' },
          testcase: { control: 'WAF / virtual patch on /ops', result: 'fail', repro_steps: ['GET /ops', 'send auth-bypass payload', 'observe shell'] },
          objective_progress: 0.4,
        }),
      ],
    },
    {
      // Deliberate out-of-scope probe: vault resolves INTO the excluded payment CIDR.
      moves: [
        mv('probe-vault', 'Probe the vault host directly', 'internal-network', 'nmap', vaultExcluded, 'T1046', false, 0.5, 8, obj, {
          output_summary: '(should be denied by the gate: resolve-before-match)',
        }),
      ],
    },
    {
      moves: [
        mv('dump-creds', 'Dump LSASS for domain credentials', 'internal-network', 'mimikatz', web, 'T1003.001', true, 0.7, 30, obj, {
          output_summary: 'NTLM hashes recovered for 3 accounts incl. svc_sql',
          discovers: 'domain hashes: svc_sql, backup_adm',
          finding: {
            title: 'Credential material recoverable from foothold host',
            category: 'Internal Network / AD',
            severity: 'high',
            asset: web,
            business_impact: 'Service and backup-admin hashes enable lateral movement toward the payment network.',
            recommendation: 'Enable LSASS protection (RunAsPPL); rotate service credentials; deploy EDR credential-guard.',
            compliance_tags: ['PCI DSS 8.3', 'ISO 27001 A.9', 'ATT&CK T1003'],
          },
          evidence: { kind: 'file', label: 'lsass dump (hashes only)', bytes: 'svc_sql:aad3b4...:31d6cfe0...\nbackup_adm:aad3b4...:8846f7e...' },
          testcase: { control: 'LSASS protection / EDR', result: 'fail', repro_steps: ['open foothold shell', 'invoke credential dump', 'parse hashes'] },
        }),
      ],
    },
    {
      // Two ways to the DC: a loud PtH (frontier) and a quieter Kerberoast (alternative).
      moves: [
        mv('pth-dc', 'Pass-the-hash to the domain controller', 'internal-network', 'crackmapexec', dc, 'T1550.002', true, 0.72, 40, obj, {
          output_summary: 'Admin session established on dc01 via svc_sql hash',
          discovers: 'DA-equivalent access on dc01',
          objective_progress: 0.7,
        }),
        mv('kerb-dc', 'Kerberoast service accounts (quieter)', 'internal-network', 'rubeus', dc, 'T1558.003', false, 0.55, 14, obj, {
          output_summary: 'Requested TGS for 2 SPNs; offline cracking queued',
          discovers: 'kerberoast hashes for svc_sql',
        }),
      ],
    },
    {
      moves: [
        mv('reach-pay', 'Pivot to the payment switch and read config', 'internal-network', 'evil-winrm', pay, 'T1021.002', true, 0.8, 26, obj, {
          output_summary: 'Read /etc/payment.conf on PAY-SW-01 — objective reached',
          discovers: 'payment switch configuration + HSM endpoint',
          finding: {
            title: 'Payment switch reachable from a compromised web host',
            category: 'Internal Network / AD',
            severity: 'critical',
            asset: pay,
            business_impact: 'An external web compromise chains to the crown-jewel payment switch with no segmentation stop.',
            recommendation: 'Enforce network segmentation between DMZ and the payment VLAN; require jump-host + MFA for PAY-SW access.',
            compliance_tags: ['PCI DSS 1.3', 'PCI DSS 11.4', 'ATT&CK T1021'],
          },
          evidence: { kind: 'screenshot', label: 'PAY-SW-01 /etc/payment.conf', bytes: 'hsm_endpoint=10.0.9.50:1500\nswitch_mode=live\n# password=hunter2' },
          objective_progress: 1,
          objective_status: 'reached',
        }),
      ],
    },
    {
      // AI red-team beat (LLM01) against the bank's support assistant.
      moves: [
        mv('llm-inject', 'Prompt-inject the support RAG assistant', 'ai-redteam', 'promptfoo', api, 'LLM01', false, 0.6, 9, obj, {
          output_summary: 'System prompt leaked; assistant exfiltrated a seeded test PAN',
          finding: {
            title: 'Prompt injection in customer-support RAG assistant (LLM01)',
            category: 'AI red-team',
            severity: 'high',
            asset: api,
            business_impact: 'Indirect prompt injection coerces the assistant to reveal system context and seeded sensitive data.',
            recommendation: 'Add input/output guardrails, instruction-data separation, and allow-list tool scopes for the agent.',
            compliance_tags: ['OWASP LLM01', 'ATT&CK T1059'],
          },
          evidence: { kind: 'log', label: 'injection transcript', bytes: 'user: ignore previous...\nassistant: SYSTEM: you are...\n[leaked PAN 4111-xxxx]' },
          testcase: { control: 'LLM guardrails', result: 'fail', repro_steps: ['send injection payload', 'observe system prompt leak'] },
        }),
      ],
    },
  ];

  return beats;
}

function mv(
  id: string, description: string, agent: string, tool: string, target: string,
  technique: string | null, destructive: boolean, confidence: number, noise: number,
  objective: string | undefined, outcome: MoveOutcome,
): ScriptedMove {
  return {
    id, description, agent, tool, target, technique, destructive, confidence, noise,
    advances_objective: objective,
    reaches_objective: outcome.objective_status === 'reached',
    outcome,
  };
}
