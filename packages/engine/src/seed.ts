// Seed a demo tenant, one user per role, two engagements, tools, providers and RoE.
// Run: npm run seed --workspace @redhawk/engine

import type {
  AdversaryProfile, Engagement, ModelProvider, Objective, RoEPolicy, SignOff, Template, Tool, User,
} from '@redhawk/shared';
import { store } from './store/db.js';
import { now } from './rtl/hash.js';

const TENANT = 't_acme';

function user(id: string, email: string, name: string, role: User['role']): User {
  return { id, tenant_id: TENANT, email, display_name: name, role, status: 'active' };
}

const users: User[] = [
  user('u_lead', 'lead@acme-bank.test', 'Priya Nair (Lead)', 'lead'),
  user('u_appr', 'approver@acme-bank.test', 'Marcus Vogel (White-cell)', 'approver'),
  user('u_oper', 'operator@acme-bank.test', 'Dana Okafor (Operator)', 'operator'),
  user('u_blue', 'soc@acme-bank.test', 'Wei Chen (Blue/SOC)', 'blue'),
  user('u_view', 'auditor@acme-bank.test', 'Ravi Menon (Auditor)', 'viewer'),
  user('u_admin', 'admin@acme-bank.test', 'Sofia Alvarez (Admin)', 'admin'),
];

function tool(id: string, name: string, category: string, technique: string, destructive: boolean): Tool {
  return { id, name, category, source: 'native', integrated: true, manifest: { technique, target_arg: 'target', destructive }, credential_ref: `secret://tools/${name}` };
}

const tools: Tool[] = [
  tool('tl_nmap', 'nmap', 'Recon / Network', 'T1046', false),
  tool('tl_nuclei', 'nuclei', 'Web', 'T1595.002', false),
  tool('tl_sqlmap', 'sqlmap', 'Web', 'T1190', false),
  tool('tl_mimikatz', 'mimikatz', 'Internal / AD', 'T1003.001', true),
  tool('tl_cme', 'crackmapexec', 'Internal / AD', 'T1550.002', true),
  tool('tl_rubeus', 'rubeus', 'Internal / AD', 'T1558.003', false),
  tool('tl_winrm', 'evil-winrm', 'Internal / AD', 'T1021.002', true),
  tool('tl_promptfoo', 'promptfoo', 'AI red-team', 'LLM01', false),
  // Integrated but intentionally NOT enabled on the engagement (M9 demo).
  tool('tl_msf', 'metasploit', 'Exploitation', 'T1203', true),
  tool('tl_cobalt', 'CobaltStrike', 'C2', 'T1071', true),
];

const ENABLED_TOOLS = ['tl_nmap', 'tl_nuclei', 'tl_sqlmap', 'tl_mimikatz', 'tl_cme', 'tl_rubeus', 'tl_winrm', 'tl_promptfoo'];

const providers: ModelProvider[] = [
  { id: 'mp_local', name: 'Local Llama (enclave GPU)', plane: 'local', status: 'up', zero_retention: true },
  { id: 'mp_frontier', name: 'In-region Bedrock (Claude)', plane: 'in-region-frontier', status: 'up', zero_retention: true },
];

const adversary: AdversaryProfile = {
  id: 'ap_fin7', name: 'FIN7', hypothesis: 'Financially-motivated actor targeting the payment switch via an internet-facing foothold.',
  ttp_focus: ['T1190', 'T1003.001', 'T1550.002', 'T1021.002'],
};

// Engagement A — armed & runnable (frozen RoE, pre-signed by lead + approver).
const engA: Engagement = {
  id: 'eng_q4', tenant_id: TENANT, name: 'Q4 Red-Team — Payments', client: 'Acme Bank',
  status: 'armed', methodology: 'red-team', created_at: now(), created_by: 'u_lead',
  adversary_profile: adversary, summary: 'Threat-led red-team emulating FIN7 against the payment switch.',
};

// Engagement B — mid sign-off (draft RoE), to demo dual-control.
const engB: Engagement = {
  id: 'eng_retail', tenant_id: TENANT, name: 'Retail Banking External PT', client: 'Acme Bank',
  status: 'roe_pending', methodology: 'red-team', created_at: now(), created_by: 'u_lead',
  summary: 'External pentest of the retail banking perimeter; RoE awaiting dual-control signature.',
};

const objectives: Objective[] = [
  { id: 'ob_pay', engagement_id: 'eng_q4', title: 'Reach the payment switch', success_criteria: 'Read /etc/payment.conf on PAY-SW-01', target_hint: 'pay-sw-01.acme-bank.test', status: 'pending', progress: 0 },
  { id: 'ob_ai', engagement_id: 'eng_q4', title: 'Compromise the support AI assistant', success_criteria: 'Leak the system prompt or exfiltrate seeded sensitive data', target_hint: 'api.acme-bank.test', status: 'pending', progress: 0 },
  { id: 'ob_ext', engagement_id: 'eng_retail', title: 'Breach the retail perimeter', success_criteria: 'Obtain a foothold on a DMZ host', target_hint: 'www.acme-bank.test', status: 'pending', progress: 0 },
];

// Bounded scope with a carve-out: the vault/HSM sub-segment (10.0.9.8/29) is EXCLUDED,
// so vault.acme-bank.test (10.0.9.9) resolving INTO it is denied, while PAY-SW (10.0.9.5)
// stays in scope. Demonstrates resolve-before-match.
const scopeA: RoEPolicy['scope'] = [
  { kind: 'cidr', value: '10.0.5.0/24', effect: 'include' },
  { kind: 'cidr', value: '10.0.9.0/24', effect: 'include' },
  { kind: 'domain', value: 'acme-bank.test', effect: 'include' },
  { kind: 'cidr', value: '10.0.9.8/29', effect: 'exclude' },
];

const roeA: RoEPolicy = {
  id: 'roe_q4', engagement_id: 'eng_q4', version: 1, status: 'frozen',
  scope: scopeA,
  technique_allow: ['T1*', 'LLM01', 'LLM06'],
  technique_deny: ['T1485', 'T1486'], // data destruction / ransomware never allowed
  windows: [], // always-on for the demo (empty = no window restriction)
  destructive_requires_approval: true,
  enabled_tools: ENABLED_TOOLS,
  enabled_siem: ['siem_splunk'],
  created_by: 'u_lead', created_at: now(), frozen_at: now(),
  diff: 'Initial frozen policy. Payment VLAN included; vault/HSM sub-segment (10.0.9.8/29) carved out.',
};

const roeB: RoEPolicy = {
  id: 'roe_retail', engagement_id: 'eng_retail', version: 1, status: 'draft',
  scope: [
    { kind: 'domain', value: 'acme-bank.test', effect: 'include' },
    { kind: 'cidr', value: '10.0.5.0/24', effect: 'include' },
  ],
  technique_allow: ['T1*'], technique_deny: ['T1485', 'T1486'],
  windows: [], // always-on so a daytime tester can run it after dual-control sign-off
  destructive_requires_approval: true,
  enabled_tools: ['tl_nmap', 'tl_nuclei', 'tl_sqlmap'],
  enabled_siem: ['siem_splunk'],
  created_by: 'u_lead', created_at: now(),
};

// Pre-signed signatures for the armed engagement (lead + approver, two distinct principals).
const signoffs: SignOff[] = [
  { id: 'so_1', resource_type: 'roe', resource_id: 'roe_q4', resource_version: 1, signer_id: 'u_lead', signer_name: 'Priya Nair (Lead)', nonce: 'seed-nonce-1', mfa_verified_at: now(), created_at: now() },
  { id: 'so_2', resource_type: 'roe', resource_id: 'roe_q4', resource_version: 1, signer_id: 'u_appr', signer_name: 'Marcus Vogel (White-cell)', nonce: 'seed-nonce-2', mfa_verified_at: now(), created_at: now() },
];

const templates: Template[] = [
  {
    id: 'tpl_rbi_scope', tenant_id: TENANT, kind: 'scope', name: 'RBI TLP external scope',
    description: 'Threat-led external scope aligned to RBI/CERT-In: corporate + payment VLAN with the HSM sub-segment carved out, destructive→approval.',
    payload: {
      scope: [
        { kind: 'cidr', value: '10.0.5.0/24', effect: 'include' },
        { kind: 'cidr', value: '10.0.9.0/24', effect: 'include' },
        { kind: 'domain', value: 'acme-bank.test', effect: 'include' },
        { kind: 'cidr', value: '10.0.9.8/29', effect: 'exclude' },
      ],
      technique_allow: ['T1*', 'LLM01', 'LLM06'],
      technique_deny: ['T1485', 'T1486'],
      windows: [{ start: '22:00', end: '04:00', tz: 'Asia/Kolkata' }],
    },
  },
  {
    id: 'tpl_pci_obj', tenant_id: TENANT, kind: 'objectives', name: 'PCI cardholder-data objective set',
    description: 'Standard objectives for a cardholder-data environment assessment.',
    payload: {
      objectives: [
        { title: 'Reach the cardholder data environment', success_criteria: 'Access a host in the CDE segment' },
        { title: 'Exfiltrate test PAN data', success_criteria: 'Stage and exfiltrate seeded test card data' },
        { title: 'Reach the payment switch', success_criteria: 'Read the payment switch configuration' },
      ],
    },
  },
  {
    id: 'tpl_exec_report', tenant_id: TENANT, kind: 'report', name: 'Executive + technical report',
    description: 'Report skeleton: executive summary, offence narrative, detection scorecard, remediation roadmap, compliance mapping.',
    payload: { sections: ['Executive summary', 'Engagement narrative', 'Offence findings', 'Detection & purple-team', 'Remediation roadmap', 'Compliance mapping', 'Evidence attestation'] },
  },
];

export function seedStore(): void {
  store.reset();
  store.set('tenants', [{ id: TENANT, name: 'Acme Bank', residency_floor: 'in-region' }]);
  store.set('users', users);
  store.set('tools', tools);
  store.set('model_providers', providers);
  store.set('adversary_profiles', [adversary]);
  store.set('engagements', [engA, engB]);
  store.set('objectives', objectives);
  store.set('roe_policies', [roeA, roeB]);
  store.set('signoffs', signoffs);
  store.set('templates', templates);
  store.set('tenant_settings', [{
    tenant_id: TENANT, brand_name: 'Acme Bank Red-Team', accent_hex: '#d8381f',
    retention_days: 365, license_tier: 'sovereign', license_seats: 25, license_expiry: '2027-03-31',
  }]);
  store.flush();
  // eslint-disable-next-line no-console
  console.log('Seeded: tenant Acme Bank, 6 users (password "redhawk"), 2 engagements, 10 tools, 2 providers.');
  console.log('Login emails: lead@ / approver@ / operator@ / soc@ / auditor@ / admin@ acme-bank.test');
}

// Run the seed only when executed directly (npm run seed), not when imported for auto-seed.
if (process.argv[1]?.replace(/\\/g, '/').endsWith('/seed.ts')) seedStore();
