// A small JSON-backed persistent store behind a repository interface.
// Zero native deps (this toolchain's Node is unusual) and keeps the hash-chain /
// append-only semantics in code. Swappable for SQLite later without touching callers.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type {
  Action, AuditEntry, Engagement, Evidence, Finding, ModelCall, Objective,
  RoEPolicy, RunState, SignOff, TestCase, Tool, User, Tenant, ModelProvider,
  DetectionSignal, DetectionAnnotation, AdversaryProfile, ReportComment,
  SiemConnector, ReportSnapshot, Template, ScheduledRun, ReportNarrative, TenantSettings,
} from '@redhawk/shared';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = resolve(__dirname, '../../.data');
const DB_FILE = resolve(DATA_DIR, 'db.json');

export interface Collections {
  tenants: Tenant[];
  users: User[];
  engagements: Engagement[];
  adversary_profiles: AdversaryProfile[];
  objectives: Objective[];
  roe_policies: RoEPolicy[];
  signoffs: SignOff[];
  run_states: RunState[];
  actions: Action[];
  findings: Finding[];
  evidence: Evidence[];
  testcases: TestCase[];
  audit: AuditEntry[];
  model_calls: ModelCall[];
  model_providers: ModelProvider[];
  tools: Tool[];
  // CC-side detection state, co-located for this build (joined by action id).
  detection_signals: DetectionSignal[];
  detection_annotations: DetectionAnnotation[];
  report_comments: ReportComment[];
  siem_connectors: SiemConnector[];
  report_snapshots: ReportSnapshot[];
  templates: Template[];
  scheduled_runs: ScheduledRun[];
  report_narratives: ReportNarrative[];
  tenant_settings: TenantSettings[];
}

function empty(): Collections {
  return {
    tenants: [], users: [], engagements: [], adversary_profiles: [], objectives: [],
    roe_policies: [], signoffs: [], run_states: [], actions: [], findings: [],
    evidence: [], testcases: [], audit: [], model_calls: [], model_providers: [],
    tools: [], detection_signals: [], detection_annotations: [], report_comments: [],
    siem_connectors: [], report_snapshots: [], templates: [],
    scheduled_runs: [], report_narratives: [], tenant_settings: [],
  };
}

class Store {
  private data: Collections = empty();
  private saveTimer: NodeJS.Timeout | null = null;
  private loaded = false;

  load(): void {
    if (this.loaded) return;
    mkdirSync(DATA_DIR, { recursive: true });
    if (existsSync(DB_FILE)) {
      try {
        this.data = { ...empty(), ...JSON.parse(readFileSync(DB_FILE, 'utf8')) };
      } catch {
        this.data = empty();
      }
    }
    this.loaded = true;
  }

  get<K extends keyof Collections>(key: K): Collections[K] {
    this.load();
    return this.data[key];
  }

  /** Replace an entire collection (used by seed). */
  set<K extends keyof Collections>(key: K, value: Collections[K]): void {
    this.load();
    this.data[key] = value;
    this.persist();
  }

  reset(): void {
    this.data = empty();
    this.loaded = true;
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(DB_FILE, JSON.stringify(this.data, null, 2));
  }

  /** Debounced write-through. Append-only collections (audit, evidence) are never rewritten in place by callers. */
  persist(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      try {
        writeFileSync(DB_FILE, JSON.stringify(this.data, null, 2));
      } catch {
        /* best-effort local persistence */
      }
    }, 50);
  }

  /** Immediate flush (used by seed and on shutdown). */
  flush(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(DB_FILE, JSON.stringify(this.data, null, 2));
  }
}

export const store = new Store();

// ---- typed helpers ---------------------------------------------------------

export function all<K extends keyof Collections>(key: K): Collections[K] {
  return store.get(key);
}

export function insert<K extends keyof Collections>(key: K, row: Collections[K][number]): Collections[K][number] {
  const col = store.get(key) as Collections[K][number][];
  col.push(row);
  store.persist();
  return row;
}

export function update<K extends keyof Collections>(
  key: K,
  predicate: (row: Collections[K][number]) => boolean,
  mutate: (row: Collections[K][number]) => void,
): Collections[K][number] | undefined {
  const col = store.get(key) as Collections[K][number][];
  const row = col.find(predicate);
  if (row) {
    mutate(row);
    store.persist();
  }
  return row;
}

/** Remove every row matching the predicate; returns how many were removed. */
export function remove<K extends keyof Collections>(
  key: K,
  predicate: (row: Collections[K][number]) => boolean,
): number {
  const col = store.get(key) as Collections[K][number][];
  let removed = 0;
  for (let i = col.length - 1; i >= 0; i--) {
    if (predicate(col[i]!)) { col.splice(i, 1); removed++; }
  }
  if (removed) store.persist();
  return removed;
}

export function find<K extends keyof Collections>(
  key: K,
  predicate: (row: Collections[K][number]) => boolean,
): Collections[K][number] | undefined {
  return (store.get(key) as Collections[K][number][]).find(predicate);
}

export function filter<K extends keyof Collections>(
  key: K,
  predicate: (row: Collections[K][number]) => boolean,
): Collections[K][number][] {
  return (store.get(key) as Collections[K][number][]).filter(predicate);
}
