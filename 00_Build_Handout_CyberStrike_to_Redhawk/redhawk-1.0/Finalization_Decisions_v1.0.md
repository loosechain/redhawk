# Redhawk PRD Finalization — Decisions & Resolved Open Items

**Version 1.0 · 16 Nov 2026 · Internal, for the engineering team**

This log records every change made in finalizing the Redhawk PRDs from **v0.1 (14 Nov 2026)** to **v1.0
(16 Nov 2026)**. It is the audit trail for the finalized `Redhawk_Engine_PRD_v1.0` and
`Redhawk_CommandCenter_PRD_v1.0`. The v0.1 source documents under `../redhawk-0.1/` are left unchanged.

Finalization is a **consistency, reconciliation, and lock** pass, not a scope change. The
`05_Whole_Product_Feature_Matrix` §6 already declared the feature set restored and complete; v1.0 confirms
that set, removes cross-document drift, resolves the loose "open items" with stated defaults, and bumps the
version. No capability was added or removed.

---

## 1. Engine API reconciliation (cross-document drift)

The Engine PRD §4 defines the canonical API surface. The Command Center PRD referenced three endpoints that
drifted from it. Resolved as follows; both finalized PRDs now use the canonical names.

| # | v0.1 drift | Canonical v1.0 | Rationale |
|---|---|---|---|
| API-1 | Engine: `GET /roe/policy`; CC: `GET /roe/active` | **`GET /roe/policy`** | One name. Returns the frozen active policy with version and diff. |
| API-2 | Engine: `GET /roe/audit`, `GET /roe/audit/export`; CC: `GET /audit/export` | **`GET /audit`, `GET /audit/export`** | The audit log spans all governed decisions (gate verdicts, sign-offs, model calls, CC detection-config/annotation events), not only RoE. The `/roe/` prefix was too narrow; dropped. |
| API-3 | CC: `GET /dashboard?role=`, `GET /engagement/:id/dashboard` presented as engine `Source:` | **CC-side aggregation** (not Engine API) | The engine is offence-only and exposes no dashboard. The CC composes dashboards from engine primitives (`GET /engagement`, `GET /findings`, `GET /run/actions`, `GET /engagement/:id/opsec`) joined to CC-side detection/MTTD/retest state. |
| API-4 | Engine: untyped "objective status" | **`POST /engagement/:id/objective`** (create/edit), **`GET /engagement/:id/objectives`** (list + status) | Pins the objective read path the CC Objectives and wizard screens consume. |
| API-5 | CC-only `POST /ingest/siem`, `POST /tickets` | Unchanged — explicitly **CC-side only** | Reaffirmed: the engine never connects to a SIEM or a ticketing system. |

**Invariant locked:** every `Source:` on a Command Center screen resolves either to a canonical Engine API
endpoint in Engine PRD §4, or to an explicitly CC-side endpoint/aggregation. No orphan endpoints.

---

## 2. RBAC reconciliation (single source of truth)

`07_RBAC_Developer_Spec` §4 (role→permission config) is authoritative. PRD screen notes that disagreed are
corrected to match it.

| # | v0.1 drift | Canonical v1.0 | Rationale |
|---|---|---|---|
| RBAC-1 | CC §3 Report screen: "Role: Lead/Viewer" for generate/export | **Generate/export = Lead + Operator; read = all; QA comment = any role per matrix** | The access matrix (02 §1 and 07 §5) gives Viewer no write on reports. "Viewer" conflated read with generate. Viewer is read-only. |
| RBAC-2 | Detection annotation: 02 matrix gives Lead+Blue write; 07 §5 shows Lead read-only | **Annotation (seen/triaged/response) = Blue/SOC + Lead only** | `read_detection` is read-only by itself; bundling annotation into it would wrongly grant Operator/Viewer write. Annotation is restricted to Blue/SOC (core job) and Lead (oversight). 07's `read_detection` description reworded to separate read from annotate. |
| RBAC-3 | Admin detection read | Unchanged — **admin has no detection read** | Consistent in both v0.1 docs; kept. |
| RBAC-4 | HALT availability | Unchanged — **any `sign_roe` holder (Lead + Approver)** | Consistent; kept. A run can always be stopped by an authorised person. |

---

## 3. Resolved open items — UI Specification §12

Each resolved with a sensible default; recorded here and folded into the finalized CC PRD and UI references.

| # | Open item | Default chosen |
|---|---|---|
| UI-1 | Which bank roles may read the Engine console + RTL overlay? | **Operator/Lead (Redhawk delivery) only.** Bank auditors read governed records via CC screens (audit log, evidence, test-cases), not the raw console. A per-bank read-only console grant for Viewer/Auditor is a future toggle, off by default. |
| UI-2 | Hindi coverage for engine-derived strings | **UI chrome + bank-authored content localised EN/HI.** Engine-canonical tokens — tool names, ATT&CK technique ids, CVE ids, hashes — stay canonical and untranslated. |
| UI-3 | Token mapping vs the bank's brand guide | **Redhawk warm-red bank theme is the default token set.** Exact palette match is a per-bank deployment step. Semantic state colours (success/warning/danger) are never rebranded. |
| UI-4 | Live Run inline console vs separate screen | **Live Run shows the reduced, reused action stream inline; the full Engine console is a separate linked screen** (matches the prototype). |

---

## 4. Resolved open items — RBAC Developer Spec §12

| # | Open item | Default chosen |
|---|---|---|
| RB-1 | IdP group → role mapping format | **One IdP group per Redhawk role** (SAML/OIDC group claim); exactly one role per principal. Attribute-based mapping is a future option. |
| RB-2 | MFA step-up mechanism | **IdP re-authentication (OIDC step-up / `acr`) is primary**; platform-side WebAuthn or TOTP is the fallback where the IdP cannot step up. |
| RB-3 | Service-account model for scheduled engagements | **A non-interactive scheduler service principal with a bounded role (`run` + `set_obj` only, never `sign_roe`/`approve`).** It is always subject to a pre-signed, bounded, in-window RoE; a scheduled run can never arm its own scope — dual-control human sign-off is required before it proceeds. |
| RB-4 | Session lifetime + step-up validity window | **Session: 8h idle / 12h absolute. Sign/approve step-up MFA: single action, 5-minute freshness window, single-use nonce** (ties to replay protection). |

---

## 5. Other finalization touches

- **Version/date:** all finalized files are **v1.0 · 16 Nov 2026**, with a "Changes from v0.1" note pointing
  here.
- **Restored features reaffirmed, not re-added.** The evidentiary spine (E16 tamper-evident evidence, E17
  test-case register with repro steps), the attack-path planner (E4), gate-at-invocation (E22), the
  execution plane (E25), and the engine-hardening layer (E6 resolve-before-match, E10 replay-protected
  sign-offs, E11 bounded-scope guard, E19 verified redaction egress, E20 fallback + non-AI degrade, E26
  error envelope, E27 optimistic concurrency) are already present in the v0.1 Engine PRD (M1–M9). v1.0
  confirms them; it does not duplicate the scope.
- **Methodology profile.** A one-line note is added to Engine PRD M2: the engine supports pluggable
  methodology profiles (pentest vs red-team); **red-team is the bank default** (Feature Matrix E2).
- **Out of scope unchanged.** F19 — DDoS against production, physical POS/PED tampering, and live vishing —
  remains explicitly out of scope (human-led), named only so the engagement boundary is complete.
- **Naming boundary unchanged.** "CyberStrike", "Redhawk", "RTL", and the module names M1–M9 are internal;
  nothing bank-facing uses them. The bank sees "the engine" and "the Command Center" only.

---

## 6. What was NOT changed

- No new module, endpoint, screen, role, or permission was invented.
- The engine/Command Center boundary is untouched: the engine owns offence and emits the action log +
  evidence; detection (SIEM/EDR correlation, the purple-team scorecard) stays a Command Center feature.
- The phased backlog in CC PRD §8 (Template Library instantiation, external client portal, Scheduler depth)
  remains deliberately deferred, not cut.
- The diagrams are unchanged; the finalized PRDs reference the existing images under
  `../redhawk-0.1/redhawk/diagrams/`.
