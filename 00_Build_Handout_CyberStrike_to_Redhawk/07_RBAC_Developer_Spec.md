# Redhawk RBAC — Developer Specification

**How access control works, and how to build it**

Version 0.1 · 14 Nov 2026 · Internal, for the engineering team

This is the build spec for role-based access control across Redhawk. It is the developer-facing
companion to the engine module **M8 (RBAC and dual-control)** in `01_Engine_PRD` and the roles and
access matrix in `02_CommandCenter_PRD` §1. Where this document and a PRD disagree, the PRD wins;
tell the author so we fix it here.

---

## 1. The model in one minute

- A **principal** (a signed-in user, or a service account) is assigned exactly one **role**.
- A role grants a set of **permissions** (we also call them capabilities).
- A **permission** allows a class of **actions** on **resources** (an engagement, a scope, a run, a
  report, the audit log, admin settings).
- Access is **deny-by-default**: no permission, no action. There is no implicit allow.
- RBAC is enforced **server-side at the Engine API**. The Command Center UI only *mirrors* it (hides
  what you cannot do); the UI is never the thing that enforces.
- Two sensitive actions, **signing a scope** and **approving a live action**, need more than a
  permission: they need **dual control** and a **step-up MFA** (Section 7).

One line to remember: **the UI hides, the API decides, the engine refuses.**

---

## 2. Roles

Six built-in roles. Identity comes from the bank's IdP (SAML / OIDC); the IdP group maps to one
Redhawk role. Custom roles are allowed (Section 9).

| Role key | Name | Exists to |
|---|---|---|
| `lead` | Engagement Lead | Plan and run engagements end to end; also carries admin. |
| `approver` | White-cell / Approver | Authorise: co-sign scope and approve high-risk actions. Cannot operate. |
| `operator` | Operator | Run the engine and set objectives. Cannot sign scope or approve. |
| `blue` | Blue-team / SOC | Read the detection overlay and scorecard, annotate detections. No offensive control. |
| `viewer` | Viewer / Auditor | Read reports; read and export the audit log and evidence. No run control. |
| `admin` | Administrator | Users and RBAC, integrations, model and residency, tool catalog, tenant settings. |

---

## 3. Permission catalog

These are the only permission keys. A role is a set of these.

| Permission | Allows | Notes |
|---|---|---|
| `run` | Start, pause, stop and drive a live run; open the Engine console | The act of operating the engine. |
| `set_obj` | Create an engagement; set and edit objectives and adversary profile | |
| `define_roe` | Author scope and rules of engagement (targets, carve-outs, allow/deny techniques) | Authoring only, not activating. |
| `sign_roe` | Co-sign a scope (one signature of two) | Dual control + MFA (Section 7). |
| `approve` | Approve or reject a single high-risk / destructive live action | MFA; cannot approve own action. |
| `read_report` | Read findings, test-cases, evidence, reports | The baseline read grant. |
| `read_audit` | Read and export the audit log and the evidence chain | For independent audit. |
| `read_detection` | Read the detection overlay and purple-team scorecard; annotate detections | SOC side only. |
| `admin` | Users/RBAC, integrations, model and residency, tool catalog, tenant, retention, licensing | |

`HALT` (deconfliction kill-switch) is not a separate permission: it is available to any principal
holding `sign_roe` (lead or approver), so a run can always be stopped by an authorised person.

---

## 4. Role to permission matrix

This is the source of truth for the built-in roles. Build it as data, not as `if role == ...`.

| Permission | lead | approver | operator | blue | viewer | admin |
|---|:--:|:--:|:--:|:--:|:--:|:--:|
| `run` | ✓ | | ✓ | | | |
| `set_obj` | ✓ | | ✓ | | | |
| `define_roe` | ✓ | | | | | |
| `sign_roe` | ✓ | ✓ | | | | |
| `approve` | | ✓ | | | | |
| `read_report` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `read_audit` | ✓ | ✓ | | | ✓ | ✓ |
| `read_detection` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `admin` | ✓ | | | | | ✓ |

Read it as the literal config:

```json
{
  "lead":     ["run","set_obj","define_roe","sign_roe","read_report","read_audit","read_detection","admin"],
  "approver": ["sign_roe","approve","read_report","read_audit","read_detection"],
  "operator": ["run","set_obj","read_report","read_detection"],
  "blue":     ["read_report","read_detection"],
  "viewer":   ["read_report","read_audit","read_detection"],
  "admin":    ["read_report","read_audit","admin"]
}
```

---

## 5. Access matrix (role by screen)

What each role can do on each screen. **R** = read, **W** = write/act, blank = no access. This is
derived from the permissions above; it is here so UI and API devs agree on the same grid. Enforced at
the API, mirrored in the UI.

| Area / screen | Lead | Approver | Operator | Blue/SOC | Viewer | Admin |
|---|:--:|:--:|:--:|:--:|:--:|:--:|
| Dashboard (content varies by role) | R | R | R | R | R | R |
| Portfolio / Overview | R | R | R | R | R | R |
| Scope & RoE — define | W | | | | | |
| Scope & RoE — sign (1 of 2) | W | W | | | | |
| Objectives / Adversary | W | R | W | R | R | R |
| Live Run control | W | R | W | R | R | |
| HALT (deconfliction) | W | W | | | | |
| Approve destructive action | | W | | | | |
| Detection / scorecard | R | R | R | W | R | |
| Findings / Test-cases / Evidence | R | R | R | R | R | R |
| Report generate / export | W | | W | | | |
| Report QA comment | W | R | R | R | R | |
| Retest | W | R | W | R | R | |
| Audit log read + export | R | R | | | R | |
| Admin (users, model, integrations, catalog) | W | | | | | W |

---

## 6. Where it is enforced

Three gates. A request can pass the first and still be stopped by the third. Build all three; never
rely on only one.

1. **Command Center UI (mirror, not a gate).** The UI hides actions the signed-in role lacks, so
   users are not offered buttons they cannot use. This is usability, not security. Never trust it.
2. **Engine API (the authoritative decision).** Every request carries the principal's identity. The
   API resolves role → permissions and checks the required permission for that endpoint. No
   permission, `403`. This is the real RBAC boundary and the Model-2 ownership boundary.
3. **Engine, gate-at-invocation (M1 + M9).** Even for an authorised request, the engine re-checks at
   the moment a tool is invoked: is this action inside the signed scope, and is the authorising
   sign-off present and valid? This stops a permitted-but-out-of-scope action and means the gate
   cannot be bypassed by calling a tool directly.

> The engine does not trust the Command Center. It trusts the signed scope and the signed approvals,
> which it re-verifies itself. If the CC were compromised, the engine still refuses out-of-scope and
> unapproved actions.

---

## 7. Dual control, separation of duties, step-up MFA

These are hard rules, not configuration. Enforce them server-side.

- **Signing a scope needs two different people.** One `lead` or `approver` signs first, a *different*
  principal signs second. Same person cannot provide both signatures. Only a fully signed scope arms
  the engine.
- **An operator cannot approve their own action.** The approver of a live action must be a different
  principal from the one who triggered it.
- **Sign and approve require step-up MFA.** Holding the permission is not enough; the principal
  re-authenticates (MFA) at the moment of signing or approving.
- **Sign-offs are replay-protected.** Each sign/approve request is bound to a server-issued, single-use
  **nonce** and the specific resource version (scope version, or action id). A captured sign-off
  cannot be replayed, cannot be applied to a different scope version, and expires. Store the nonce,
  the signer, the resource version, and the timestamp on the sign-off record.
- **Bounded-scope guard.** A sign-off authorises *only* the exact scope/action it was issued for. If
  the scope changes after signing, the signature is void and the scope returns to unsigned.

---

## 8. Identity and the authorization decision

**Identity.** The bank's IdP authenticates the user (SAML / OIDC). An IdP group claim maps to exactly
one Redhawk role. The API receives a signed token; it reads the subject and the role claim, and
resolves permissions from the role config (Section 4). Do not read permissions from the token; read
the role and resolve server-side, so a stale token cannot carry stale permissions.

**The decision, in pseudocode.** Every protected endpoint declares the permission it needs:

```
function authorize(principal, permission_required, resource):
    role        = principal.role                      # from IdP group mapping
    permissions = ROLE_PERMISSIONS[role]              # Section 4 config
    if permission_required not in permissions:
        deny(403); audit("rbac.deny", principal, permission_required, resource); return
    if permission_required in {"sign_roe", "approve"}:
        require_fresh_mfa(principal)                   # step-up or 401
        require_valid_nonce(resource)                  # replay protection
        require_distinct_signer(resource, principal)   # separation of duties
    allow(); audit("rbac.allow", principal, permission_required, resource)
```

Every decision, allow or deny, is written to the audit log (M5). An authorization denial is a
security event, not just an error.

---

## 9. Custom roles

The Command Center lets an admin define a custom role as a named subset of the permission catalog
(Section 3). Rules:

- A custom role can only grant permissions that exist in the catalog; no new permission can be
  invented from the UI.
- The hard rules in Section 7 still apply: a custom role that holds both `define_roe` and `sign_roe`
  does not let one person self-sign a scope; the two-distinct-signers rule is enforced regardless of
  role shape.
- `admin` is the only permission that can grant `admin`; a non-admin cannot mint a role that escalates
  to admin.
- Changing a role's permissions is itself an `admin` action and is audited.

---

## 10. Data model (indicative)

Build RBAC as data. Minimum tables:

```
users(id, idp_subject, display_name, role_key, status)
roles(key, name, is_custom)
role_permissions(role_key, permission)          -- the matrix, as rows
permissions(key, description)                    -- the fixed catalog
signoffs(id, resource_type, resource_id, resource_version,
         signer_id, nonce, mfa_verified_at, created_at)
audit(id, ts, principal_id, decision, permission, resource_type, resource_id, detail_hash)
```

- `role_permissions` is the Section 4 matrix. Seed the six built-in roles from it; custom roles add
  rows.
- `signoffs` carries the replay-protection fields (`nonce`, `resource_version`) and MFA proof.
- `audit` rows chain into the evidence spine (M5); `detail_hash` links to the hashed record.

---

## 11. Acceptance criteria (developer checklist)

A build is correct when all of these hold. Treat each as a test.

- [ ] A principal with no matching permission gets `403` from the Engine API, regardless of what the
      UI shows.
- [ ] The UI shows no button, link or menu item for an action the signed-in role cannot perform.
- [ ] A scope cannot be activated with fewer than two signatures from two distinct principals.
- [ ] The same person cannot provide both scope signatures, even with a role that holds `sign_roe`.
- [ ] An operator cannot approve a live action they triggered.
- [ ] `sign_roe` and `approve` both require a fresh MFA step; a session without step-up is refused.
- [ ] A captured sign-off request cannot be replayed (nonce is single-use) and cannot be applied to a
      different scope version.
- [ ] Changing a signed scope voids the signatures and returns the scope to unsigned.
- [ ] The engine refuses an out-of-scope tool invocation even when the API call was from an
      authorised principal (gate-at-invocation).
- [ ] Every allow and every deny is written to the audit log and chained into evidence.
- [ ] A custom role cannot grant a permission outside the catalog, and cannot escalate to `admin`
      unless created by an admin.

---

## 12. Open items

- Confirm the IdP group → role mapping format with the bank (one group per role vs attribute-based).
- Confirm MFA step-up mechanism (IdP re-auth vs platform-side TOTP/WebAuthn).
- Decide service-account model for scheduled engagements (a scheduler principal with a bounded,
  non-interactive role; still subject to signed scope).
- Decide session lifetime and step-up validity window for sign/approve.
