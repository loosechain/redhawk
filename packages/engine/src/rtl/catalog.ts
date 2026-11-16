// M9 — tool catalog. Two-level: a tool is INTEGRATED at admin level in the registry
// (credential stored by reference, never inline) and ENABLED for an engagement only by
// being listed in that engagement's signed RoE.

import { nanoid } from 'nanoid';
import type { Tool } from '@redhawk/shared';
import { all, find, insert, update } from '../store/db.js';

export function listTools(): Tool[] {
  return all('tools');
}

export function getTool(id: string): Tool | undefined {
  return find('tools', (t) => t.id === id);
}

export function getToolByName(name: string): Tool | undefined {
  return find('tools', (t) => t.name.toLowerCase() === name.toLowerCase());
}

export function registerTool(input: Omit<Tool, 'id' | 'integrated'> & { integrated?: boolean }): Tool {
  const row: Tool = { id: nanoid(10), integrated: input.integrated ?? true, ...input };
  return insert('tools', row);
}

export function disableTool(id: string): Tool | undefined {
  return update('tools', (t) => t.id === id, (t) => { t.integrated = false; });
}
