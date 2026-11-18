# Redhawk — First Full Functional Audit

**Date:** 2026-11-18 · **Build:** branch `redhawk-platform-scaffold` · **Method:** 12-station role-by-role live walkthrough (co-driven) + two PRD-coverage code audits (Engine PRD v1.0, Command Center PRD v1.0) + one **real** CyberStrike live-fire run against `brokencrystals.com`.

---

## 1. Verdict

**The product is impressively complete and its governance spine is real.** Every PRD screen exists and routes; the hard gate, dual-control RoE, evidence hash-chain, and RBAC are genuinely enforced server-side (not UI theatre); and a real CyberStrike engagement now flows end-to-end through the governance with tamper-evident evidence.

The gaps fall into three buckets: a short list of **correctness/integrity bugs** (most found during the live run), a **completeness layer** a bank's due-diligence will probe (compliance matrix, residency tighten-only, retention enforcement, i18n), and a **deliberately phased backlog** (external portal auth, K8s execution plane, real SSO/SIEM). None of the bugs are architectural — they're wiring gaps on a sound design.

**One-line answer to "do we have everything in the PRD?":** The *framework* for everything is there and the spine works; about a dozen named PRD behaviors are thinned, dead-coded, or not wired, and ~6 are correctness bugs worth fixing before calling it audit-ready.

---

## 2. What was verified working (the wins)

- **Evidence tamper-evidence (E16/C18) — PROVEN LIVE.** Was silently broken for real findings this morning; after the fix, the real run sealed **4 artifacts** (SHA-256 + chain hash + manifest `3134c3a1…`), and Verify returns **"chain intact (4 links)."**
- **RBAC server-enforced (M8).** As a Viewer hitting the API directly, sign / activate / run / annotate all returned **`403 rbac_denied`**; reads returned 200. No privilege escalation found.
- **Dual-control sign-off (M8).** Two *distinct* signers (Lead + Approver), each a single-use nonce, freeze→armed, immutable frozen policy. Separation of duties holds (same person can't sign twice; operator can't approve own action).
- **The hard gate on real data (M1/M9).** The live run **denied a genuinely out-of-scope asset** CyberStrike discovered (`neuralegion-open-bucket.s3.amazonaws.com` → "no include rule matched") and **denied non-enabled tools** (mimikatz/crackmapexec/evil-winrm/promptfoo → "integrated but not enabled"). Resolve-before-match + two-level tool enablement working on real findings.
- **OPSEC governor, attack-path planner** (weight = conf × (1−cost)), ATT&CK tagging, deterministic UTC report, all 25 CC screens present and routed.

## 3. Beyond-PRD (build exceeds spec)

- Real **CyberStrike WSL bridge** with live-fire orchestration, async non-blocking scan, 22-tool health probe, OAuth/credential-store detection.
- Full **CC detection suite co-located in the engine** (scorecard/MTTD/response-time/SIEM CRUD) for a single runnable backend.
- Model-provider **up/degraded/down toggle** to demo M7 fail-closed fallback; reset/reseed; engagement lifecycle stepper; template capture; session management (8h/12h).

---

## 4. Consolidated backlog (ranked)

### MUST-FIX — correctness / integrity
1. **Scripted scenario bleeds into a real run.** The live CyberStrike engagement also emitted 8 scripted `acme-bank.test` moves (nmap/mimikatz/… on fake hosts), all correctly denied but **should not appear at all**. Composition issue in `offence/source.ts:buildScenarioAsync` (scripted baseline not fully replaced by CyberStrike beats).
2. **Test-case register has no "fail" cases for real findings.** Reached-and-missed findings should each produce a `fail` test case tied to the finding + evidence; `offence/cyberstrike.ts:mapFindingToMove` emits a finding but **no test case**, so the most audit-relevant rows are absent.
3. **Residency floor is not tighten-only (M7).** `routes.ts POST /model/policy` sets any floor with no tighten check; a core sovereignty invariant is unenforced.
4. **Retention/purge not implemented.** `POST /evidence/purge` is declared in `shared/api.ts` + wired in Settings UI but **has no engine route**; `retention_days` never enforced.
5. **ATT&CK tactic mis-bucketing (scorecard).** `T1552.001/.004` (Credential Access) and `T1213` (Collection) are all filed under **Execution** — wrong tactic in the coverage matrix and report.
6. **`denied_count` metric wrong.** Live run reported `denied_count: 1` while **9** actions were denied — the DENIED tile under-reports.
7. **No optimistic concurrency / 409.** JSON store has no versioned CAS/uniqueness; RoE version is assigned by row-count (race-prone).

### SHOULD-FIX — completeness a bank will probe
8. **Report deliverable fields:** roadmap **owner** hardcoded "unassigned" + **no target-date**; **no dedicated compliance-mapping matrix** (PCI/ISO/OWASP — only per-finding ATT&CK tags); **RoE-attestation block not assembled** by the engine; QA "change-track" is only a resolve toggle.
9. **Nav over-exposure.** Viewer/Blue see Scope&RoE / Objectives / Live Run links for actions they can't take (actions are gated server-side, so UX not security).
10. **`GET /roe/policy` omits the diff** (`RoEPolicy.diff` never computed) — no version-to-version change view for change control.
11. **Framework validation is dead code.** `assertVersion`/`isValidTechnique`/`FrameworkVersionError` exist but are never called; D3FEND/CAR/Sigma/NIST is a name list only.
12. **OPSEC profile not selectable** — `initOpsec('balanced')` hardcoded; can't pick low-and-slow vs loud at runtime.
13. **Admin CRUD gaps:** no custom-role builder (roles are a fixed enum), tool catalog is read-only (engine supports register/disable/test), wizard missing the SIEM/EDR-enable + schedule steps.
14. **i18n / Hindi — missing entirely** (NFR + UI-spec language switch; 0 hits for locale/i18n).
15. **No differential/canary confirmation** — findings set `confirmed` directly, without the evidence-based confirmation the PRD calls for.
16. **Dashboard depth** — role-aware but not sliceable (no time/severity/tactic slicers), no trends, approvals count hardcoded 0.
17. **Adversary `ttp_focus` / methodology profile not consumed by the planner** — recorded but no behavioral effect.
18. **Step-up not role-scoped** (`POST /auth/stepup` issues a nonce to any role; harmless today since sign/approve stay gated — defense-in-depth).
19. **No-persistence cleanup phase absent** (A4 "closure leaves no persistence" can't be demonstrated).

### PHASED — deliberately deferred (not gaps)
External client portal with scoped auth · Template Library deep instantiation · Scheduler depth · K8s execution plane · real SSO/SAML/OIDC · live SIEM/EDR correlation data.

---

## 5. Station-by-station notes

| # | Station (role) | Result | Key notes |
|---|---|---|---|
| 0 | Login / roles | ✅ | 6 roles, local accounts (SSO stubbed, honest) |
| 1 | Admin | ✅ + gaps | RBAC matrix server-enforced, SoD correct; custom-roles/tool-catalog/retention-purge gaps |
| 2 | Lead (engagement + RoE) | ✅ + gaps | Rich RoE builder; wizard missing SIEM/schedule steps; adversary/methodology inert; diff not computed |
| 3 | Dual-control sign-off | ✅ PASS | 2 distinct nonce-stamped signers → freeze → armed |
| 4 | Live Run (REAL) | ✅ + 2 bugs | Evidence fix proven; gate denied real out-of-scope + non-enabled tools; scripted-bleed + denied_count bugs |
| 5 | Blue/SOC detection | ✅ + bug | Scorecard + annotation work; ATT&CK tactic mis-bucketing |
| 6 | Findings | ✅ | Both views, real detail + linked evidence, status lifecycle |
| 7 | Evidence chain | ✅ PASS | 4 artifacts, "chain intact (4 links)" — the headline win |
| 8 | Test-cases | ✅ + bug | Blocked cases work; no "fail" cases for real findings |
| 9 | Report | ✅ + gaps | Assembles findings, cites real manifest; owner/date, compliance matrix, attestation gaps |
| 10 | Retest | ✅ | Spec-complete, finding-ID-keyed revalidation |
| 11 | Viewer + RBAC negatives | ✅ PASS | Server 403 on sign/activate/run/annotate; nav over-exposure + unscoped step-up |
| 12 | Client portal | ✅ + gap | Read-only white-label external view; needs scoped external auth (phased) |

---

## 6. Open questions for you (feedback captured during the walk)
- Does the RBAC matrix match how your bank actually divides these duties?
- Are custom-role definition and a writable tool catalog must-fix for v1, or accept as phased?
- Priority order for the MUST-FIX bugs above — fix the scripted-bleed + test-case-fail + evidence/retention items first?
- Is Hindi i18n in-scope for the first bank deployment, or deployment-time?
