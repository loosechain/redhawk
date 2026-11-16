// Engine API server. Fastify + WebSocket. Tenant-scoped, RBAC-guarded, non-leaking.

import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import type { StreamFrame } from '@redhawk/shared';
import { store } from './store/db.js';
import { seedStore } from './seed.js';
import { registerRoutes } from './api/routes.js';
import { principalFromToken } from './context.js';
import { hasPermission } from './rtl/rbac.js';
import { getRunState, getAttackPath, actionsFor, subscribe } from './run/engine.js';

const PORT = Number(process.env.PORT ?? 8787);

async function main(): Promise<void> {
  store.load();
  // Auto-seed on first boot so `npm run dev` works without a separate seed step.
  if (store.get('users').length === 0) {
    console.log('Empty store — auto-seeding demo data…');
    seedStore();
  }
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' }, genReqId: () => Math.random().toString(36).slice(2, 10) });

  await app.register(cors, { origin: true, credentials: true });
  await app.register(websocket);

  await registerRoutes(app);

  // WS /run/stream — token + engagement via query (browsers can't set WS headers).
  app.get('/v1/run/stream', { websocket: true }, (socket, req) => {
    const query = req.query as { engagement?: string; token?: string };
    const principal = principalFromToken(query.token);
    const engagementId = query.engagement ?? '';
    if (!principal || !hasPermission(principal, 'read_report')) {
      socket.close(4401, 'unauthorized');
      return;
    }
    const send = (frame: StreamFrame) => {
      try { socket.send(JSON.stringify(frame)); } catch { /* closed */ }
    };
    // Initial snapshot.
    const state = getRunState(engagementId);
    if (state) send({ type: 'runstate', state });
    for (const a of actionsFor(engagementId)) send({ type: 'action', action: a });
    const path = getAttackPath(engagementId);
    if (path?.frontier) send({ type: 'runstate', state: getRunState(engagementId)! });
    const unsub = subscribe(engagementId, send);
    socket.on('close', () => unsub());
  });

  await app.listen({ port: PORT, host: '0.0.0.0' });
  app.log.info(`Redhawk Engine API on http://localhost:${PORT}/v1  (demo password: "redhawk")`);
}

main().catch((err) => {
  console.error('engine failed to start:', err);
  process.exit(1);
});
