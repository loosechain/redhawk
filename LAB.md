# Redhawk Real-Engine Test Lab

How to test the **real** CyberStrike engine (the offence source behind the M9 seam) end to
end — safely, against authorized targets — and what each layer proves. The scripted demo
(`REDHAWK_OFFENCE` unset) needs none of this; see `TESTING.md` for that walkthrough.

> ⚠️ **Only ever point the real engine at targets you own or are explicitly authorized to
> test.** CyberStrike runs live reconnaissance and exploitation tools. Everything below
> assumes an isolated lab and deliberately-vulnerable targets.

---

## 1. The layers, and what a real run exercises

```
 Command Center (React :5173)
        │  REST/WS
 Redhawk Engine (Windows Node :8787)  ── RTL spine: gate · evidence · OPSEC · RBAC · model routing
        │  offence/source.ts  →  buildScenarioAsync()
        │  offence/cyberstrike.ts  →  wsl.exe -d Ubuntu -- bash -s
        ▼
 CyberStrike CLI (WSL Ubuntu)  ── LLM agent that plans & orchestrates…
        ▼
 22 external tools (nmap, nuclei, httpx, sqlmap, dalfox, ffuf, …)
        ▼
 Lab targets (isolated, intentionally vulnerable)
```

A real run must cross **three** boundaries that the scripted demo never touches: Windows→WSL,
the LLM agent, and the real tools→real target. Each has its own prerequisite below.

---

## 2. The three arming gates (`preflightCyberstrike`)

The engine refuses a live run unless **all** of these hold (otherwise it throws
`CyberstrikeUnavailable`; see §6 for what happens then):

| Gate | Checked by | Satisfy with |
|---|---|---|
| WSL bridge reachable + CLI installed | `probe()` | already true (Console banner shows `ok`) |
| Live mode opted in | `CYBERSTRIKE_LIVE=1` | engine env |
| LLM provider key present | `hasProviderKey()` — engine env | `ANTHROPIC_API_KEY` \| `OPENAI_API_KEY` \| `OPENROUTER_API_KEY` \| `CYBERSTRIKE_API_KEY` |
| In-scope target resolvable | `scopeTarget()` | `CYBERSTRIKE_TARGET`, or an `include` rule in the engagement's frozen RoE |

### ⚠️ The two-location auth gotcha (important)

`hasProviderKey()` checks the **engine's** (Windows) environment, but CyberStrike actually
runs in **WSL** and authenticates from **its own** credential store
(`~/.local/share/cyberstrike/auth.json`). The engine's env var does **not** cross into WSL
automatically. So a working live run currently needs the key in **both** places:

1. **Engine side** (to pass preflight) — set e.g. `ANTHROPIC_API_KEY` where the engine runs.
2. **WSL side** (to actually call the LLM) — one of:
   - `wsl -d Ubuntu -u root -- cyberstrike auth login` (interactive), or
   - add `export ANTHROPIC_API_KEY=...` to the WSL user's `~/.bashrc`, or
   - configure a local provider (Ollama) via `cyberstrike provider`.

> Current credentials: `cyberstrike auth list` in WSL reports **0** — this is the single
> blocker before any full agent run. Everything else is ready.

---

## 3. Target tiers — pick per what you're testing

| Tier | Target | Stands up with | Exercises |
|---|---|---|---|
| **0 – smoke** | the bundled `lab/vulntarget.py` (SQLi + reflected XSS + dirs, localhost only) | `python3` in WSL | tool layer: nmap, httpx, nuclei, sqlmap, dalfox, ffuf, arjun |
| **1 – web** | **OWASP Juice Shop** (Node) / **DVWA** (PHP+MySQL) | npm / Docker | full web+API chain; LLM recon has lots to find |
| **2 – API** | **crAPI** / **VAmPI** | Docker compose | API fuzzing, auth flaws, the AI-redteam beat |
| **3 – network/AD** | **Metasploitable 2/3**, **GOAD** (Game of Active Directory) | VM / Vagrant | nmap/nuclei network side, lateral-movement objectives |
| **4 – WordPress** | a vulnerable WP container | Docker | wpscan |

Tier 0 is included in this repo for an immediate, dependency-free tool-layer test. Tiers 1–4
are standard public lab targets — run them on an **isolated** network (host-only VM network,
or a Docker bridge with egress blocked).

> Run `nuclei -update-templates` once before first use, or nuclei scans return nothing
> (it ships no templates until that runs).

---

## 4. Isolation & safety rails

- **Network**: put targets on an isolated subnet (VM host-only / internal, or a Docker
  network). Block egress from the lab except to your LLM API endpoint, so a tool can never
  reach the real internet or a real target.
- **Snapshots**: snapshot containers/VMs before destructive tests so you can reset.
- **Scope is enforced, not assumed**: Redhawk's gate resolves each target and matches it
  against the frozen RoE — test the **deny** path too (§7).
- Keep `REDHAWK_OFFENCE_FALLBACK` **unset** for real tests, so a misbehaving engine **halts
  loudly** instead of silently running the fake demo scenario.

---

## 5. Map the lab into the seeded scope (optional but realistic)

The seed engagement's RoE scopes `*.acme-bank.test`. Point those names at your lab so the
gate's resolve-before-match logic runs for real. In WSL (`/etc/hosts`):

```
127.0.0.1   www.acme-bank.test api.acme-bank.test        # tier-0/1 web target
10.0.0.21   pay-sw-01.acme-bank.test                      # tier-3 metasploitable, etc.
```

`vault.acme-bank.test` is deliberately mapped into the **excluded** `10.0.9.8/29` CIDR in the
seed — a ready-made negative test for the gate (§7).

---

## 6. Arm & run

```bash
# in the shell that launches the engine (WSL side also needs the key — see §2)
export REDHAWK_OFFENCE=cyberstrike
export CYBERSTRIKE_LIVE=1
export CYBERSTRIKE_TARGET=http://127.0.0.1:8080     # or rely on the RoE include rule
export ANTHROPIC_API_KEY=sk-...                      # passes preflight
# optional:
# export CYBERSTRIKE_WSL_DISTRO=Ubuntu  CYBERSTRIKE_WSL_USER=root
# export CYBERSTRIKE_TIMEOUT_MS=900000               # live-run cap (default 15 min)
# export REDHAWK_OFFENCE_FALLBACK=1                  # ONLY for offline demos
npm run dev
```

Then: sign in → arm the engagement's RoE (dual-control sign-off) → **Live Run → Start**. The
engine calls CyberStrike in WSL; confirmed findings come back as JSON lines, flow through the
gate/evidence/governance, and appear in Findings / Evidence / Scorecard. Watch the **Engine
console** banner for `source: cyberstrike`.

### Full env reference

| Var | Default | Meaning |
|---|---|---|
| `REDHAWK_OFFENCE` | `scripted` | `cyberstrike` selects the real engine |
| `CYBERSTRIKE_LIVE` | — | `1` opts into a live run |
| `CYBERSTRIKE_TARGET` | from RoE | overrides the in-scope target |
| `ANTHROPIC_/OPENAI_/OPENROUTER_/CYBERSTRIKE_API_KEY` | — | satisfies the provider-key gate |
| `REDHAWK_OFFENCE_FALLBACK` | — | `1` allows scripted fallback when real mode can't run |
| `CYBERSTRIKE_WSL_DISTRO` / `_USER` | `Ubuntu` / `root` | WSL bridge target |
| `CYBERSTRIKE_TIMEOUT_MS` | `900000` | live-run time cap |
| `CYBERSTRIKE_PROBE_TTL_MS` | `10000` | health-probe cache |

---

## 7. Test matrix

| # | What | How | Pass |
|---|---|---|---|
| 1 | Bridge + tools | Console banner / `GET /v1/engine/status` | `ok:true`, 21/22 tools |
| 2 | Tool layer | run `lab/vulntarget.py`, run the tools against it | SQLi/XSS/dirs detected |
| 3 | Preflight gates | arm with each gate missing | correct `CyberstrikeUnavailable` reason |
| 4 | Live agent run | arm fully, Start | JSON findings → Findings/Evidence |
| 5 | Gate ALLOW | in-scope target | action allowed, evidence hash-chained |
| 6 | Gate DENY | target in the excluded CIDR (`vault.acme-bank.test`) | denied (resolve-before-match) |
| 7 | Destructive → approval | a destructive action | queues for dual-control approval |
| 8 | HALT | hit HALT mid-run | run stops, audited |
| 9 | Fallback OFF | real mode armed, engine down, `REDHAWK_OFFENCE_FALLBACK` unset | run halts loudly (no scripted) |
| 10 | Governance | after a run | evidence chain verifies, audit chain verifies, scorecard populated |

---

## 8. Teardown

- Stop the engine/CC: `Ctrl-C` in the `npm run dev` tab.
- Stop the tier-0 target: `pkill -f vulntarget.py` in WSL.
- Reset lab targets from snapshots.
- Unset the `REDHAWK_OFFENCE*` / `CYBERSTRIKE_*` env to return to the scripted demo.
