# Redhawk — 5-Minute Quickstart (Kali, from scratch)

Get **Redhawk** running on a clean **Kali Linux** box. This is the short version — the
demo/scripted path that needs **nothing but Node**. For real-CyberStrike mode, the tool list,
and troubleshooting, see [`SETUP_KALI.md`](SETUP_KALI.md).

> **What you're running:** CyberStrike (offensive engine) + the Red-Team Layer governance (RTL)
> behind one API, driven by the Command Center UI. In this demo path the offensive tool execution
> is a scripted stand-in; **the whole governance spine — gate, evidence chain, RBAC, dual-control,
> OPSEC — is the real code.**

---

## 1. Prerequisites (one-time)

Kali already has git and Python. You just need a current **Node (20+; 22 recommended)**. Use nvm so
you're not pinned to Kali's apt Node:

```bash
sudo apt update && sudo apt install -y git curl

curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
# restart your shell, then:
nvm install 22 && nvm use 22
node --version      # expect v22.x
```

No database, no native modules — the engine uses a JSON-file store, so there's nothing else to
install for this path.

## 2. Clone and run

```bash
git clone https://github.com/loosechain/redhawk.git
cd redhawk
npm install
npm run dev
```

`npm run dev` starts **both** halves in parallel:

- Engine API → **http://localhost:8787/v1**  (auto-seeds demo data on first boot)
- Command Center → **http://localhost:5173**

## 3. Sign in

Open **http://localhost:5173**. Password is **`redhawk`** for every seeded account — the login
screen has one-click sign-in per role. Start as the Engagement Lead to see everything:

| Account | Role |
|---|---|
| `lead@acme-bank.test` | Engagement Lead — plan, sign, operate, admin |
| `operator@acme-bank.test` | Operator — run the engine |
| `approver@acme-bank.test` | Approver — co-sign RoE, approve destructive actions |
| `soc@acme-bank.test` | Blue-team / SOC — detection scorecard |
| `auditor@acme-bank.test` | Auditor — verify evidence & audit log |

Then walk through **[`TESTING.md`](TESTING.md)** for the 10-minute tour (run the engine, watch the
gate deny an out-of-scope host, approve a destructive action under dual-control, verify the
evidence hash-chain).

## 4. Reset / stop

- **Reset to clean demo data:** `npm run seed`  (or Admin → Retention & branding → Reset demo data)
- **Stop:** `Ctrl-C` in the `npm run dev` terminal.
- **Port already in use?** Engine is `:8787`, Command Center is `:5173` — free them or change the
  port in each package's config.

---

## Beyond the demo

- **Real CyberStrike mode** (drive the live offensive engine) is opt-in and needs a few things set
  up — plus **one code change on native Kali**, because the engine's bridge currently reaches its
  tools through Windows WSL (there's no `wsl.exe` on Kali). The full steps are in
  [`SETUP_KALI.md` §4](SETUP_KALI.md).
- **Golden rule:** only ever point the real engine at targets you own or are explicitly authorized
  to test, on an isolated network. Redhawk never attacks a real target unprompted.
- **Secrets stay out of git.** There is no `.env` file in this repo by design; runtime config is
  passed as shell environment variables at launch, and real provider/CyberStrike credentials live
  in CyberStrike's own auth store — never commit them.

*New here? Read [`README.md`](README.md) for the architecture and the real-vs-scripted boundary.*
