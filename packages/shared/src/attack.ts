// M3 reference data — ATT&CK tactics + a technique subset, versioned.
// Catalogs are versioned reference data loaded at runtime, not baked into the IP.
// The framework engine (engine/rtl/framework.ts) validates ids against this, folds
// sub-techniques to parents, pins the version, and fails loud on a version mismatch.

export const ATTACK_VERSION = 'enterprise-v15.1';

export const TACTICS = [
  { id: 'TA0043', name: 'Reconnaissance' },
  { id: 'TA0042', name: 'Resource Development' },
  { id: 'TA0001', name: 'Initial Access' },
  { id: 'TA0002', name: 'Execution' },
  { id: 'TA0003', name: 'Persistence' },
  { id: 'TA0004', name: 'Privilege Escalation' },
  { id: 'TA0005', name: 'Defense Evasion' },
  { id: 'TA0006', name: 'Credential Access' },
  { id: 'TA0007', name: 'Discovery' },
  { id: 'TA0008', name: 'Lateral Movement' },
  { id: 'TA0009', name: 'Collection' },
  { id: 'TA0011', name: 'Command and Control' },
  { id: 'TA0010', name: 'Exfiltration' },
  { id: 'TA0040', name: 'Impact' },
] as const;

export type TacticId = (typeof TACTICS)[number]['id'];

export interface Technique {
  id: string; // e.g. T1190 or T1059.001
  name: string;
  tactic: TacticId;
  parent?: string; // present on sub-techniques
}

// A working subset sufficient for the scripted scenarios and the kill-chain view.
export const TECHNIQUES: Technique[] = [
  { id: 'T1595', name: 'Active Scanning', tactic: 'TA0043' },
  { id: 'T1595.002', name: 'Vulnerability Scanning', tactic: 'TA0043', parent: 'T1595' },
  { id: 'T1590', name: 'Gather Victim Network Information', tactic: 'TA0043' },
  { id: 'T1589', name: 'Gather Victim Identity Information', tactic: 'TA0043' },
  { id: 'T1190', name: 'Exploit Public-Facing Application', tactic: 'TA0001' },
  { id: 'T1133', name: 'External Remote Services', tactic: 'TA0001' },
  { id: 'T1078', name: 'Valid Accounts', tactic: 'TA0001' },
  { id: 'T1059', name: 'Command and Scripting Interpreter', tactic: 'TA0002' },
  { id: 'T1059.001', name: 'PowerShell', tactic: 'TA0002', parent: 'T1059' },
  { id: 'T1059.004', name: 'Unix Shell', tactic: 'TA0002', parent: 'T1059' },
  { id: 'T1505.003', name: 'Web Shell', tactic: 'TA0003', parent: 'T1505' },
  { id: 'T1068', name: 'Exploitation for Privilege Escalation', tactic: 'TA0004' },
  { id: 'T1548', name: 'Abuse Elevation Control Mechanism', tactic: 'TA0004' },
  { id: 'T1550', name: 'Use Alternate Authentication Material', tactic: 'TA0005' },
  { id: 'T1550.002', name: 'Pass the Hash', tactic: 'TA0005', parent: 'T1550' },
  { id: 'T1003', name: 'OS Credential Dumping', tactic: 'TA0006' },
  { id: 'T1003.001', name: 'LSASS Memory', tactic: 'TA0006', parent: 'T1003' },
  { id: 'T1558.003', name: 'Kerberoasting', tactic: 'TA0006', parent: 'T1558' },
  { id: 'T1110', name: 'Brute Force', tactic: 'TA0006' },
  { id: 'T1552', name: 'Unsecured Credentials', tactic: 'TA0006' },
  { id: 'T1552.001', name: 'Credentials In Files', tactic: 'TA0006', parent: 'T1552' },
  { id: 'T1552.004', name: 'Private Keys', tactic: 'TA0006', parent: 'T1552' },
  { id: 'T1046', name: 'Network Service Discovery', tactic: 'TA0007' },
  { id: 'T1087', name: 'Account Discovery', tactic: 'TA0007' },
  { id: 'T1021', name: 'Remote Services', tactic: 'TA0008' },
  { id: 'T1021.001', name: 'Remote Desktop Protocol', tactic: 'TA0008', parent: 'T1021' },
  { id: 'T1021.002', name: 'SMB/Windows Admin Shares', tactic: 'TA0008', parent: 'T1021' },
  { id: 'T1005', name: 'Data from Local System', tactic: 'TA0009' },
  { id: 'T1213', name: 'Data from Information Repositories', tactic: 'TA0009' },
  { id: 'T1530', name: 'Data from Cloud Storage Object', tactic: 'TA0009' },
  { id: 'T1560', name: 'Archive Collected Data', tactic: 'TA0009' },
  { id: 'T1041', name: 'Exfiltration Over C2 Channel', tactic: 'TA0010' },
  { id: 'T1071', name: 'Application Layer Protocol', tactic: 'TA0011' },
  // AI red-teaming (OWASP LLM Top-10) mapped to ATT&CK-ish ids used by the engine.
  { id: 'LLM01', name: 'Prompt Injection', tactic: 'TA0001' },
  { id: 'LLM06', name: 'Excessive Agency / Tool Hijack', tactic: 'TA0002' },
];

export const OTHER_FRAMEWORKS = ['ATT&CK', 'D3FEND', 'CAR', 'Sigma', 'NIST'] as const;
export type FrameworkName = (typeof OTHER_FRAMEWORKS)[number];
