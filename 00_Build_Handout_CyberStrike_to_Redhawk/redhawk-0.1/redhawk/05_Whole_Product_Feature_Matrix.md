# Redhawk Whole-Product Feature Matrix

**Version 0.1 · 14 Nov 2026**

**Purpose.** Answer one question honestly: does the whole product (Engine + Command Center) entail every
feature a bank expects? This matrix inventories every feature from the comprehensive earlier work (the
`redhawk-handover` `ENGINE_PRD` and `COMMAND_CENTER_SPEC`, and the 28 tested decision cores in
`cyberstrike-red`), and checks each against the current PRDs (`01_Engine_PRD`, `02_CommandCenter_PRD`,
`04_Architecture_Paper`) and the prototype (`03_CommandCenter_Prototype`).

**Why this exists.** The current PRDs were rewritten lean, grounded only on the Technical Response, the bank
RFP, and CyberStrike. That rewrite narrowed the feature set below what the earlier handover specified and
what a bank expects. The earlier code was set aside (untested clean-room rework), but the requirements it
encoded are valid and should not be lost. This matrix is the source of truth to restore from.

**Legend.** Covered = specified and shown. Thin = mentioned but under-specified or partial. Missing = not
present. Component = Engine (closed, licensed) or CC (source-visible, bank-owned).

---

## 1. The whole-product shape (five planes)

The earlier `ENGINE_PRD` frames the product as five planes. The current architecture paper covers three
well and under-specifies two.

| Plane | What it is | Current coverage |
|---|---|---|
| Command Center (bank-owned) | UI, config, users, dashboards, bank-owned records | Covered (02, prototype) |
| Engine API | coarse, versioned, RBAC-guarded, non-leaking contract | Covered (01 §4) |
| Engine (closed IP) | all judgement: methodology, gate, correlation note, routing, report | Covered (01) |
| Model plane | local GPU + frontier via in-region Bedrock, fallback, non-AI degrade | Thin (fallback / non-AI degrade not specified) |
| **Execution plane** | Kali / Cobalt Strike tool-runners on Kubernetes, via Bolt/MCP | **Missing** (named only as "remote servers") |

**Action:** add the execution plane and the model-plane fallback path to `04_Architecture_Paper` so the
five-plane shape is explicit.

---

## 2. Engine feature matrix

Source: `redhawk-handover/ENGINE_PRD.md` §4, cross-referenced to the 28 cores.

| # | Feature | Core reference | Component | Current status | Action |
|---|---|---|---|---|---|
| E1 | Offensive core (recon → exploit → privesc → lateral → objective), modality breadth | CyberStrike | Engine | Covered (01 §2.1) | keep |
| E2 | Pluggable methodology profiles (pentest vs red team) | `profile`, `phase` | Engine | **Missing** (01 assumes red-team only) | add profile switch to 01 §2 |
| E3 | Objective engine (success criteria + lifecycle) | `objective-core` | Engine | Covered (01 M2) | keep |
| E4 | **Attack-path planner** (optimal next step, weight = confidence × (1 − cost), cost carries OPSEC) | `attackpath-core` | Engine | **Missing** (01 has no planner; a kill chain is mentioned, not a planner) | add E4 to 01; expose `GET /attackpath` |
| E5 | Signed RoE hard gate: deny-by-default, fail-closed, scope (CIDR/host/domain), technique globs, windows, destructive→approval | `roe-core`, `safety-gate` | Engine | Covered (01 M1) | keep |
| E6 | **Resolve-before-match** (scope matched against the target's resolved IPs, not just its name) | `scope-resolve-core` | Engine | **Missing** | add to 01 M1 (security-critical: blocks DNS-rebinding scope bypass) |
| E7 | Technique fail-closed (an action with no declared ATT&CK technique under a restricted engagement is denied) | `roe-core` | Engine | Thin (01 implies, not explicit) | state explicitly in 01 M1 |
| E8 | Terminal deny (a denial halts the agent, never retried) | `gate-core` | Engine | Thin | state in 01 M1 |
| E9 | RBAC capability matrix + separation of duties | `rbac-core` | Engine + CC | Covered (01 M1, 02 §1) | keep |
| E10 | Dual-control activation by two distinct, **verified, replay-protected (nonce), scope-bound** sign-offs | `signoff-core` | Engine | Thin (dual-control yes; replay-protection + verified identity no) | add nonce/replay + verified-principal to 01 M1 |
| E11 | Bounded-scope guard (a frozen policy may not declare an empty or catch-all target set) | `policy-guard` | Engine | **Missing** | add to 01 M1 |
| E12 | Detection / response correlation (prevented/detected/missed, MTTD, coverage, per-technique gaps) | `detection-core` | **CC** (by our decision) | Covered (02 §2) | keep (engine emits action log; CC correlates) |
| E13 | OPSEC governor (pacing, jitter, noise budget, quiet-path selection, rate throttle) | `opsec-core` | Engine | Covered (01 M4) | keep |
| E14 | Framework engine (ATT&CK/D3FEND/CAR/Sigma/NIST ids + validation + sub↔parent folding + PINNED version + fail-loud loader) | `framework-core`, `framework` | Engine | Thin (ATT&CK yes; the multi-framework id/version engine no) | add framework engine to 01 |
| E15 | Deterministic, reproducible report model (severity = impact × detection; UTC; same facts → identical output) | `report-core`, `report-render` | Engine | Thin (01 M6 has risk-rated findings; determinism/reproducibility not stated) | state reproducibility in 01 M6 |
| E16 | **Tamper-evident evidence** (every artifact SHA-256 hashed at capture, sealed into a hash chain; report cites one manifest hash; any edit/reorder/delete breaks verification) | `evidence-core` | Engine (+ CC verify UI) | **Thin → effectively Missing** (01 says "evidence custody", not tamper-evident/hash-chain/manifest) | add E16 to 01 M5/M6; add verify/manifest to 02 |
| E17 | **Test-case register** (pass/fail/blocked control efficacy from objective × detection; **repro steps + evidence per case**) | `testcase-core` | Engine (+ CC screen) | **Missing** (this was the first stated requirement: "test cases, pass/failed, evidences, steps to reproduce") | add E17 to 01 and a Test-cases screen to 02 |
| E18 | Model abstraction + split-plane routing (sensitivity × residency policy → plane + provider) | `model-core` | Engine | Covered (01 M7) | keep |
| E19 | **Verified redaction before any frontier egress** (every detected secret removed, verified not trusted) | `redaction-core` | Engine | Thin (01 says "after redaction"; the verified-frontierSafe gate not stated) | state verified-egress gate in 01 M7 |
| E20 | Provider **fallback** then **non-AI degrade** (engine keeps gating and recording when models are unavailable) | `model-core` | Engine | **Missing** | add to 01 M7 / NFRs |
| E21 | Residency floor (a session may only tighten the org floor, never loosen) | `model-core` | Engine | Thin | state in 01 M7 |
| E22 | **Gate-at-invocation** (every tool call from any source (native/MCP/Bolt/hook) normalized and gated at one boundary; un-manifested external tool treated as destructive + untargeted) | `invocation-core` | Engine | **Missing** (01 §4 lists tools via registry/MCP but not the single gated boundary or the bypass closure) | add E22 to 01 |
| E23 | Tool-adapter contract (manifest: technique, targetArg, destructive; Kali / Cobalt Strike examples) | `tool-adapter` | Engine | Thin | add to 01 §4 |
| E24 | Two-level tool model (INTEGRATED at admin in the `tool_adapter` registry with secret **by reference**; ENABLED per engagement only via the signed RoE `toolsAllow`; gate denies integrated-but-not-enabled; POST not GET) | `tool-catalog-core` | Engine + CC | Covered (02 §2.1, admin-integrated + engagement-enabled) but the **gate-denies-not-enabled** rule is CC-only | state the gate rule in 01 |
| E25 | Execution plane (offensive tools as isolated tool-runners on Kubernetes, reached via Bolt/MCP; GPU nodes host the model plane) | infra | Engine/infra | **Missing** from 04 | add to 04 architecture |
| E26 | Error envelope (one consistent non-leaking error shape; no stack or internal message ever leaks) | `errors-core` | Engine | **Missing** from docs | add to 01 NFRs |
| E27 | Optimistic concurrency on versioned writes (if-version check + DB uniqueness; version race → 409) | `concurrency-core` | Engine | **Missing** from docs | add to 01 NFRs |
| E28 | Multi-tenant: tenant identity from the authenticated principal, never request data; per-tenant isolation | `roe`/`model` org_id | Engine | Covered (01 NFRs) | keep |
| E29 | Append-only audit of every gate verdict; CSV-injection-safe export | `audit-filter-core` | Engine + CC | Covered (01 M8, 02 Audit); CSV-safety implicit | note CSV-safety |
| E30 | Retention / purge by per-engagement policy | `retention-core` | Engine + CC | Thin (02 Admin retention; engine purge not stated) | add purge to 01 |

---

## 3. Command Center feature matrix

Source: `redhawk-handover/COMMAND_CENTER_SPEC.md`. The spec explicitly benchmarks against Caldera (live run),
VECTR (purple-team grid), and PlexTrac (manager/report layer); governance (signed dual-control RoE) is the
differentiator.

Note: the Proto A and Proto B columns below are the point-in-time A/B comparison that drove the restoration.
Prototype A has since been retired; prototype B is now the single `03_CommandCenter_Prototype` and carries
the union of both. The authoritative current state is in section 6.

| # | Feature | Component | Current PRD (02) | Proto A (03) | Proto B (03b) | Action |
|---|---|---|---|---|---|---|
| C1 | Home / portfolio (status, mission + detection gauges, "needs you", recent activity) | CC | Covered | Covered | Covered (adds phase track) | add findings count to B card |
| C2 | Overview (status, objectives, timeline at a glance) | CC | Thin | Covered | Folded into stepper | optional |
| C3 | Scope & RoE: builder from inventory (targets, exclusions, technique pickers, windows, destructive/approval tools); dual-control sign + attestation banner; **version + diff** | CC | Covered | Covered (diff view) | Thin (no diff view) | add diff view to B |
| C4 | Objectives: prioritised list, success type/reference, status, templates, drag-reorder, abandon-with-reason, **full CRUD** | CC | Covered | Covered | Partial (add/reorder, no edit) | add edit to B |
| C5 | Live Run: objective-progress rail; **attack-path graph** (frontier highlighted, quieter alt dashed); action feed (filter/sort, hover command+output, red deny rows); OPSEC readout; Pause/Resume/Stop + **HALT** | CC | Covered except graph | Covered (attack-path SVG) | Thin (no attack-path graph) | **add attack-path graph to B** (and name the planner in 01) |
| C6 | Detection / purple-team grid: coverage scorecard (rate, prevention, MTTD, response), ATT&CK heatmap by outcome, gap list, **drill from each cell to matched/absent signals**, SOC annotation | CC | Covered | Covered | Covered | add cell drill-down to B |
| C7 | Findings: **by finding AND by asset**; severity; detail + recommendation + business impact + compliance; QA state | CC | Thin (no by-asset) | Covered (by-asset toggle) | Thin (by-finding only) | add by-asset to B; name in 02 |
| C8 | Report: live preview (exec summary, scorecard, objectives, findings, gaps, attestation, timeline); template picker; **QA comment / change-track**; metrics+attestation locked, narrative editable; snapshot; export MD/PDF/DOCX; **remediation roadmap + compliance mapping** | CC | Covered (roadmap/compliance) except QA workflow | Covered (QA comments, compare) | Thin (no QA workflow/compare) | add QA/compare to B |
| C9 | Approvals (white-cell inbox): tool/target/technique/reason/context; approve once / session / reject; logged | CC | Covered | Covered | Covered (approve/reject) | add approve-session to B |
| C10 | Audit: every allow/deny/approval with target/technique/rule/version/time; filter; export | CC | Covered | Covered | Covered | keep |
| C11 | Retest: revalidation keyed to original finding IDs (pending/pass/fail) | CC | Covered | Covered | Covered | keep |
| C12 | Library: reusable objective sets, scope templates, report templates | CC | Missing | Covered | Missing | add to both if wanted |
| C13 | Assets: read-only CMDB mirror used to build scope | CC | Thin (integration only) | Covered (Assets screen) | Thin (inventory in picker only) | optional dedicated screen |
| C14 | Admin: users & roles; model/residency; **framework catalog version (pinned, guarded upgrade)**; retention; white-label | CC | Covered | Covered (+ per-task overrides, API keys, custom roles) | Covered (core) | keep |
| C15 | **Client portal** (white-label, read-only external view) | CC | Missing | Covered | Missing | decide: Phase 2 or 3 |
| C16 | Scheduler (engagement windows / recurrence) | CC | Missing (wizard schedule only) | Covered | Missing | optional |
| C17 | **Explain every number** (no metric without a definition on hover and a drill-down to its evidence) | CC | Missing | Partial (drill modals) | Partial | design principle to adopt |
| C18 | **Evidence verify / manifest** UI (show the chain-of-custody manifest hash; verify integrity) | CC | Missing | Missing | Missing | add (pairs with E16) |
| C19 | **Test-case register** screen (pass/fail/blocked control efficacy with repro + evidence) | CC | Missing | Missing | Missing | add (pairs with E17) |
| C20 | SSO (SAML/OIDC) + MFA for sign/approve | CC | Covered | Covered (MFA) | Covered (MFA) | keep |
| C21 | White-label theming (logo, colours, report cover) | CC | Covered | Covered | Covered | keep |
| C22 | Accessibility (WCAG 2.1 AA) + i18n (string externalisation, multi-region) | CC | Covered (NFR) | Covered (EN/local) | Missing (no i18n) | add i18n to B |

---

## 4. The original stated requirements (your first question)

The first requirement in this engagement was: does the CC save all identified vulnerabilities, test cases,
pass/failed, take evidence, capture steps to reproduce? Checked here because it is the acid test of "entails
all features."

| Requirement | Entailed now? | Where |
|---|---|---|
| Identified vulnerabilities / findings | Yes | Engine findings (E15) → CC Findings (C7) |
| Test cases, pass / failed | **No** | test-case register dropped (E17 / C19) |
| Evidence captured | Partial | evidence exists but not tamper-evident (E16) and no verify UI (C18) |
| Steps to reproduce | **No** | repro steps are part of the dropped test-case register (E17) |

This is the clearest signal that the lean rewrite lost real scope.

---

## 5. Verdict and restore plan

**Verdict.** The whole product does **not** currently entail all features. The architecture and the headline
loop (offence, governance, detection-in-CC, reporting, retest) are sound and consistent, but roughly a dozen
bank-grade features specified in the earlier comprehensive work were dropped or thinned in the lean rewrite.
None require new invention: they are already designed and were tested as pure cores.

**Restore, in priority order:**

1. **Evidentiary spine (E16, E17, C18, C19).** Tamper-evident evidence + the pass/fail test-case register
   with repro steps. This is the first stated requirement and a bank audit expectation. Highest priority.
2. **Attack-path planner + graph (E4, C5).** The planner in the engine and the graph in Live Run. This is
   what makes it look like a red-team engine, not a scanner, and it is the one real PRD gap in prototype B.
3. **Gate-at-invocation + execution plane (E22, E23, E25).** Closes the tool-bypass gap and makes the
   five-plane architecture real. A security reviewer will ask about both.
4. **Engine hardening (E6, E10, E11, E19, E20, E26, E27).** Resolve-before-match, replay-protected signoffs,
   bounded-scope guard, verified redaction egress, model fallback + non-AI degrade, error envelope, optimistic
   concurrency. The "bank-grade robustness" layer; invisible in a demo, decisive in due diligence.
5. **CC manager layer (C7 by-asset, C8 QA/compare, C12 Library, C15 client portal, C17 explain-every-number).**
   The PlexTrac-informed features a security manager expects day to day.
6. **Smaller parity (E2, E7, E8, E14, E21, E30, C2, C3 diff, C4 edit, C16 scheduler, C22 i18n).**

**How to apply it.** Fold items 1 to 4 into `01_Engine_PRD` and `04_Architecture_Paper`, and items 1, 2, 5
into `02_CommandCenter_PRD` and the prototype. The earlier handover `ENGINE_PRD.md` and
`COMMAND_CENTER_SPEC.md` are the drafting source; this matrix is the checklist.

---

## 6. Restoration status (current)

The necessary and build-hardening features have now been restored. Remaining items are the deliberately
phased CC manager extras.

**Restored into the docs (01, 02, 04):**
- Engine: methodology profiles (E2), attack-path planner (E4), resolve-before-match (E6), technique
  fail-closed / terminal deny (E7/E8), framework engine (E14), tamper-evident evidence (E16), test-case
  register with repro (E17), verified redaction egress (E19), fallback + non-AI degrade (E20), residency
  floor (E21), replay-protected signoffs + bounded-scope guard (E10/E11), gate-at-invocation (E22),
  tool-adapter + two-level enablement (E23/E24), execution plane (E25), error envelope (E26), optimistic
  concurrency (E27), retention/purge (E30). The engine PRD is now M1 to M9.
- Architecture: the five planes including the execution plane, and the model-plane fallback (plane gaps).
- CC: evidence verify/manifest (C18), test-case register (C19), by-asset findings (C7), report QA/compare
  (C8), explain-every-number principle (C17), attack-path graph named in Live Run (C5).

**The prototype (`03_CommandCenter_Prototype`, journey-centric):** prototype A was retired; the single
prototype now carries the full feature set, including the test-case register and evidence verify/manifest
(C18, C19), the attack-path graph (C5), findings by-asset (C7), report QA and compare (C8), and the manager
layer (Scheduler, Library, Assets, search, notifications, EN/local i18n, per-task model overrides, API keys,
custom roles).

**Deliberately deferred (phased backlog, named in 02 §8):** functional template instantiation from the
Library and a true external client portal, beyond the working screens and preview present now. These are
Phase 2 to 3 in the original delivery plan, not cut.

**Dashboards:** a program dashboard (role-aware: executive, operational, governance, detection, assurance)
and a per-engagement dashboard were added to the prototype and 02, sliceable by range, engagement, severity,
and tactic. This closes the analytics/monitoring gap a bank CISO and board expect.

**Verdict now:** the whole product entails the bank-grade feature set. The spec (01/02/04) is complete; both
the prototype demonstrates the evidentiary spine and the red-team visuals; the remaining depth items are the
phased CC extras, a tracked backlog rather than a gap.
