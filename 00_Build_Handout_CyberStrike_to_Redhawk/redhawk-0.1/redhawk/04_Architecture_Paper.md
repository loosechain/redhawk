# Redhawk Architecture Paper

**Version 0.1 · 14 Nov 2026**

**One paper, the whole picture.** This document is the single architecture reference for Redhawk: what the
product is, how it is built on CyberStrike, what the red-team layer adds and where it hooks into the real
code, how the engine and the Command Center divide the work, and how it is all delivered. The two PRDs
(`01_Engine_PRD`, `02_CommandCenter_PRD`) specify the requirements; this paper is the design that satisfies
them. The feature inventory is in `05_Whole_Product_Feature_Matrix`.

**Grounding.** The Technical Response (Model 2: a closed, licensed engine behind an API with a source-visible
Command Center on top), the bank red-team RFP, CyberStrike (the real offensive engine and its seams), and the
earlier Redhawk engine design that was specified and tested as pure decision cores.

---

## 1. The whole-product shape: five planes

Redhawk is one product organised as five planes. The Command Center and the engine meet at one versioned
API; the engine reaches two infrastructure planes beneath it.

![Five planes](diagrams/08-planes.png)

- **Command Center plane (bank-owned, source-visible):** the web application. UI, configuration, users,
  dashboards, and the bank-owned engagement records. It holds no offensive logic; it calls the Engine API and
  renders results.
- **Engine API plane:** a coarse, versioned, RBAC-guarded, non-leaking contract. It carries commands in
  (arm, run, generate) and finished results out (decisions, findings, metrics, evidence manifests). It never
  exposes internal reasoning, rules, or weights, so the API shape itself does not leak IP.
- **Engine plane (closed IP):** all judgement. Methodology, the attack-path planner, the Rules-of-Engagement
  gate, model routing, report synthesis, evidence capture.
- **Model plane:** confidential work runs on local models on the bank's GPUs; judgement work may use a
  frontier provider through in-region, zero-retention Bedrock, after verified redaction; a fallback path and
  then a non-AI degrade path cover unavailability.
- **Execution plane:** the offensive tools (Kali tooling, Cobalt Strike, custom) run as isolated tool-runners
  on Kubernetes, reached through Bolt/MCP. Every invocation passes the engine's gate first.

![Redhawk layers](diagrams/01-layers.png)

**The balance, placed correctly.** Offence is the moat, detection is the proof, evasion is the bridge, and the
two sides live in the component each belongs to. The engine owns offence and emits an ATT&CK-tagged action
log plus tamper-evident evidence through the API. The Command Center owns the blue-team integration
(SIEM/EDR, correlation, the purple-team scorecard). The engine never connects to the SIEM.

**Model-plane routing.** Every model call is routed by content sensitivity against the signed residency
policy: confidential content stays local, judgement goes to a frontier model in-region only after verified
redaction, an unavailable plane falls back to another provider, and exhaustion degrades to a non-AI path
rather than leaking or silently proceeding.

![Model-plane routing](diagrams/12-model-routing.png)

---

## 2. CyberStrike: what we are reusing

CyberStrike is an agentic AI penetration-testing engine (Bun/TypeScript monorepo). It is a genuine offensive
engine, not a scenario simulator, and it is the reason Redhawk can attack for real.

**What it already has (the moat):** autonomous recon, exploitation, privilege escalation, lateral movement,
and objective, with evidence-based confirmation; modality breadth across a roster of specialist agents
(web/API, reverse engineering, cloud, internal network / Active Directory, mobile, reconnaissance) and about
80 tools; OWASP-LLM-Top-10 AI red-teaming; model-agnostic across 150+ providers including air-gapped local
models; distributed execution via remote tool servers (Bolt), an instrumented browser (HackBrowser), an HTTP
traffic engine (Vortex), and MCP extensibility; and an allow/deny/ask permission ruleset.

**The gaps Redhawk fills (why the RTL exists).** CyberStrike is a capable pentest engine; it is not yet a
bank red-team product. It lacks a signed, dual-control, scope-bound RoE with resolve-before-match and
no-persistence cleanup; an objective engine with an attack-path planner; ATT&CK/TTP emulation with per-action
tagging and a versioned framework engine; an OPSEC governor; an action-log and tamper-evident evidentiary
spine with a test-case register; residency and model routing with verified redaction and fallback; bank-grade
reporting; and gate-at-invocation tool governance with an execution plane. CyberStrike also has no SIEM or
detection, which is why detection is a Command Center feature.

---

## 3. The red-team layer, against the real seams

The RTL is built on the real CyberStrike code, hooking existing seams rather than forking the engine. Each
module was specified and tested as a pure decision core in the earlier design, so the logic is portable and
proven.

![RTL seams on CyberStrike](diagrams/02-seams.png)

| Module | Real CyberStrike seam + core | What the RTL adds |
|---|---|---|
| **M1 Signed RoE hard gate + deconfliction** | `session/processor` to `PermissionNext.ask`; `scope-resolve-core`, `roe-core`, `gate-core` | signed, scope-bound, deny-by-default, fail-closed ruleset; resolve-before-match; technique fail-closed; terminal deny; windows; kill-switch; cleanup |
| **M2 Objective & scenario + attack-path planner** | `methodology/*`; `objective-core`, `attackpath-core` | threat-intel-led objectives from an adversary profile; an attack-path planner (weight = confidence x (1 - cost), cost carries OPSEC) |
| **M3 TTP / ATT&CK + framework engine** | agent roster + `tool/*` + chain building; `framework-core` | ATT&CK-tagged playbooks; a versioned, fail-loud framework engine (ATT&CK/D3FEND/CAR/Sigma/NIST ids, sub-to-parent folding) |
| **M4 OPSEC governor** | `Tool.define(...)` wrapper + processor loop; `opsec-core` | pacing, injected jitter, noise budget, quiet-path selection |
| **M5 Action log + evidentiary spine** | event bus `publish()`; `evidence-core`, `testcase-core` | ATT&CK-tagged action log; tamper-evident evidence (SHA-256 hash chain + manifest); a pass/fail test-case register with repro steps |
| **M6 Offence reporting** | `tool/generate-report.ts`; `report-core`, `report-render` | deterministic, reproducible findings; severity = impact x detection; business impact + compliance tags (assembled finally in the CC) |
| **M7 Residency / model routing** | `session/llm.ts` to `Provider.getProvider`; `model-core`, `redaction-core` | split-plane routing; verified redaction before frontier egress; provider fallback then non-AI degrade; tighten-only residency floor |
| **M8 RBAC + dual-control governance** | `server/routes/*` + audit; `rbac-core`, `signoff-core`, `policy-guard` | capability matrix + separation of duties; verified, replay-protected (nonce), scope-bound sign-offs; bounded-scope guard; immutable audit |
| **M9 Tool integration + execution plane** | `Tool.define` / Bolt / MCP; `invocation-core`, `tool-catalog-core` | gate-at-invocation (every source normalized and gated at one boundary; un-manifested tool treated as destructive/untargeted); two-level integrate-then-enable; Kubernetes tool-runners |

**The gate, concretely.** The single most important seam is M1, reinforced by M9. Every tool call, from any
source, is normalized to one action and passes the gate before execution: an out-of-scope, out-of-window, or
resolving-into-exclusion action is denied before it runs, a destructive action is routed to human approval,
and a denial is terminal. All of it is enforced in the engine, recorded in the audit log, and driven from the
Command Center.

![Gate sequence](diagrams/03-gate-seq.png)

---

## 4. The engine / Command Center boundary

The two components meet at the Engine API, a versioned, authenticated, tenant-scoped, non-leaking HTTP
contract. The engine exposes offence and governance only: engagement and objectives; the attack-path read
(`GET /attackpath`); RoE activate/policy/audit and deconflict-halt; run control with a live action stream
(`WS /run/stream`) and the action log (`GET /run/actions`); findings (`GET /findings`) and the evidentiary
spine (`POST/GET /evidence`, `GET /evidence/verify`, `GET /evidence/manifest`); the offence report and the
test-case register (`GET /report/offence`, `GET /report/testcases`); model policy, calls, and providers; and
governed tool management (`POST /tools/*`). It exposes no detection endpoint and never connects to the SIEM.

**Detection is a Command Center feature.** The CC pulls the engine's action log via the API, ingests the
bank's SIEM/EDR signals on its own side (`POST /ingest/siem`), correlates each action to prevented, detected,
or missed, and derives MTTD, response time, and ATT&CK coverage and gaps, which is the purple-team scorecard.

![Detection in the Command Center](diagrams/04-detection.png)

**Why this split is the right one.** It keeps the engine unambiguously the offensive product, keeps the SIEM
integration in the source-visible component the bank controls, and keeps the engine closed and portable: the
same engine serves any bank regardless of which SIEM they run.

---

## 5. The Command Center

The Command Center is the multi-user, bank-facing app. It drives the engagement lifecycle, owns the
blue-team integration, and assembles the deliverable.

![Command Center screens](diagrams/07-cc-screens.png)

- **Workspace:** portfolio home; new-engagement wizard (scope, objectives, adversary-emulation profile, tool
  and SIEM/EDR enablement, schedule).
- **Engagement:** Scope & RoE sign-off (dual-control freezes the RoE); Objectives; the balanced Live Run
  console (the attack-path graph, OPSEC meter, ATT&CK kill chain, action feed, with the detection overlay
  marking each action prevented/detected/missed live); Findings (by finding and by asset); the Detection and
  purple-team scorecard; the Test-case register and Evidence verify/manifest view; the Report (assembled from
  engine offence plus CC detection, with remediation roadmap and compliance mapping, QA workflow, export); and
  Retest, keyed to the original finding IDs.
- **Governance:** Approvals queue (white-cell); immutable Audit log.
- **Admin:** Users & RBAC; Integrations (SIEM/EDR and the rest); tool catalog; model & residency; framework
  catalog version; retention, branding, licensing.

RBAC is enforced at the Engine API and reflected in the UI. A guiding principle is "explain every number":
no metric appears without a definition and a drill-down to the evidence behind it. Phase-3 manager features
(a white-label client portal, a template Library, a scheduler) are a named backlog, consistent with the
original phased delivery.

---

## 6. End-to-end engagement and lifecycle

The methodology follows the threat-led testing lifecycle: scoping, threat intelligence, red teaming, closure
and purple teaming, and retest.

![Engagement sequence](diagrams/05-engagement.png)

1. **Scope and threat intelligence.** The lead defines scope and objectives and selects an adversary-emulation
   profile. The lead and an approver sign the RoE (dual control, verified and replay-protected); the RoE
   freezes with a bounded scope.
2. **Run.** The engine executes under the gate, OPSEC-paced and ATT&CK-tagged, planning each next step with the
   attack-path planner; the Live Run shows the graph and the action feed with the detection overlay; high-risk
   actions pause for approval; the lead can HALT instantly.
3. **Measure (purple teaming).** The CC correlates the action log against the SIEM/EDR feed; the scorecard
   fills; SOC analysts annotate detections and response actions.
4. **Review.** Findings are confirmed with tamper-evident evidence and business impact; the test-case register
   records pass/fail/blocked with repro steps.
5. **Report.** The CC assembles the final deliverable (offence plus detection, remediation roadmap, compliance
   mapping), with a QA pass, and exports it.
6. **Retest.** A revalidation cycle is tracked against the original finding IDs.
7. **Audit.** Every decision is in the immutable log; the evidence chain verifies against its manifest.

---

## 7. Data, evidence, and tenancy

![Data model](diagrams/06-data.png)

Engagement, objective, RoE, action, finding, evidence, test-case, and audit records are tenant-scoped end to
end; tenant identity comes from the authenticated principal, never request data; tenant A cannot read tenant
B. Evidence is hashed at capture and sealed into a verifiable chain; the report cites one manifest hash, and
raw bytes live in bank-controlled object storage. Versioned writes use optimistic concurrency backed by a
database uniqueness constraint. Detection records, SOC annotations, and retest state live in the Command
Center, joined to engine actions and findings by id.

---

## 8. Build plan (two tracks, one contract)

The product is built as two parallel tracks that meet at the frozen Engine API contract. The engine's
decision logic already exists as pure, tested cores (the earlier design: objectives, safety/RoE, detection
correlation, reporting, model routing, evidence, test-cases, tool governance), so each phase lifts a core set
into the production engine and wires the matching Command Center screens.

- **Phase 0, Contract & scaffolding.** Freeze the Engine API and data model; stand up RTL scaffolding and a
  Command Center shell wired to the contract with mocked data. *Exit:* every screen renders against the
  contract (the prototype).
- **Phase 1, Governance spine.** Engine: M1 + M8 (signed RoE, resolve-before-match, verified dual-control
  sign-off, bounded-scope guard, audit). CC: Scope & RoE, Approvals, Audit. *Exit:* a real run is gated by a
  signed RoE; deny and HALT work end to end.
- **Phase 2, Goal-directed, technique-native.** Engine: M2 + M3 (objectives, attack-path planner, framework
  engine). CC: wizard, Objectives, Live Run with the attack-path graph and kill chain. *Exit:* an
  objective-driven run, every action tagged.
- **Phase 3, Tradecraft, action log, evidence.** Engine: M4 + M5 + M9 (OPSEC, action log, tamper-evident
  evidence, test-case register, gate-at-invocation, execution plane). CC: OPSEC meter, SIEM/EDR integration,
  correlation, SOC annotation, purple-team scorecard, evidence verify, test-case register. *Exit:* a real
  evasive run measured against a real SIEM/EDR feed, with verifiable evidence.
- **Phase 4, Deliver & harden.** Engine: M7 + M6 (residency routing with verified redaction and fallback,
  reproducible offence report). CC: model & residency, Report assembly with QA, Retest, remaining Admin.
  *Exit:* a full engagement, scoped, run, measured, reviewed, reported, retested, and audited.

Every phase is validated against a real target across at least one web/AI and one network/AD path. The
closed-engine packaging (license, escrow, AMC) and enclave deployment are finalised alongside Phase 4.

---

## 9. Delivery and ownership

- The Redhawk Engine ships as the closed, API-fronted, licensed component with source escrow, enhanced under
  AMC. It is the engine of Model 2. Engine source is not delivered (that is Model 3).
- The Command Center ships source-visible; the bank sees, maintains, and extends it.
- Both deploy inside the bank's ring-fenced enclave, with the bank's own reasoning model and security stack,
  satisfying the governing requirement: if the provider disappeared, the bank can continue to operate and
  maintain the solution it owns. Per-bank deployment binds a set of named seams (IdP/PKI verifier, DNS
  resolver, tenant principal, redaction hook, live data sources, residency floor, evidence object storage) at
  real call-sites.
