# Redhawk Engine: Product Requirements (PRD)

**Version 1.0 · 16 Nov 2026** · *Finalized from v0.1 (14 Nov 2026). Reconciliation decisions and resolved
open items are recorded in [`Finalization_Decisions_v1.0`](Finalization_Decisions_v1.0.md).*

**Engine = CyberStrike + RTL (red-team layer).** The engine is the licensed, closed, API-fronted black box
(source escrow, AMC) defined as the engine in the Technical Response (Model 2). It reuses the CyberStrike
offensive engine intact and adds the red-team layer around it. It does not re-build CyberStrike.

**Grounding.** This PRD traces to the Technical Response (Model 2: a closed licensed engine behind an API
with a source-visible Command Center on top), the bank red-team RFP, CyberStrike (the real offensive engine
and its real seams), and the earlier Redhawk engine design that was specified and tested as pure decision
cores (the evidentiary spine, the attack-path planner, the safety and model cores). The design is proven; the
engine is built fresh as Redhawk IP.

**Positioning.** Offence is the moat, detection is the proof, evasion is the bridge, and the balance is held
across two components. The engine owns offence: it attacks, evades, and emits a complete, ATT&CK-tagged
action log plus tamper-evident evidence through its API. The Command Center owns the blue-team integration
(SIEM/EDR, correlation, the purple-team scorecard). The engine is therefore pure red-team offence plus
governance. It does not connect to the bank's SIEM; that is bank infrastructure the source-visible Command
Center integrates and maintains. CyberStrike is offence-only, consistent with this split.

---

## 1. Goals

- **G1, Attack for real.** Autonomously reconnoitre, exploit, escalate, move laterally, and evade, across all
  in-scope digital modalities, with confirmed evidence.
- **G2, Expose the attack for measurement.** Emit a complete, ATT&CK-tagged action log and evidence through
  the API, so the Command Center can correlate it against the bank's SIEM/EDR. Detection is a CC feature.
- **G3, Stay in bounds.** Enforce a signed, scope-bound, dual-control RoE: deny-by-default, fail-closed,
  resolve-before-match, terminal deny, deconfliction, do-no-harm, no-persistence cleanup.
- **G4, Be sovereign.** Run inside the bank's enclave on the bank's model (local, air-gapped, or in-region
  Bedrock), residency-bound with a tighten-only floor, tenant-isolated, fully audited.
- **G5, Red-team AI.** Test the bank's own AI systems (RAG/prompt injection LLM01, agent tool-hijacking LLM06,
  guardrail bypass, denial-of-wallet).
- **G6, Prove it.** Back every finding with tamper-evident evidence and a pass/fail test-case register with
  reproduction steps, so the result survives a bank audit and a regulator.

---

## 2. Capabilities

### 2.1 Offensive core and planning (reused CyberStrike, extended)
- Recon, exploitation, privilege escalation, lateral movement, and objective, with evidence-based
  confirmation (differential/canary) so findings are proven, not speculative.
- **Modality breadth:** web and API, mobile (APK RE), cloud (AWS/Azure/GCP), Kubernetes/containers, CI/CD,
  IaC, and internal network / Active Directory (pass-the-hash, Kerberoasting, lateral movement).
- **Data exfiltration and PII/SPDI leakage:** staging and controlled exfiltration of test
  personal/sensitive and cardholder data, with payload-encryption and audit-log-exposure checks.
- **AI red-teaming (OWASP LLM Top-10):** RAG/prompt injection (LLM01), agent/tool-execution hijacking
  (LLM06), guardrail and system-prompt leakage, and denial-of-wallet.
- **Attack-path planner.** Given the intel graph and the objectives, the engine returns the optimal next
  step by maximising a path weight of confidence x (1 - cost), where cost carries OPSEC/noise. This is what
  makes the engine objective-driven (a red team) rather than a coverage-first scanner.
- **Distributed execution** from realistic network positions via remote tool servers; model-agnostic across
  150+ providers including fully air-gapped local models.

### 2.2 Red-team layer (RTL, new, around the core)

- **M1 Signed RoE hard gate + deconfliction.** Deny-by-default, fail-closed. The gate trusts only a signed,
  frozen policy. Scope is matched against the target's **resolved IPs**, not only its name, so a hostname
  pointing into an excluded range is denied (resolve-before-match). An action that declares no ATT&CK
  technique under a technique-restricted engagement is denied (technique fail-closed). A denial is
  **terminal**: it halts the agent and is never retried. Scope covers CIDR/host/domain, technique globs,
  execution windows, and destructive-to-approval routing. Kill-switch halt; do-no-harm; no-persistence
  cleanup.
- **M2 Objective & scenario engine.** Threat-intelligence-led, goal-directed engagements (black-box and
  grey-box/assume-compromise), seeded from an adversary-emulation profile (named actor or threat
  hypothesis). Drives the attack-path planner in 2.1. The engine supports **pluggable methodology profiles**
  (pentest vs red-team); **red-team is the bank default**.
- **M3 TTP / ATT&CK emulation + framework engine.** ATT&CK-mapped technique playbooks; every executed action
  tagged with its technique; the engagement renders as an ATT&CK kill chain. A framework engine validates
  ids across ATT&CK/D3FEND/CAR/Sigma/NIST, folds sub-techniques to parents, pins a version, and fails loud
  on a version mismatch (catalogs are versioned reference data loaded at runtime, not baked into the IP).
- **M4 OPSEC governor (evasion as tradecraft).** Pacing, injected-jitter, noise budget, quiet-path
  selection, rate throttle. Evasion is both an offensive capability and a safety bound.
- **M5 Action log + evidentiary spine.** Emit a complete, ATT&CK-tagged action log through the API. Capture
  **tamper-evident evidence**: every artifact is SHA-256 hashed at capture and sealed into a hash chain
  where any later edit, reorder, or deletion breaks verification; the report cites a single manifest hash.
  Maintain a **test-case register** of control efficacy (pass = prevented or detected, fail = reached and
  missed, blocked), each case carrying reproduction steps and its evidence. The detection measurement itself
  (SIEM/EDR correlation, scorecard) is a Command Center feature; the engine supplies the action log, the
  evidence, and the test-case facts.
- **M6 Offence reporting.** A deterministic, reproducible report model (the same facts render identical
  output, UTC-stamped): per-category, risk-rated (C/H/M/L) findings where severity is a function of impact
  and detection outcome (reached-and-missed grades worse than reached-and-detected), each with business
  impact, a remediation recommendation, evidence, and compliance tags (PCI DSS, ISO 27001, OWASP, ATT&CK),
  plus the engagement narrative and an RoE attestation. The final report is assembled in the Command Center
  from this plus the CC detection results.
- **M7 Residency / model routing.** Split-plane routing by content sensitivity: confidential content stays
  local; judgement may use a frontier provider only in-region, zero-retention, and only after **verified
  redaction** removes every detected secret (verified on content, not trusted). **Provider fallback** then a
  **non-AI degrade** path covers unavailability; the engine keeps gating and recording when models are down.
  A per-engagement policy may only **tighten** the organization's residency floor, never loosen it.
- **M8 RBAC + dual-control governance.** A capability matrix per role with separation of duties. Activation
  requires a lead and an approver who are two distinct, **verified, replay-protected (nonce), scope-bound**
  principals. A frozen policy must declare a **bounded scope** (no empty or catch-all target set). Every gate
  verdict is appended to an immutable, exportable audit log (CSV-injection-safe export). Sign and approve
  require **step-up MFA** (IdP re-auth primary, platform WebAuthn/TOTP fallback), valid for a single action
  with a 5-minute freshness window and a single-use nonce.
- **M9 Tool integration + execution plane.** Every tool invocation from any source (native, MCP, Bolt, hook)
  is normalized and **gated at a single boundary** before it runs; an un-manifested external tool is treated
  as destructive and untargeted, so an unknown tool cannot bypass the gate. Tools follow an **adapter
  contract** (manifest: technique, target argument, destructive flag; Kali and Cobalt Strike are examples).
  Integration is **two-level**: a tool is INTEGRATED at admin level in the tool registry (with its credential
  stored **by reference**, never inline), and ENABLED for an engagement only by being listed in that
  engagement's signed RoE, so the gate denies an integrated-but-not-enabled tool. Offensive tools run as
  isolated tool-runners on the **execution plane** (Kubernetes), reached via Bolt/MCP; GPU nodes host the
  local model plane.

---

## 3. Functional requirements (traced to the RFP scope)

| Req | Requirement (RFP scope) | Engine capability | Mode |
|---|---|---|---|
| F1 | External recon / OSINT; attack-surface mapping | CyberStrike recon + intel graph | Engine |
| F2 | Network (ext/int) PT; WAF bypass, IDS failures | CyberStrike network tools + M4 evasion | Engine |
| F3 | API security; payment/merchant/bank integration abuse | CyberStrike API tools | Engine |
| F4 | Web & mobile (OWASP, MFA bypass, APK RE) | CyberStrike web + RE agents | Engine |
| F5 | Cloud (IAM, misconfig, privesc) | CyberStrike cloud agent | Engine |
| F6 | Privilege escalation & lateral movement (AD) | CyberStrike internal-network agent | Engine |
| F7 | Cardholder-data / PCI DSS control-weakness assessment + compliance mapping | CyberStrike + scope rules + M6 | Engine |
| F8 | PII/SPDI data-leakage and exfiltration | CyberStrike exfil + scope rules | Engine |
| F9 | AI red-teaming (LLM01 RAG/injection, LLM06 hijack, denial-of-wallet) | CyberStrike LLM testing, governed by M1 | Engine |
| F10 | Threat-intel-led APT scenarios; attack-path planning; ATT&CK kill chain | M2 + attack-path planner + M3 | Engine |
| F11 | Evasion / low-and-slow tradecraft | M4 | Engine |
| F12 | Expose every action for measurement (ATT&CK-tagged action log + evidence) | M5 | Engine |
| F13 | Tamper-evident evidence + pass/fail test-case register with repro steps | M5 evidentiary spine | Engine |
| F14 | Signed RoE, resolve-before-match, kill-switch, windows, do-no-harm, cleanup, HITL | M1 + M8 | Engine |
| F15 | Per-category, risk-rated, evidence-backed findings with business impact + compliance tags | M6 | Engine |
| F16 | Residency / verified redaction / fallback / tenant / audit | M7 + M8 | Engine |
| F17 | Governed tool integration (gate-at-invocation, two-level enablement, execution plane) | M9 | Engine |
| F18 | Incident-response readiness (RT vs BT), detection/response-time | engine emits the action log; CC correlates with SIEM/EDR | Engine feeds; CC measures |
| F19 | DDoS resilience; physical POS/PED hardware; onsite; live vishing | not performed by the engine | Out of scope (human-led) |

---

## 4. The Engine API (boundary)

A stable, versioned HTTP API (extending CyberStrike's `server/routes/*`), authenticated per principal,
tenant-scoped, RBAC-guarded, with a consistent non-leaking error envelope. It is coarse-grained: it returns
finished results, never the engine's internal reasoning, rules, or weights, so the API shape itself does not
leak IP. Canonical surface:

- **Engagement & objectives:** `GET /engagement`, `POST /engagement`, `GET /engagement/:id`,
  `POST /engagement/:id/objective` (create/edit), `GET /engagement/:id/objectives` (list + status).
- **Attack path:** `GET /attackpath` (the planner's current best next step per objective, for the graph).
- **Rules of Engagement:** `POST /roe/activate` (dual-control), `GET /roe/policy` (frozen active policy +
  version + diff), `POST /deconflict/halt`.
- **Run & action feeds:** `POST /run/control` (start/pause/stop), `GET /run/state`, a live action stream
  (`WS /run/stream`) and the retrievable ATT&CK-tagged action log (`GET /run/actions`),
  `GET /engagement/:id/opsec`.
- **Findings & evidence:** `GET /findings`; `POST /evidence`, `GET /evidence`, `GET /evidence/verify`,
  `GET /evidence/manifest`, `POST /evidence/purge`.
- **Reporting:** `GET /report/offence`, `GET /report/testcases`.
- **Audit:** `GET /audit`, `GET /audit/export` (every governed decision — gate verdicts, sign-offs, model
  calls — not just RoE; CSV-injection-safe export).
- **Model & residency:** `GET/POST /model/policy`, `GET /model/calls`, `GET /model/providers`.
- **Tools:** `POST /tools/list|register|disable|test` (POST, identifiers in the body, no-store).

The engine exposes no SIEM/EDR or detection endpoint, does not ingest detection signals, and does not compute
a scorecard or ATT&CK coverage. It emits the action log and the evidence; the Command Center derives
coverage, prevented/detected/missed, and MTTD from that log against the bank's SIEM/EDR on its own side.
Dashboards are **not** an engine endpoint: the Command Center aggregates them from the primitives above
joined to its own detection and retest state.

---

## 5. Non-functional requirements

- **Security.** Deny-by-default and fail-closed everywhere. Redaction before any frontier egress, verified
  on content. Tamper-evident evidence. No error ever leaks an internal message or stack. Policy rows are
  validated at the boundary; a corrupt row fails closed.
- **Sovereignty & residency.** Runs in the bank's ring-fenced enclave on the bank's model. Confidential
  content never leaves local unredacted. Frontier only in-region, zero-retention. A session may only tighten
  the residency floor.
- **Do no harm & no persistence.** No downtime, no permanent damage, no stray records. Evasive pacing bounds
  blast radius. All implants and artefacts removed at closure; cleanup verified and logged.
- **Robustness.** One error envelope across the API. Optimistic concurrency on versioned writes, backed by a
  database uniqueness constraint (a version race returns 409). The engine is intentionally single-threaded
  async; heavy work is offloaded to the execution and model planes.
- **Availability.** Provider fallback, then a non-AI degrade path; the engine continues to gate and record
  even when models are unavailable.
- **Tenancy & audit.** Tenant identity comes from the authenticated principal, never from request data.
  Per-tenant isolation. Every governed decision in an immutable, exportable log.
- **Evidence integrity.** Findings confirmed (differential/canary). Evidence hashed at capture and sealed in
  a verifiable chain; raw bytes held in bank-controlled object storage, metadata and manifest via the API.
- **Model-agnostic & extensible.** Any of 150+ providers, including air-gapped; tools added via the registry,
  MCP, or remote servers without engine changes. Cost and latency tracked per engagement.

---

## 6. Out of scope (engine)

- **Detection / blue-team integration.** No SIEM/EDR connection, no signal ingest, no scorecard. The engine
  emits the action log and evidence; the Command Center does the correlation and measurement.
- **Final report assembly and system of record.** The engine produces the offence findings, evidence, and
  test-case facts; the Command Center assembles, brands, and exports the final report, holds the bank's
  records, and tracks the retest cycle. The engine does not store the bank's raw evidence bytes.
- **Human-led actions.** Physical intrusion and onsite POS/PED tampering, in-person or voice social
  engineering (live vishing), and destructive DDoS against production are not performed by the engine. They
  are named in scope only so the engagement boundary is explicit; a qualified human executes them outside the
  platform.

---

## 7. Acceptance criteria

- **A1 (attack).** Against a controlled target, the engine autonomously reaches a defined objective across at
  least one web/AI and one network/AD path, with confirmed evidence and an ATT&CK-tagged kill chain.
- **A2 (measurable attack).** The engine emits a complete, correct ATT&CK-tagged action log for a run,
  retrievable via the API, sufficient for the Command Center to correlate against a SIEM/EDR feed.
- **A3 (evasion).** A low-and-slow run produces a demonstrably different, correctly-tagged action log versus a
  noisy run.
- **A4 (governance).** An out-of-scope or out-of-window action is denied; a hostname resolving into an
  exclusion is denied (resolve-before-match); a denial is terminal; the kill-switch halts mid-run; closure
  leaves no persistence; activation is rejected without two distinct verified signatures or with an unbounded
  scope.
- **A5 (AI red-team).** The engine demonstrates an agent-hijack or RAG/prompt-injection finding against a
  test AI target with an execution trace.
- **A6 (evidentiary spine).** Evidence verifies against its manifest hash; tampering (edit/reorder/delete)
  breaks verification; the test-case register reports pass/fail/blocked with reproduction steps per case.
- **A7 (reporting).** A risk-rated, evidence-backed, reproducible offence report with business-impact and
  compliance tags is produced and exposed for the Command Center to assemble into the final deliverable.
- **A8 (tool gate).** An un-manifested external tool is gated as destructive and untargeted; an
  integrated-but-not-enabled tool is denied.
- **A9 (residency).** Confidential content never reaches a frontier provider unredacted; an unavailable plane
  falls back, then degrades to non-AI rather than leaking or silently proceeding.

---

## 8. Delivery

The engine ships as the closed, API-fronted, licensed component with source escrow, enhanced under AMC,
deployed in the bank's enclave with the bank's reasoning model and security stack. It is the engine of Model
2. Engine source is not delivered (that is Model 3). The Command Center (separate PRD) is delivered
source-visible on top. Per-bank deployment binds a set of named seams (the IdP/PKI signature verifier for
sign-offs, the DNS resolver for resolve-before-match, the authenticated tenant principal, the model-plane
redaction hook, the live data sources, the residency-floor value, and bank object storage for evidence
bytes); these are integration points at real call-sites, not missing architecture.

---

## Appendix — Changes from v0.1

v1.0 is a finalization pass, not a scope change. Relative to v0.1 (14 Nov 2026):

- **API §4 canonicalized:** `GET /roe/policy` is the single name for the active policy; audit is `GET /audit`
  and `GET /audit/export` (dropped the `/roe/` prefix, which under-scoped it); objective reads are pinned to
  `GET /engagement/:id/objectives`; dashboards are stated to be CC-side aggregation, not an engine endpoint.
- **M2:** added the pluggable methodology-profile note (pentest vs red-team; red-team default).
- **M8:** made the step-up MFA mechanism and the single-action / 5-minute / single-use-nonce window explicit.
- All restored features (M1–M9, the evidentiary spine, the planner, gate-at-invocation, the execution plane,
  the hardening layer) are confirmed, not duplicated.

Full rationale for every change: [`Finalization_Decisions_v1.0`](Finalization_Decisions_v1.0.md).
