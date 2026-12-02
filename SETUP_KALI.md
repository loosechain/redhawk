# Redhawk — Developer Setup on Kali Linux

A hands-on guide to get **Redhawk** running on a fresh **Kali Linux** machine — first in the
guaranteed-working **scripted/demo mode**, then (optionally) wired to the **real CyberStrike
engine**. Read [`README.md`](README.md) for what Redhawk is and [`TESTING.md`](TESTING.md) for the
governance walkthrough once it's up.

> **TL;DR:** `git clone` → `npm install` → `npm run dev` → open http://localhost:5173, password
> `redhawk`. That's the whole demo. The real-engine section below is optional and needs one code
> change on native Kali (no WSL here).

---

## 0. What you're setting up

Redhawk = **CyberStrike** (the offensive engine) **+ the Red-Team Layer (RTL, M1–M9)** behind one
Engine API, driven by the **Command Center** UI.

- **Scripted mode (default):** a deterministic demo kill-chain stands in for CyberStrike behind the
  M9 adapter seam and flows through the *real* gate, evidence hash-chain, RBAC, dual-control and
  OPSEC. Everything the RTL does is real; only the offensive tool execution is simulated. **This
  needs nothing but Node** and is the right way to see the whole platform working.
- **Real mode (opt-in):** the engine drives the real CyberStrike CLI, which orchestrates ~22
  offensive tools against an **authorized** target. Kali already ships most of those tools — but the
  bridge needs a tweak on native Linux (see §4).

---

## 1. Prerequisites

Kali ships with git and Python; you mainly need a current Node.

```bash
sudo apt update
sudo apt install -y git curl

# Node 20 LTS or newer (22 recommended). Easiest via nvm so you're not stuck on Kali's apt Node:
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
# restart your shell, then:
nvm install 22
nvm use 22
node --version    # v22.x (the engine avoids native modules, so any modern LTS is fine)
```

The engine is a JSON-file-backed store (no database, no native modules), so there is **nothing else
to install** for scripted mode.

---

## 2. Clone and run (scripted/demo mode — start here)

```bash
git clone https://github.com/loosechain/redhawk.git
cd redhawk
npm install
npm run dev
```

- Engine API → **http://localhost:8787/v1** (auto-seeds demo data on first boot)
- Command Center → **http://localhost:5173**

Open **http://localhost:5173** and sign in — password **`redhawk`** for every seeded account
(one-click quick sign-in per role on the login screen):

| Account | Role |
|---|---|
| `lead@acme-bank.test` | Engagement Lead (plan, sign, operate, admin) |
| `approver@acme-bank.test` | White-cell / Approver (co-sign RoE, approve destructive actions) |
| `operator@acme-bank.test` | Operator (run the engine, set objectives) |
| `soc@acme-bank.test` | Blue-team / SOC (detection overlay + scorecard) |
| `auditor@acme-bank.test` | Viewer / Auditor (read reports, verify evidence) |
| `admin@acme-bank.test` | Administrator (users, integrations, model, settings) |

Then follow **[`TESTING.md`](TESTING.md)** for the 10-minute tour (run the engine, watch the gate
deny an out-of-scope host, approve a destructive action under dual-control, verify the evidence
chain). `npm run seed` resets to a clean demo state; so does **Admin → Retention & branding → Reset
demo data**.

> `redhawk` is a **demo** password for seeded local accounts only. There is no SSO in this build.

---

## 3. Project layout

```
packages/
  shared/           # @redhawk/shared — domain types, RBAC matrix, ATT&CK data (imported by both sides)
  engine/           # @redhawk/engine — Fastify API + RTL cores (M1–M9) + offence sources + JSON store
    src/rtl/        # the governance spine: gate.ts, scope.ts, evidence.ts, signoff.ts, opsec.ts, …
    src/offence/    # scripted.ts (demo) · cyberstrike.ts (real bridge) · source.ts (the M9 selector)
    src/run/        # engine.ts — the run orchestrator
  command-center/   # @redhawk/command-center — React + TypeScript + Vite app
```

The M9 seam is `packages/engine/src/offence/source.ts`: it picks the offence source from
`REDHAWK_OFFENCE` (`scripted` default, or `cyberstrike`). Nothing else changes when you swap sources.

---

## 4. Real CyberStrike engine on Kali (optional, advanced)

Kali is actually the *ideal* host for real mode because most of CyberStrike's tools are already
packaged — but there is one thing to know first.

### ⚠️ The WSL-bridge caveat (read this)

The real-engine bridge in `packages/engine/src/offence/cyberstrike.ts` was built on a **Windows**
host and reaches its Linux tools through **WSL**: `wslExec()` / `wslExecAsync()` invoke
`wsl.exe -d <distro> -u <user> -- bash -s`. **On native Kali there is no `wsl.exe`** — Kali *is* the
Linux host — so the bridge won't run as-is. You have two honest options:

1. **Keep the engine on the existing Windows + WSL machine** (the current rentkar setup) and only
   use Kali as a tools host / target lab. No code change.
2. **Run the engine natively on Kali** — make the bridge host-native: in `cyberstrike.ts`, change
   `wslExec`/`wslExecAsync` to spawn **`bash -s`** directly instead of
   `wsl.exe -d <distro> -u <user> -- bash -s` (the engine and the tools are now on the same Linux
   host, so the Windows→WSL hop disappears). The `CYBERSTRIKE_WSL_DISTRO` / `CYBERSTRIKE_WSL_USER`
   env vars then no longer apply. This is a small, well-scoped change and simplifies the whole path.

Until you've done (2), stay in scripted mode — it exercises the entire governance spine.

### 4.1 The offensive tools

Most of the ~22 tools CyberStrike orchestrates ship in Kali or its repos. Install the common set:

```bash
sudo apt update
sudo apt install -y nmap nikto sqlmap nuclei wpscan ffuf amass    # apt-provided
# Go-based tools not always in apt — install with Go (apt install -y golang-go) if missing:
#   httpx, subfinder, katana, dalfox, gau, waybackurls, hakrawler, crlfuzz, gospider
# pipx tools: arjun, paramspider, commix   (sudo apt install -y pipx; pipx install <tool>)
# ssrfmap: git clone + a venv wrapper
nuclei -update-templates    # run once, or nuclei finds nothing
```

The authoritative tool list is CyberStrike's own `ensure-tools.ts`; mirror whatever's missing.
(`nosqlmap` is Python-2 only and is the one tool that typically won't install on modern Kali.)

### 4.2 CyberStrike CLI + auth

```bash
npm i -g @cyberstrike-io/cyberstrike@latest
cyberstrike --version
cyberstrike auth login        # or configure a provider key / local Ollama
```

### 4.3 Arm real mode

Point the engine at CyberStrike and opt into a live run (deliberately off by default — Redhawk never
attacks a real target unprompted):

```bash
export REDHAWK_OFFENCE=cyberstrike
export CYBERSTRIKE_LIVE=1
export CYBERSTRIKE_TARGET=http://127.0.0.1:8080   # an AUTHORIZED, in-scope target
export ANTHROPIC_API_KEY=sk-...                   # or your configured provider / OAuth
npm run dev
```

Then: sign in → freeze the engagement's RoE under dual-control → **Live Run → Start**. Confirmed
findings flow back through the real gate + evidence chain. The **Engine console** banner shows
`source: cyberstrike`.

> **See [`LAB.md`](LAB.md)** for the full real-engine test lab: tiered vulnerable targets, the
> bundled `lab/vulntarget.py` smoke target, the arming gates, and the deny-path tests.

---

## 5. Safety & hygiene

- **Only ever point the real engine at targets you own or are explicitly authorized to test.** Run
  lab targets on an isolated network with egress blocked.
- Keep `REDHAWK_OFFENCE_FALLBACK` **unset** for real tests so a misbehaving engine halts loudly
  instead of silently running the demo scenario.
- Secrets stay out of git: `node_modules/`, `packages/engine/.data/` (seeded store), `.env*`, and
  tool artifacts are already in `.gitignore`. CyberStrike credentials live in its own auth store, not
  this repo — never commit them.

---

## 6. Troubleshooting

| Symptom | Fix |
|---|---|
| `npm run dev` port in use | Engine is `:8787`, CC is `:5173` — free them or change the ports in each package's config. |
| Login rejects `redhawk` | First boot auto-seeds; if the store is half-written, run `npm run seed` (or wipe `packages/engine/.data/`). |
| Blank Command Center | Check the engine is up at http://localhost:8787/v1; look at the `npm run dev` console for engine errors. |
| Real mode throws `CyberstrikeUnavailable` | Expected until §4 is done — bridge/CLI/`CYBERSTRIKE_LIVE`/provider-key/in-scope-target must all be satisfied; on native Kali you must apply the §4 bridge change first. |
| `nuclei` finds nothing | `nuclei -update-templates` once. |

---

*Questions on the architecture or the real-vs-scripted boundary → `README.md` and the PRDs under
`00_Build_Handout_CyberStrike_to_Redhawk/`.*
