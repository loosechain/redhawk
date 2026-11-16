# Redhawk

Redhawk = **CyberStrike** (the offensive engine) + the **Red-Team Layer (RTL, M1–M9)** behind **one Engine API**,
operated by the source-visible, bank-owned **Command Center**.

> The engine owns offence and emits an ATT&CK-tagged action log plus tamper-evident evidence through its API.
> The Command Center drives the engagement lifecycle, does the blue-team detection correlation, and assembles
> the deliverable. The engine never connects to the SIEM.

This repo builds the parts we own: the **RTL**, the **Engine API**, and the **Command Center**. The actual
exploitation of live targets (CyberStrike's offensive core) is **not** in this repo; a **scripted offence**
stands in for it behind M9's adapter seam, emitting realistic actions through the *real* gate, evidence spine,
and governance. Drop in real CyberStrike later and it replaces the scripted source — nothing else changes.

See the handout and PRDs under [`00_Build_Handout_CyberStrike_to_Redhawk/`](00_Build_Handout_CyberStrike_to_Redhawk).

## Layout

```
packages/
  shared/           # @redhawk/shared — domain types, RBAC matrix, ATT&CK data. Imported by BOTH sides.
  engine/           # @redhawk/engine — Fastify API + RTL cores (M1–M9) + scripted offence + persistent store.
  command-center/   # @redhawk/command-center — React + TypeScript + Vite app.
```

## The RTL modules (engine)

| Module | What it does | Core(s) |
|---|---|---|
| M1 | Signed RoE hard gate; resolve-before-match; terminal deny | `rtl/gate.ts`, `rtl/scope.ts` |
| M2 | Objective engine + attack-path planner | `rtl/planner.ts` |
| M3 | ATT&CK / framework engine (versioned, fail-loud) | `rtl/framework.ts` |
| M4 | OPSEC governor (noise budget, pacing) | `rtl/opsec.ts` |
| M5 | Action log + tamper-evident evidence (hash chain) + test-cases | `rtl/evidence.ts` |
| M6 | Deterministic offence reporting | `rtl/report.ts` |
| M7 | Residency / model routing + verified redaction + fallback | `rtl/model.ts` |
| M8 | RBAC + dual-control sign-off (nonce, step-up) + audit | `rtl/rbac.ts`, `rtl/signoff.ts`, `rtl/audit.ts` |
| M9 | Tool gate-at-invocation + two-level tool catalog | `rtl/invocation.ts`, `rtl/catalog.ts` |

## Running

```bash
npm install
npm run dev       # engine on :8787 (auto-seeds on first boot), Command Center on :5173
```

Open **http://localhost:5173** and sign in with any seeded account (password `redhawk`) — the login
screen offers one-click sign-in per role. `npm run seed` re-seeds a clean demo state; Admin →
Retention & branding → **Reset demo data** does the same from the UI.

**→ See [`TESTING.md`](TESTING.md) for a hands-on walkthrough of every governance flow.**

Auth: local login over seeded users (no SSO/AD in this build). RBAC, dual-control, nonce replay-protection
and step-up are **real**; the step-up "MFA" is a simulated confirm and the IdP/OIDC seam is left clean.

## Status

Phase 0–1 scaffold: contract + store + governance spine (M1, M5, M8) wired end to end, with the remaining
modules and screens built out breadth-first. Tracks the phased plan in `04_Architecture_Paper` §8.
