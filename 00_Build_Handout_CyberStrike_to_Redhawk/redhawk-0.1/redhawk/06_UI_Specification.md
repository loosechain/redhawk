# Redhawk UI Specification

**Version 0.1 · 14 Nov 2026**

**One document for the whole interface.** This specification is the single reference for what Redhawk looks
like and how a user moves through it. It names the three UI surfaces and who owns each, states plainly what
comes from CyberStrike and what is new, tags every screen by how it is built, and walks the flows and
journeys by role. The two PRDs (`01_Engine_PRD`, `02_CommandCenter_PRD`) specify the requirements and the
Architecture Paper (`04`) specifies the planes; this document specifies the surfaces that sit on top of them.
It is grounded in the Technical Response, the bank RFP, and the real CyberStrike source (the `ui`,
`session-ui`, `protocol`, and `sdk` packages).

---

## 1. Purpose and scope

Redhawk is a bank-facing red-team platform built on the CyberStrike engine, which the vendor owns. It is
delivered in two parts: a closed, licensed **Engine** (CyberStrike plus the Redhawk red-team layer, the RTL),
and a source-visible, bank-owned **Command Center** that operates the engine over one versioned API.

This document covers every pixel a human sees, across both parts. It does not restate the module internals
(see `01`) or the plane and seam design (see `04`); it references them where a screen depends on them.

Three questions drive the whole specification, and each later section answers one of them for a given screen:

- Where does this surface live, and who is allowed to see it?
- Is it CyberStrike's own UI, CyberStrike reskinned, or something built new for the bank?
- How does a user reach it, and what do they do there?

---

## 2. The three surfaces

Redhawk has exactly three UI surfaces. They are separated by ownership and by audience, not by technology:
all three speak only to the Engine API, and all three draw from the same CyberStrike v2 design system.

![UI surfaces and ownership](diagrams/13-ui-surfaces.png)

**Surface 1, the Engine console (CyberStrike native).** This is CyberStrike's own operator interface: a live
agent-session stream in which each sub-agent reasons, calls tools, and reports results. It is part of the
closed engine and is held in source escrow. It is used by the Redhawk delivery operator, not by the bank, and
it is never the bank's primary surface. Redhawk's red-team layer adds a thin set of inline governance markers
to this stream (see section 4); the console therefore shows offence and governance together, in one view, in
CyberStrike's own visual language.

**Surface 2, the RTL overlay.** The red-team layer is a control layer, not an application of its own. It does
not open a separate window. It expresses itself in two places only: as inline markers woven into the Engine
console stream (a denied action, an OPSEC hold, an ATT&CK tag, an evidence hash, a model-routing note), and as
structured records on the Engine API that the Command Center reads. The overlay is the first of those two:
the governance layer made visible inside the operator's session, in the agent's own language.

**Surface 3, the Command Center.** This is the bank's surface. It is bank-owned and source-visible, and it is
where every bank role does their work: arming an engagement, approving actions, reading the purple-team
scorecard, verifying evidence, and signing off reports. The Command Center does not reach into the engine; it
consumes the Engine API and the same websocket stream the console consumes, and it reuses CyberStrike's UI
component packages, reskinned to one bank theme, so that the parts that come from the engine do not stand out.

| Surface | Owns (draws) | Lives in | Who sees it |
|---|---|---|---|
| Engine console | The raw offence session, the agent stream | Engine (closed, escrow) | Redhawk operator; internal only |
| RTL overlay | Gate, OPSEC, ATT&CK, evidence, routing markers | Woven into the console; records on the API | Operator (in console); auditor (in CC) |
| Command Center | The governed bank surface, all bank screens | Command Center (bank-owned) | All bank roles |

The rule that keeps these clean: the engine produces, the Command Center governs and presents. Detection, SIEM
and EDR correlation, ticketing, and client reporting are all Command Center features; the engine never
connects to a SIEM. This boundary is specified in `01` and `04` and is honoured by every screen below.

---

## 3. What is CyberStrike (the native surface)

CyberStrike is not a command-line tool. It ships a rich, modern operator UI built as a set of packages, and
Redhawk reuses that UI rather than reinventing it.

**The design system.** CyberStrike's `packages/ui` carries a mature v2 design system: a full set of
CSS-variable design tokens (a neutral grey scale, a blue accent, semantic state colours for success, warning,
danger and info, agent-role colours, and elevation shadows), the Inter typeface, and 258 components. Because
the whole system is driven by CSS variables, it can be retoned to a different brand by swapping the variable
values, with no change to the components themselves. This is the technical basis for the reskin in section 6.

**The operator UI.** CyberStrike's `packages/session-ui` renders the operator's working view: an agent-session
stream. A primary orchestrator agent delegates to specialist sub-agents (web and API, internal network, cloud,
reverse engineering, and so on), each shown with an agent-role colour. Each tool the agent runs is a status
block: a progress indicator that resolves to a result, the tool name, a short status line, the output, and a
result badge. A compact message-nav rail marks the turns for quick navigation. These are the real components
(`tool-status-title`, `basic-tool`, `message-nav`), reproduced faithfully in the prototype.

**The API and client.** CyberStrike's `packages/protocol` and `packages/sdk` define the typed API and the
websocket client. This is what both the console and the Command Center talk to; it is the single contract
between the surfaces.

In the prototype, the **Engine console** screen (under "This engagement") is this native surface, reproduced in
plain HTML from CyberStrike's real tokens and component structure. It is a faithful port, not a running
instance of the engine's framework; in the product the Command Center mounts the actual component packages
against the bank token theme.

---

## 4. What the red-team layer adds (the overlay)

On its own, CyberStrike is an offence engine. Redhawk's red-team layer (the RTL, modules M1 through M9,
specified in `01`) turns raw offence into a governed, evidence-producing, bank-grade engagement. Most of that
work is invisible control logic: gates, planners, loggers, routers, and governors. Where a human sees it, it
appears as inline markers in the console stream, drawn in the agent's own visual language so they read as part
of the session rather than as a bolt-on.

Five markers appear in the Engine console, each tied to a module:

- **RoE gate (M1).** When an agent reaches for a target outside the signed scope (for example a named
  carve-out such as the cardholder database), the action is denied before it is invoked and the denial is
  logged. The console shows a red gate card inline, exactly where the agent tried to act. This is
  deny-by-default made visible.
- **OPSEC hold (M4).** When the governor judges an action too noisy for the agreed budget or window, it defers
  or throttles it. The console shows an amber hold note with the reason.
- **ATT&CK tag (M3).** Every tool block carries its ATT&CK technique id, so the operator and, later, the
  purple-team scorecard can map offence to a common framework.
- **Evidence hash (M5).** Each action is stamped into the tamper-evident spine. The console shows a short
  hash-receipt line tying the action to the manifest, so the chain is visible as it is written.
- **Model route (M7).** When a reasoning step is routed to the on-prem model under the bank's residency rules,
  with prompt context redacted at egress, the console notes the route.

The same events exist as structured records on the Engine API. That is what lets the Command Center present
them as first-class screens (scope and RoE, the scorecard, evidence, the audit log) without ever touching the
engine's internals. The overlay and the Command Center screens are two renderings of the same governed events:
one in the operator's session, one for the bank.

---

## 5. What is new (the Command Center)

The Command Center is the net-new, bank-owned part of the product. It is the surface the bank lives in, and it
is specified in full in `02`. Its job is to turn the engine's governed events and records into the screens a
regulated bank needs: program and engagement dashboards, scope and rules-of-engagement authoring and signoff,
dual-control approvals, the purple-team scorecard that correlates offence against the bank's own detection,
findings and evidence review, report authoring and retest, an audit log, and administration of users, roles,
integrations, model and residency, tools, and assets.

Crucially, "new" does not mean "built from scratch". Where the Command Center shows a live session or a stream
of actions, it reuses CyberStrike's stream components, reskinned. Where it shows findings, evidence, or test
cases, it wraps engine records in bank-facing screens. Only the governance screens that have no engine
equivalent (dashboards, scope and RoE authoring, approvals, administration) are genuinely net-new. Section 7
tags every screen on this spectrum.

---

## 6. Design system and the reskin

Redhawk uses one design system, CyberStrike's v2, retoned to a bank theme. The engine's native look is a blue
accent over a neutral grey scale; the bank theme is the Redhawk warm red over the same neutrals. Because both
are expressed as the same CSS variables, the identical components render in either skin with no structural
change.

![Component reuse map](diagrams/14-component-reuse.png)

**Token mapping.** The reskin is a value swap on a small set of variables: the accent, the agent-role colours,
and a few surface tints. Semantic state colours (success green, warning amber, danger red) are deliberately not
rebranded; a denial is red and a pass is green in either skin, because those carry meaning, not brand.

**Proof in the prototype.** The Engine console carries a live skin toggle, "CyberStrike native" and "Bank
skin". Flipping it retones the entire session view, agent avatars, the message-nav, the accents, while the
component structure, the tool blocks, the ATT&CK tags, and the governance markers stay exactly the same. This
is the whole-product argument made concrete: the engine's UI is real and rich, it is reusable, and it reskins
cleanly into the bank surface so that nothing from the engine stands out.

**Typography and spacing.** Inter throughout, with a monospace face for tool names, commands, and hashes.
Elevation shadows and radii are taken from the v2 system. The Command Center chrome (rail, top bar, cards)
uses the same tokens, so the engine-derived screens and the net-new screens share one visual language.

---

## 7. Screen inventory

Every Command Center screen, with its build classification and a one-line layout note. The classification is:

- **reuse-engine-component**, the screen is largely CyberStrike's own components, reskinned;
- **wrapped**, the screen presents engine records or streams inside a bank-facing frame with added controls;
- **net-new**, the screen has no engine equivalent and is built for the Command Center.

| Screen | Section | Class | Layout note |
|---|---|---|---|
| Engine console | This engagement | reuse-engine-component | CyberStrike session stream plus RTL overlay markers; skin toggle. |
| Program dashboard | Program | net-new | Role-aware KPI tiles, trend and coverage charts, approvals and retest queues; sliceable by range, engagement, severity, tactic. |
| Portfolio | Program | net-new | Card or table of all engagements with status, phase, and objective progress. |
| Scheduler | Program | net-new | Calendar and list of planned and recurring engagements with windows. |
| Engagement dashboard | This engagement | net-new | Single-engagement rollup: phase, objectives, detection rate, open findings. |
| Scope and RoE | Arm | net-new | Target and carve-out lists, allow and deny techniques, deny-by-default simulator, versioned signoff with dual control. |
| Objectives | Arm | wrapped | Prioritised objective list seeded by the engine's attack-path planner (M2); bank edits and reorders. |
| Adversary profile | Arm | net-new | Actor selection that seeds objectives and scenario into the engine. |
| Live Run | Run | wrapped | Engine action stream (reused session components) plus bank run controls: pause, stop, and HALT deconfliction. |
| Approvals | Run | net-new | Dual-control queue (M8); replay-protected, MFA-gated sign and approve. |
| Purple-team scorecard | Measure | net-new | Detection correlation per ATT&CK tactic and technique, built from engine tags (M3) and the action log (M5) against the bank's SIEM and EDR. |
| Findings | Review | wrapped | Engine findings presented by asset and by severity, with triage and ticketing. |
| Test-cases | Review | wrapped | The engine's test-case register (M5) as a bank-readable table. |
| Evidence | Review | wrapped | The evidentiary spine (M5) with one-click chain verification. |
| Report | Report | net-new | Report authoring, QA, snapshot compare, and client-portal preview; takes the engine's deterministic offence report (M6) as input. |
| Retest | Report | net-new | Re-run of prior findings with before and after detection status. |
| Audit log | Governance | wrapped | The engine action log (M5) as an immutable, exportable record. |
| Users and roles | Admin | net-new | RBAC administration over the engine's role model (M8); custom roles. |
| Integrations | Admin | net-new | SIEM, EDR, and ticketing connectors; Command Center only, secrets by reference. |
| Model and residency | Admin | wrapped | Residency and model-routing configuration (M7), with per-task overrides. |
| Tool catalog | Admin | wrapped | The engine tool registry (M9) with version pinning. |
| Library | Admin | net-new | Reusable objective and scenario templates. |
| Assets | Admin | net-new | Asset inventory used to populate scope. |
| Settings | Admin | net-new | Theme, language, API keys, and account. |

Across the inventory, one screen is pure reuse, six wrap engine records or streams, and the rest are net-new
governance. This is the shape of the whole product: a small, faithful reuse of the engine's UI at the points
where the bank watches offence happen, and a large, net-new governance surface everywhere else.

---

## 8. Information architecture

The Command Center is organised around the engagement lifecycle, not around a flat menu. The rail carries a
program level (dashboard, portfolio, scheduler), the current engagement (its dashboard and the Engine console),
the lifecycle phases (Arm, Run, Measure, Review, Report), and then governance and administration. A lifecycle
stepper repeats the phase sequence at the top of each engagement screen so a user always knows where they are.

![Command Center screen map](diagrams/15-screen-map.png)

Navigation is role-filtered: a user sees only the screens their role permits (section 9). The top bar carries
global search, the engagement selector, the role indicator, language (English and Hindi), notifications, and
the theme control.

---

## 9. Flows and journeys by role

Redhawk serves six roles. Each sees a different default dashboard and a different slice of the rail, and each
owns different steps of the lifecycle.

| Role | Primary job | Sees |
|---|---|---|
| Engagement lead | Plans and runs the engagement | The full lifecycle, program and engagement dashboards |
| Approver (white-cell) | Authorises scope and high-risk actions | Scope and RoE signoff, approvals queue |
| Operator | Executes the run | Live Run, Engine console, findings |
| Blue / SOC | Measures detection | Purple-team scorecard, findings by asset |
| Viewer / Auditor | Reviews and attests | Evidence, audit log, reports (read-only) |
| Administrator | Configures the platform | Admin screens, users and roles |

**The engagement lifecycle.** Every engagement moves through six phases, Arm, Run, Measure, Review, Report, and
Close. The state machine and its transitions are specified in `02` and shown here.

![Engagement state machine](diagrams/09-state.png)

**Key flow 1, arming an engagement (lead and approver).** The lead builds scope (targets, carve-outs, allowed
and denied techniques) and sets objectives seeded by the engine's planner. Scope is then signed under dual
control: the lead requests signoff and a white-cell approver countersigns, each with MFA, and the signoff is
replay-protected. Only a fully signed scope arms the engine.

![RoE signoff sequence](diagrams/10-roe-signoff.png)

**Key flow 2, approving an action mid-run (operator and approver).** During a run, an action that exceeds the
pre-authorised envelope raises an approval request. The operator continues other work while an approver
reviews and approves or rejects, again under replay-protected MFA. The engine gates the action at invocation
until the decision resolves.

![Approval sequence](diagrams/11-approval.png)

**Key flow 3, watching the run (operator).** The operator works in Live Run and, when they need the raw
session, the Engine console. Live Run reuses the engine's action stream; the console shows the full agent
session with the RTL overlay. A HALT control sends a deconfliction stop to all agents and records it in the
audit log.

**Key flow 4, measuring detection (Blue / SOC).** After or during a run, the SOC analyst opens the purple-team
scorecard. The Command Center correlates the engine's ATT&CK-tagged actions against the bank's SIEM and EDR to
show, per technique, whether the offence was detected, and surfaces the gaps. The engine is never connected to
the SIEM; the correlation is a Command Center function.

**Key flow 5, review, report, and attest (lead, viewer, auditor).** The lead reviews findings by asset and
severity, verifies the evidence chain, and authors the report from the engine's deterministic offence output.
A viewer or auditor reads the frozen report, the evidence, and the audit log. Retest re-runs prior findings and
shows the before and after detection status.

---

## 10. Component catalog

The components Redhawk reuses from CyberStrike, with their role in the Redhawk UI.

| Component | From | Role in Redhawk |
|---|---|---|
| Session stream | `session-ui` | The agent turn sequence in the Engine console and, in reduced form, Live Run. |
| Agent badge | `ui` v2 agent-role colours | Identifies each sub-agent (orchestrator, web and API, internal network). |
| Tool-status block | `session-ui` (`basic-tool`, `tool-status-title`) | Each tool invocation: indicator, name, status, output, result badge. |
| Message-nav | `session-ui` (`message-nav`) | The turn navigation rail. |
| State and severity pills | `ui` v2 state colours | Findings severity, objective status, run state, result badges. |
| Design tokens | `ui` v2 (`colors.css`, `theme.css`) | The one token set the whole product themes from. |

The RTL overlay markers (gate, OPSEC, hash, ATT&CK tag, model route) are drawn in the same token language and
sit inside the session stream, so they extend the catalog rather than departing from it.

---

## 11. Responsive and theme behaviour

The Command Center chrome collapses to a single column with a drawer rail at narrow widths. The Engine console
stream reflows within its container. Both themes (native and bank) are first-class and are driven by the token
set; the bank theme is the default for all bank-facing screens. Language switches between English and Hindi
from the top bar. The prototype demonstrates the bank theme by default and the native theme via the console
skin toggle.

---

## 12. Open items

- Confirm which bank roles, if any, are ever granted read access to the Engine console with the RTL overlay
  (for example an auditor wanting the raw session), versus console access staying operator-only.
- Confirm the Hindi coverage scope for engine-derived strings (tool names and techniques are kept in their
  canonical form; surrounding UI is localised).
- Validate the token mapping against the bank's own brand guide once provided, so the bank skin matches their
  house palette exactly.
- Decide whether Live Run embeds the full console session inline or links to the console as a separate screen
  (the prototype keeps them separate).
