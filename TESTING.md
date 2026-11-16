# Redhawk — testing guide

A hands-on walkthrough of the platform. Everything runs locally; no SSO, no external services.

## Start it

```bash
npm install
npm run dev
```

- Engine API → http://localhost:8787/v1 (auto-seeds demo data on first boot)
- Command Center → http://localhost:5173

Open **http://localhost:5173**. Sign in with any account below — password **`redhawk`** for all.
The login screen has one-click quick sign-in for each role.

| Account | Role | Can |
|---|---|---|
| `lead@acme-bank.test` | Engagement Lead | everything (plan, sign, operate, admin) |
| `approver@acme-bank.test` | White-cell / Approver | co-sign RoE, approve destructive actions |
| `operator@acme-bank.test` | Operator | run the engine, set objectives, report |
| `soc@acme-bank.test` | Blue-team / SOC | detection overlay + scorecard + annotate |
| `auditor@acme-bank.test` | Viewer / Auditor | read reports, read/export audit, verify evidence |
| `admin@acme-bank.test` | Administrator | users, integrations, model, catalog, settings |

Two engagements are seeded:
- **Q4 Red-Team — Payments** — *armed* (RoE already signed & frozen), ready to run.
- **Retail Banking External PT** — *RoE pending* (draft), to exercise dual-control sign-off.

> Reset to a clean state any time: **Admin → Retention & branding → Reset demo data**, or `npm run seed`.

## The 10-minute tour

### 1. Run the engine (Operator)
Sign in as **operator**. Go to **Live Run** (engagement = Q4 Red-Team — Payments) and click **Start**.
Watch:
- the **action feed** fill with gated, ATT&CK-tagged actions;
- the **attack-path** card show the planner frontier (`weight = confidence × (1 − cost)`);
- the **OPSEC meter** consume the noise budget;
- the **detection overlay** mark each action prevented/detected/missed live.

You'll see action #4 (`nmap → vault.acme-bank.test`) turn **red/denied** —
*"resolves into exclusion cidr 10.0.9.8/29"*. That's **resolve-before-match**: the hostname
resolves into an excluded range, so the gate denies it before it runs.

The run then **pauses** on a destructive action (`mimikatz`, awaiting approval).

### 2. Approve a destructive action (Approver)
Sign out, sign in as **approver**. Go to **Approvals** (or the Live Run feed). Click **Approve** →
a **step-up MFA** modal appears → confirm. The run continues. (The approver must be a *different*
person from whoever started the run — separation of duties.)

Try the **Engine console** (Operator/Lead) for the full technical log with the M7 model-plane,
M1 gate, and M5 evidence annotations per action.

### 3. Measure detection (SOC)
Sign in as **soc**. Go to **Purple-team scorecard**: prevented/detected/missed, MTTD, ATT&CK
coverage. Scroll to **per-action detail** and annotate a detection (mark seen / triaged / log a
response action) — the **response-time** metric fills in.

### 4. Evidence & audit (Auditor)
Sign in as **auditor**. 
- **Evidence** → click **Verify chain now** → "✓ chain intact". (Every artifact is SHA-256
  hash-chained; any tamper breaks it.)
- **Audit log** → every gate verdict, sign-off and approval, with "✓ chain intact"; **Export CSV**.

### 5. Report (Lead/Operator)
Sign in as **lead**. Go to **Report**:
- edit the **engagement narrative** (metrics and the RoE attestation stay locked);
- **Lock snapshot** twice and **compare** versions;
- add a **QA comment**;
- **Export deliverable** (downloads a self-contained HTML report).

### 6. Dual-control sign-off (Lead + Approver)
Switch engagement to **Retail Banking External PT**. As **lead**, go to **Scope & RoE** →
**Sign with step-up MFA**. Then sign in as **approver** and provide the **second** signature →
**Activate (freeze RoE)**. The engagement is now armed. (The same person cannot sign twice;
changing the scope voids signatures.)

### 7. Governance extras
- **Scheduler** — schedule a run; "run now" on the armed engagement starts under the bounded
  scheduler service principal; on the draft-RoE engagement it's **blocked** ("a scheduled run can
  never arm its own scope").
- **New engagement** wizard and the **Template Library** ("use in new engagement" pre-fills it).
- **Admin → Model & residency** — take the frontier provider *down* and start a run; M7 falls back.
- **Admin → Integrations** — add a SIEM connector (credential stored by reference), enable per engagement.
- **Client portal** — a branded, read-only stakeholder view (findings, outcomes, remediation).
- **Admin → Retention & branding** — change the brand name/accent; it applies live.

## What's real vs simulated

The RTL (gate, evidence spine, RBAC, dual-control, OPSEC, ATT&CK engine, model routing) is **real
code**. The offensive tool execution is a **scripted scenario** standing in for CyberStrike (not in
this repo), feeding the real gate and evidence spine. See the README and `00_Build_Handout…`.
