# Redhawk Command Center: Product Requirements (PRD)

**Version 1.0 · 16 Nov 2026** · *Finalized from v0.1 (14 Nov 2026). Reconciliation decisions and resolved
open items are recorded in [`Finalization_Decisions_v1.0`](Finalization_Decisions_v1.0.md).*

**Command Center = the app.** The Command Center is the source-visible, bank-owned application built on top
of the Engine API, the CC component of Model 2 in the Technical Response. The bank sees, owns, and maintains
it. It is where multi-user operation, the blue-team detection integration, reporting, and governance UI
live.

**Grounding.** This PRD traces to the Technical Response (Model 2: closed licensed engine plus source-visible
CC), the bank red-team RFP (engagement workflow, governance, deliverables), and the Engine API (the contract
the CC consumes, see `Redhawk_Engine_PRD_v1.0`).

**The division of labour.** The engine attacks and emits an ATT&CK-tagged action log plus confirmed evidence
through its API. The Command Center does everything the bank-owned app should own:
- drives the engagement lifecycle (scope, RoE sign-off, run control, approvals, HALT);
- integrates the bank's SIEM/EDR, correlates detection signals against the engine's action log, and produces
  the purple-team scorecard (the core detection feature);
- surfaces findings with evidence and triage;
- assembles, brands, and exports the final red-team report (offence plus detection, with remediation
  roadmap and compliance mapping) and tracks the retest cycle;
- holds RBAC, audit, integrations, and admin.

The engine never connects to the SIEM. Detection is a Command Center feature because it binds to the bank's
own defensive stack, which the bank configures and maintains in the app it owns.

---

## 1. Roles and RBAC

| Role | Can |
|---|---|
| **Engagement Lead** | Define scope & objectives, co-sign RoE, operate runs, read findings/detection/reports, annotate detections, read and export audit, admin model/residency and the tool catalog |
| **White-cell / Approver** | Co-sign RoE, approve individual high-risk actions, read findings/detection/reports, read and export audit |
| **Operator** | Run the engine, set objectives, generate/export reports. Cannot sign RoE or approve destructive actions |
| **Blue-team / SOC analyst** | Read the Live Run detection overlay and the purple-team scorecard; annotate each detection (seen, triaged, response action and time); no offensive control |
| **Viewer / Auditor** | Read reports; filter and export the audit log and evidence. No run, objective, or report-generation control |
| **Administrator** | Users/RBAC, SIEM/EDR and other integrations, model & residency policy, tool catalog, tenant, branding, retention, licensing |

Separation of duties is a hard rule: no single principal arms an engagement alone (dual-control RoE), and an
operator cannot approve their own live action. RBAC is enforced at the Engine API and reflected in the
Command Center UI. The Blue-team/SOC role is new and specific to the detection feature; it lets the bank's
defenders work the purple-team side without any offensive capability. The Viewer/Auditor role carries
read-and-export rights on the audit log so an independent auditor can verify the engagement, and is otherwise
read-only (it cannot generate or export a report).

### Access control matrix (role by screen)

R = read, W = write/act, blank = no access. Enforced server-side at the Engine API and mirrored in the UI;
the UI never offers an action the signed-in role cannot take. This matrix is the single source of truth and
matches `07_RBAC_Developer_Spec` §4/§5.

| Area / screen | Lead | Approver | Operator | Blue/SOC | Viewer/Auditor | Admin |
|---|:--:|:--:|:--:|:--:|:--:|:--:|
| Dashboard (program + engagement, content varies by role) | R | R | R | R | R | R |
| Portfolio / Overview | R | R | R | R | R | R |
| Scope & RoE define | W | | | | | |
| Scope & RoE sign (1 of 2) | W | W | | | | |
| Objectives | W | R | W | R | R | R |
| Adversary profile | W | R | W | R | R | R |
| Live Run control | W | R | W | R | R | |
| HALT (deconfliction) | W | W | | | | |
| Approve destructive action | | W | | | | |
| Detection / scorecard read | R | R | R | R | R | |
| SOC annotate detection | W | | | W | | |
| Findings / Test-cases / Evidence read | R | R | R | R | R | R |
| Report generate / export | W | | W | | | |
| Report QA comment | W | R | R | R | R | |
| Retest | W | R | W | R | R | |
| Audit log read + export | R | R | | | R | |
| Admin (users, model, integrations, catalog, settings) | W | | | | | W |

The matrix derives from the engine capability model: a lead carries the admin flag; an operator runs and may
generate/export a report but cannot sign scope or approve a destructive action; an approver signs and
approves but cannot operate; signing scope needs a lead and an approver who are different people. Detection
**annotation** is restricted to Blue/SOC and Lead; every other role's detection access is read-only.

---

## 2. Core feature: detection & purple-team measurement

This is the Command Center's headline capability and the reason detection lives here, not in the engine.

### 2.1 SIEM/EDR integration (Admin-configured)
- Connectors for the bank's stack: Splunk, Microsoft Sentinel, Elastic, CrowdStrike, QRadar, and a generic
  webhook/syslog bridge. Push is preferred (the SIEM forwards matching alerts to the CC); pull/query is a
  fallback where push is not available.
- Each connector is configured once by Admin (endpoint, credential by reference, index/query, field map) and
  enabled per engagement at RoE time. Two-level model: integrated at Admin, enabled per engagement.
- Credentials are stored by reference (secret-manager handle), never inline. All calls are server-side POST,
  never GET with secrets in the URL.

### 2.2 Correlation (CC-side, the math)
The Command Center pulls the engine's ATT&CK-tagged action log via `GET /run/actions` and correlates each
action against ingested SIEM/EDR signals on a time, target, and technique basis, classifying every action
as:
- **Prevented:** the control blocked it (the action failed at a control boundary).
- **Detected:** a signal fired that maps to the action (with the time it fired).
- **Missed:** the action succeeded and no signal maps to it.

From this it derives MTTD (per action and aggregate), ATT&CK coverage and gaps, and, from SOC response
annotations (2.3), a response-time metric distinct from MTTD. All correlation logic is in the Command
Center; the engine contributes only the action log.

### 2.3 Purple-team scorecard and SOC annotation
A live and post-run scorecard: prevented/detected/missed counts, MTTD distribution, an ATT&CK heat-map of
coverage versus gaps, and per-technique detail. SOC analysts (and the Lead) annotate each detection (seen,
triaged, response action taken, and the time of that response); no other role can annotate. Those
annotations turn the scorecard into the incident-detection and response-time deliverable the RFP asks for,
and feed the response-time metric.

---

## 3. Screen specification

Each screen lists its purpose, the source it consumes (Engine API endpoint or CC-side), and the role gate.

### Workspace
- **Dashboard (program, role-aware).** The landing analytics view across all engagements, rendering a
  different dashboard per role: executive for Lead/Admin (engagements in flight, detection and MTTD trends,
  findings by severity, ATT&CK coverage by tactic, prevented/detected/missed, approvals, retest SLA),
  operational for Operator (active runs and objective progress), governance for Approver (approvals queue and
  RoE awaiting signature), detection for Blue/SOC (detection and MTTD trends, outcomes, top gaps), and
  assurance for Viewer/Auditor (findings by compliance framework, out-of-scope blocked, evidence integrity).
  Sliceable by time range, engagement, severity, and tactic; every tile recomputes on a slice. *Source:*
  CC-side aggregation (composed from `GET /engagement`, `GET /findings`, `GET /run/actions` joined to CC
  detection/MTTD/retest state). *Role:* all (content varies by role).
- **Home / Portfolio.** One rolled-up row per engagement (status, objective progress, detection summary,
  findings count). *Source:* `GET /engagement`. *Role:* all.
- **New-engagement wizard.** Target & scope, objectives, an adversary-emulation profile (threat-intel-led
  scenario selection), tool enablement, SIEM/EDR enablement, schedule. *Source:* `POST /engagement`,
  `POST /engagement/:id/objective`; CC integration registry. *Role:* Lead/Operator.

### Engagement
- **Scope & RoE sign-off** (the spine). Scope builder (host/CIDR/URL/domain), enabled tools, technique
  allow/deny, execution windows, destructive to approval, and a dual-control signature (lead plus approver)
  that freezes the RoE; version and diff. *Source:* `POST /roe/activate`, `GET /roe/policy`. *Role:* Lead +
  Approver.
- **Engagement dashboard.** The single engagement at a glance, role-emphasised: mission, detection rate,
  MTTD, findings, the objective-progress rail, the outcomes donut, and a role panel (OPSEC for the operator,
  approvals for the approver, SOC response for Blue/SOC). *Source:* CC-side aggregation over
  `GET /engagement/:id`, `GET /findings`, `GET /run/actions`, `GET /engagement/:id/opsec` + CC detection
  state. *Role:* all.
- **Objectives.** Objective CRUD with success criteria and progress. *Source:* `POST /engagement/:id/objective`
  (create/edit), `GET /engagement/:id/objectives` (list + status). *Role:* Lead/Operator write; others read.
- **Live Run console** (offence and detection side by side):
  - *Offence:* objective-progress rail with the attack-path graph (planner frontier highlighted, quieter
    alternative dashed), the live action feed (gated, paced, ATT&CK-tagged, hover for command and output,
    red rows for denied attempts), the OPSEC noise-vs-budget meter, the ATT&CK kill chain as it builds,
    approvals queue, and a prominent HALT (deconfliction). The Live Run shows the reduced, reused action
    stream inline; the full Engine console (CyberStrike native + RTL overlay) is a separate linked screen,
    operator/lead only.
  - *Detection overlay (CC):* as SIEM/EDR signals arrive, each action in the feed is marked
    prevented/detected/missed in near-real-time, with the detection latency, plus a running tally and live
    MTTD.
  - *Source:* `WS /run/stream` + `GET /run/actions` + `GET /attackpath` + `GET /engagement/:id/opsec`,
    `POST /deconflict/halt`; CC correlation against the SIEM/EDR feed. *Role:* Operator/Lead drive;
    Blue-team/SOC read the overlay; HALT: Lead/Approver.
- **Findings & vulnerabilities.** The engine's confirmed findings, browsable **by finding and by asset**,
  each with tamper-evident evidence, business impact, and the vuln lifecycle (triage, enrich, status, dedup).
  *Source:* `GET /findings`. *Role:* all read; triage Lead/Operator.
- **Detection / Purple-team scorecard** (core). Prevented/detected/missed, MTTD, response time, ATT&CK
  coverage and gaps, per-technique detail, SOC annotations. Every metric drills down to the evidence behind
  it (explain every number). *Source:* CC correlation (engine action log x SIEM/EDR). *Role:* all read;
  annotate Blue-team/SOC and Lead.
- **Test-case register.** The engine's pass/fail/blocked control-efficacy register (pass = prevented or
  detected, fail = reached and missed), each case with reproduction steps and its evidence. This is the
  structured proof a bank audit asks for. *Source:* `GET /report/testcases`. *Role:* all read.
- **Evidence.** The chain-of-custody view: each artifact with its SHA-256 and the sealed manifest hash, and
  a one-click verify that fails if anything was edited, reordered, or deleted. *Source:* `GET /evidence`,
  `GET /evidence/verify`, `GET /evidence/manifest`. *Role:* all read; attach/purge Lead/Operator.
- **Red-team report.** The CC assembles the final deliverable: engine offence (objectives, kill chain,
  per-category risk-rated findings with business impact and evidence) plus the CC detection section
  (scorecard, MTTD, response time, SOC recommendations), a prioritised remediation roadmap (owner, target
  date), and a compliance-mapping matrix (PCI DSS, ISO 27001, OWASP, ATT&CK). A QA workflow (comment,
  resolve, change-track) and versioned snapshots with compare; metrics and the RoE attestation are derived
  and locked, narrative is editable. Templates, branding, export (PDF/DOCX). *Source:* `GET /report/offence`
  (engine) + CC detection and roadmap. *Role:* generate/export Lead + Operator; all read; QA comment any
  role per the matrix.
- **Retest.** Tracks a revalidation cycle keyed to the original finding IDs: each finding carries a retest
  state (open, retest-pass, retest-fail) and the retest date, so closure is evidence-backed. *Source:* CC
  retest state over `GET /findings`. *Role:* Lead/Operator update; all read.

### Governance
- **Approvals queue.** Pending high-risk actions awaiting white-cell approval. *Source:* permission ask /
  approve-deny. *Role:* Approver.
- **Audit log.** Immutable decision trail (gate verdicts, sign-offs, model calls, and CC-side detection
  config and annotation events). Filter by date/effect/target; CSV export. *Source:* `GET /audit`,
  `GET /audit/export` + CC audit. *Role:* Auditor/Lead/Approver.

### Admin
- **Users & RBAC.** Assign roles (including the Blue-team/SOC and Viewer/Auditor roles); view capabilities;
  define custom roles as a named subset of the permission catalog. Identity from the bank IdP, one IdP group
  per role. *Role:* Admin.
- **Integrations** (core, detection lives here). SIEM/EDR connectors (Splunk/Sentinel/Elastic/CrowdStrike/
  QRadar/webhook), CMDB/asset inventory, Jira/ServiceNow, Slack/Teams, SSO/IdP. Integrated at Admin, enabled
  per engagement; secrets by reference; server-side POST. *Source:* CC integration registry; SIEM push to
  `POST /ingest/siem` (CC); findings to tickets via `POST /tickets` (CC). *Role:* Admin.
- **Tool catalog.** The integrated offensive tools (web/cloud/AD/mobile; Bolt/MCP), manifest and usability;
  add a tool; per-engagement enablement rides the signed RoE. *Source:* `POST /tools/list|register|disable|test`.
  *Role:* Admin.
- **Model & residency.** Split-plane (local / in-region Bedrock), region, redaction, fail-closed, per-task
  overrides. *Source:* `GET/POST /model/policy`. *Role:* Admin.
- **Retention, branding, licensing.** Retention/purge policy, white-label, entitlement. *Role:* Admin.

---

## 4. User journeys

1. **Arm.** The lead builds scope, objectives, and an adversary-emulation profile, enables tools and the
   SIEM/EDR connectors for this engagement, and the lead and an approver sign the RoE (dual control, step-up
   MFA, replay-protected). The RoE freezes.
2. **Run.** The operator starts the run. Live Run shows the gated, OPSEC-paced, ATT&CK-tagged action feed
   (offence) with the detection overlay filling in prevented/detected/missed live. High-risk actions pause
   for white-cell approval; the lead can HALT instantly.
3. **Measure.** The scorecard fills as correlation runs (prevented/detected/missed, MTTD, coverage). SOC
   analysts annotate detections and response actions, which produces the response-time metric.
4. **Review.** Findings confirmed with evidence and business impact; triage and dedup.
5. **Report.** The CC assembles the final red-team deliverable (offence plus detection, remediation roadmap,
   compliance mapping), applies the template and branding, and exports.
6. **Retest.** After remediation, the revalidation cycle is tracked against the original finding IDs until
   each is retest-pass or retest-fail.
7. **Audit.** Every decision, offensive gate verdicts and CC-side detection config and annotations, is in
   the immutable log; an auditor filters and exports.

### Journeys by role

- **Engagement Lead:** build scope, objectives, and the adversary profile; co-sign the RoE; operate the run;
  review findings and the test-case register; assemble and QA the report; track retest; read the audit log.
- **Operator:** set objectives and start/pause/stop the run; watch the action feed and attack-path graph;
  triage findings; generate/export reports. Cannot sign the RoE or approve a destructive action.
- **White-cell / Approver:** co-sign the RoE; monitor the approvals inbox during the run; approve or reject
  each destructive action with MFA; read the audit log. The trusted overseer who keeps the exercise safe and
  in scope, separate from whoever operates it.
- **Blue-team / SOC:** watch the Live Run detection overlay; annotate each detection (seen, triaged,
  responded); read the purple-team scorecard. No offensive control.
- **Viewer / Auditor:** read the report; filter and export the audit log; verify the evidence chain against
  its manifest. No run, objective, scope, or report-generation control.
- **Administrator:** configure users and RBAC, SIEM/EDR and other integrations, model and residency policy,
  the tool catalog, framework version, retention, branding, and licensing.

### Key flows

The engagement moves through a defined state machine. The two governance-critical flows are the dual-control
RoE sign-off and the in-run approval of a destructive action.

![Engagement state machine](../redhawk-0.1/redhawk/diagrams/09-state.png)

![RoE dual-control sign-off](../redhawk-0.1/redhawk/diagrams/10-roe-signoff.png)

![In-run approval flow](../redhawk-0.1/redhawk/diagrams/11-approval.png)

---

## 5. Integrations

All are Command Center-side connectors configured by Admin:
- **SIEM/EDR** (Splunk/Sentinel/Elastic/CrowdStrike/QRadar/webhook): the detection bridge, push preferred.
  This is the core detection integration and it exists only in the CC. The SIEM posts to `POST /ingest/siem`
  (CC).
- **CMDB / asset inventory:** scope source for the new-engagement wizard.
- **Ticketing** (Jira/ServiceNow): findings to tickets (`POST /tickets`, CC-side).
- **Chat** (Slack/Teams): run alerts, approval prompts, HALT notices.
- **SSO/IdP** (SAML/OIDC): identity and role mapping, one IdP group per Redhawk role.

Secrets are stored by reference; all outbound calls are server-side POST; each integration is integrated at
Admin level and enabled per engagement.

---

## 6. Non-functional requirements

- **Source-visible & bank-owned:** the bank receives, sees, maintains, and extends the Command Center
  source. If the provider disappeared, the bank can continue to operate it.
- **Multi-tenant isolation:** every engagement and record scoped by tenant; tenant A cannot read tenant B.
- **Immutable audit:** every governed decision and detection-config/annotation event appended; exportable.
- **Residency:** the CC runs in the bank's enclave. It drives the engine's residency policy and never sends
  confidential content outside the sovereign boundary.
- **Evidence integrity:** findings confirmed by the engine's differential engine; evidence is tamper-evident
  (SHA-256 hash chain, one manifest hash) and verifiable in the Evidence view.
- **Explain every number:** no metric is shown without a definition and a drill-down to the evidence behind
  it; a detection rate links to the actions that got through.
- **Accessibility & i18n:** a bank-facing app (WCAG 2.1 AA, EN plus Hindi). UI chrome and bank-authored
  content are localised; engine-canonical tokens (tool names, ATT&CK/CVE ids, hashes) stay canonical.
- **Security:** RBAC enforced at the API; secrets by reference; POST not GET; CSRF and session hardening;
  least-privilege SIEM/EDR credentials; step-up MFA for sign/approve (single action, 5-minute freshness,
  single-use nonce); session 8h idle / 12h absolute.

---

## 7. How the Command Center binds to the Engine API

The CC consumes, from the Engine API: engagement and objectives (`GET /engagement/:id/objectives`); the
attack-path read (`GET /attackpath`); RoE activate/policy (`POST /roe/activate`, `GET /roe/policy`) and
deconflict-halt; the live action stream (`WS /run/stream`) and the action log (`GET /run/actions`); confirmed
findings (`GET /findings`); the evidentiary spine (`GET /evidence`, `/evidence/verify`, `/evidence/manifest`)
and the test-case register (`GET /report/testcases`); the offence report (`GET /report/offence`); model
policy, calls, and providers; governed tool management (`POST /tools/*`); and audit (`GET /audit`,
`GET /audit/export`). It performs on its own side, with no engine involvement: dashboard aggregation,
SIEM/EDR ingestion (`POST /ingest/siem`), detection correlation, ATT&CK-coverage computation, the purple-team
scorecard, ticketing (`POST /tickets`), final report assembly (roadmap and compliance mapping), QA workflow,
and retest tracking. The boundary is clean: the engine exposes offence and the action log; the Command Center
turns it into a defender assessment and a deliverable.

---

## 8. Phased backlog (deferred, not cut)

These manager-layer features are expected over time but are deliberately not day-one; the original phased
delivery places them in Phase 2 to 3. They are named here so the scope boundary is explicit.

- **Template Library:** reusable objective sets, scope templates (for example an RBI-TLP-aligned external
  scope), and report templates, to speed the next engagement and enforce consistency. (The working Library
  screen exists; functional template instantiation is the deferred part.)
- **White-label client portal:** a read-only external view for the bank's own clients or stakeholders
  (findings, report visuals, remediation status only; no run controls, no scope editing).
- **Scheduler:** engagement windows and recurrence managed on a calendar, beyond the per-engagement schedule
  set in the wizard. Scheduled runs execute under a bounded, non-interactive scheduler service principal
  (`run` + `set_obj` only) and always require a pre-signed, dual-control RoE — a scheduled run can never arm
  its own scope.

---

## 9. Delivery

The Command Center ships source-visible on top of the licensed engine, deployed inside the bank's
ring-fenced enclave with the bank's own reasoning model and security stack. It is the component that
satisfies the bank's ownership and independence requirement.

---

## Appendix — Changes from v0.1

v1.0 is a finalization pass, not a scope change. Relative to v0.1 (14 Nov 2026):

- **API references aligned to the canonical Engine API:** `GET /roe/active` → `GET /roe/policy`;
  `GET /audit/export` → `GET /audit` + `GET /audit/export`; objective reads pinned to
  `GET /engagement/:id/objectives`; dashboards stated as CC-side aggregation (not an engine endpoint).
- **RBAC corrected to the matrix:** report generate/export is **Lead + Operator** (Viewer is read-only, not
  a report generator); detection **annotation** is **Blue/SOC + Lead** only. Role table and journeys updated
  to match.
- **Resolved open items folded in:** Live Run inline stream vs separate linked console; EN/Hindi i18n scope;
  one-IdP-group-per-role; step-up MFA window; scheduler service-account model.
- **Diagram paths** repointed to `../redhawk-0.1/redhawk/diagrams/` (images unchanged).

Full rationale for every change: [`Finalization_Decisions_v1.0`](Finalization_Decisions_v1.0.md).
