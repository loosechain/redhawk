// M3 — ATT&CK / framework engine. Validates ids against a versioned catalog, folds
// sub-techniques to parents, pins the version, and fails loud on a version mismatch.

import { ATTACK_VERSION, TACTICS, TECHNIQUES, type Technique } from '@redhawk/shared';

const byId = new Map<string, Technique>(TECHNIQUES.map((t) => [t.id, t]));
const tacticName = new Map<string, string>(TACTICS.map((t) => [t.id, t.name]));

export class FrameworkVersionError extends Error {
  constructor(expected: string, got: string) {
    super(`ATT&CK framework version mismatch: expected ${expected}, got ${got}`);
    this.name = 'FrameworkVersionError';
  }
}

export function assertVersion(version: string): void {
  if (version !== ATTACK_VERSION) throw new FrameworkVersionError(ATTACK_VERSION, version);
}

export function isValidTechnique(id: string): boolean {
  return byId.has(id);
}

/** Fold a sub-technique id (T1059.001) to its parent (T1059). */
export function foldToParent(id: string): string {
  const t = byId.get(id);
  return t?.parent ?? id;
}

export function tacticFor(id: string): string {
  const t = byId.get(id);
  return t ? t.tactic : 'TA0002';
}

export function describe(id: string): { id: string; name: string; tactic: string; tacticName: string } {
  const t = byId.get(id);
  const tactic = t ? t.tactic : 'TA0002';
  return { id, name: t?.name ?? id, tactic, tacticName: tacticName.get(tactic) ?? tactic };
}

export const FRAMEWORK_VERSION = ATTACK_VERSION;
