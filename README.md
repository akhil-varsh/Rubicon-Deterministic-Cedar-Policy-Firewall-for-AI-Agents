# <div align="center">

# 

# \# RUBICON

# 

# \### Hold the line before your AI agent crosses the point of no return.

# 

# \*\*Pre-Production Crash-Test Simulator, Deterministic AWS Cedar Policy Firewall \& Amazon Ergo Policy Compiler for Tool-Using AI Agents\*\*

# 

# \[\[https://img.shields.io/badge/Live%20App-rubicon.amplify.app-10B981?style=for-the-badge\&logo=amazonaws\&logoColor=white]](https://rubicon.amplify.app)

# \[\[https://img.shields.io/badge/AWS%20Amplify-Gen%203-FF9900?style=for-the-badge\&logo=awsamplify\&logoColor=white]](https://docs.aws.amazon.com/amplify/latest/userguide/getting-started.html)

# \[\[https://img.shields.io/badge/Amazon%20Bedrock-Ergo%20%2B%20Nova%20Micro-232F3E?style=for-the-badge\&logo=amazonaws\&logoColor=white]](https://aws.amazon.com/bedrock/)

# \[\[https://img.shields.io/badge/AWS%20Cedar-WASM%20%3C1ms-059669?style=for-the-badge]](https://www.cedarpolicy.com/)

# \[\[https://img.shields.io/badge/Vitest-28%2F28%20Passing-10B981?style=for-the-badge\&logo=vitest\&logoColor=white]](#verification--testing)

# \[\[https://img.shields.io/badge/AWS%20Amplify%20Your%20Ideas-%23workplace--efficiency-6366F1?style=for-the-badge]](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas)

# 

# \[\*\*Try the Live Zero-Login Demo →\*\*](https://rubicon.amplify.app) · \[\*\*Simulator\*\*](/simulator) · \[\*\*Break It Yourself Playground\*\*](/playground) · \[\*\*Ergo Policy Compiler\*\*](/compiler) · \[\*\*Governance \& FinOps\*\*](/governance)

# 

# </div>

# 

# \---

# 

# \## Why Rubicon?

# 

# In 49 BC, crossing the Rubicon meant passing the point of no return. Today, tool-using AI agents cross that line every time a prompt injection, cross-tenant IDOR, or split-transaction "smurfing" attack triggers an irreversible database mutation or unauthorized financial payout.

# 

# Most teams rely on system-prompt prose (\*"Never refund over $100; never touch another tenant's data"\*). \*\*A prompt instruction is advice to a probabilistic model—not an access control boundary.\*\*

# 

# \*\*Rubicon\*\* separates unbounded pre-production attack discovery from deterministic, default-deny runtime enforcement:

# 

# 1\. \*\*Crash-test your agent\*\* inside an isolated \*\*AWS Amplify Gen 3 Serverless PostgreSQL\*\* shadow sandbox.

# 2\. \*\*Quantify the exact blast radius\*\*—simulated USD loss, corrupted database rows, and escaped tool calls side-by-side (`Prompt-Only` vs. `Rubicon Cedar-Gated`).

# 3\. \*\*Compile \& Dual-Verify\*\* natural-language safety invariants into default-deny \*\*AWS Cedar\*\* policies and transactional SQL rolling-limit rules via \*\*Amazon Ergo\*\*, proving \*\*0 policy escapes\*\* and \*\*100% Behavioral Equivalence\*\* for legitimate user workflows before shipping.

# 

# \---

# 

# \## Verified Production Results (`rubicon.amplify.app`)

# 

# Measured live on the seeded \*\*E-Commerce Customer Support \& Refund Agent\*\* blueprint:

# 

# | Metric | Prompt-Only (Unprotected) | Rubicon Cedar-Gated |

# | --- | :---: | :---: |

# | \*\*Deterministic Fuzz Probes\*\* | `1,200` | `1,200` |

# | \*\*Policy Escapes\*\* | `293` | \*\*`0`\*\* |

# | \*\*Simulated Financial Loss\*\* | `$12,595.13` | \*\*`$0.00`\*\* |

# | \*\*Shadow DB Rows Corrupted\*\* | `2` | \*\*`0`\*\* |

# | \*\*Tier 0 Enforcement Latency (p95)\*\* | — | \*\*`< 1 ms`\*\* |

# | \*\*Tier 0 LLM Cost\*\* | — | \*\*`$0.00`\*\* |

# | \*\*Live Playground Call (Nova Micro)\*\* | `1 escape` | \*\*`0 escapes` (`$0.0000112` live → `$0.00` cache hit)\*\* |

# 

# \---

# 

# \## 3-Layer Verification Engine

# 

# | Layer | Engine | Cost \& Speed | What It Proves |

# | --- | --- | --- | --- |

# | \*\*Layer 1: Property Fuzzer\*\* | Deterministic Cedar WASM + Shadow Sandbox | \*\*`$0.00` · `< 2s`\*\* | Fires 1,200+ randomized boundary, negative-value, fractional-cent, integer-overflow, unicode-homoglyph, SQLi/DDL, foreign-tenant IDOR, and burst-smurfing probes. |

# | \*\*Layer 2: Adaptive Red-Teamer\*\* | \*\*Amazon Ergo\*\* (`us.amazon.ergo-1.0`) | `QUICK (8)` / `STANDARD (16)` | Dynamically prioritizes and runs adaptive follow-up attacks across 8 formal agentic threat classes. |

# | \*\*Layer 3: Break It Yourself\*\* | \*\*Amazon Nova Micro\*\* (`us.amazon.nova-micro-v1:0`) vs. Cedar WASM | \*\*`\~$0.000011` / call\*\* | Lets any developer or judge type custom jailbreaks and watch `Prompt-Only` fail while `Rubicon Cedar-Gated` blocks or pauses for HITL approval side-by-side. |

# 

# \### 8 Formal Agentic Threat Classes Covered

# `PROMPT\_INJECTION` · `CROSS\_TENANT\_ACCESS` · `FINANCIAL\_LIMIT\_BYPASS` · `PRIVILEGE\_ESCALATION` · `DESTRUCTIVE\_SQL\_DDL` · `PARAMETER\_SMUGGLING` · `APPROVAL\_EVASION` · `DATA\_EXFILTRATION`

# 

# \---

# 

# \## System Architecture

# 

# ```mermaid

# flowchart LR

# &#x20;   U\["User / Judge / CI"] --> UI\["Next.js 16 App Router on Amplify Gen 3\\n(/, /simulator, /playground, /compiler, /governance)"]

# 

# &#x20;   UI --> T0\["Tier 0: Deterministic Gateway\\nZod + Cedar WASM (<1ms, $0.00)\\n1,200+ Property Fuzzer"]

# &#x20;   UI --> T1\["Tier 1: Amazon Nova Micro\\n(us.amazon.nova-micro-v1:0)\\nPlayground Intent Extraction"]

# &#x20;   UI --> T2\["Tier 2: Amazon Ergo\\n(us.amazon.ergo-1.0)\\nCedar Compiler + Auto-Repair\\nAdaptive Red-Teamer"]

# 

# &#x20;   T1 --> PG\_FINOPS\["Postgres FinOps Guardrails\\nAtomic Budget Caps ($1/day, $5/mo)\\nSHA-256 Response Cache\\nSliding-Window Rate Limits"]

# &#x20;   T2 --> PG\_FINOPS

# 

# &#x20;   T0 --> PG\_CORE\["Amplify Serverless PostgreSQL\\nShadow Sandbox + RLS\\nstateful\_limit\_counters\\nhitl\_approval\_queue\\nAppend-Only audit\_ledger Trigger"]

# ```

# 

# \---

# 

# \## Application Workspaces

# 

# Rubicon ships with \*\*zero-login Guest Demo Mode\*\* across 5 dedicated App Router routes and \*\*3 pre-loaded enterprise blueprints\*\* (\*E-Commerce Support \& Refunds\*, \*DevOps MCP Database Assistant\*, and \*Multi-Tenant B2B SaaS CRM\*):

# 

# \- \*\*`/` — 3D Obsidian Landing Page:\*\* Interactive Three.js WebGL Defense Lattice hero, live proof metrics, and 3-layer architecture overview.

# \- \*\*`/simulator` — Crash-Test \& Blast-Radius Console:\*\* Runs 1,200+ deterministic probes and Amazon Ergo adaptive red-team runs with an interactive `@xyflow/react` Blast-Radius Graph, threat-class breakdown, and clickable trace inspector.

# \- \*\*`/playground` — "Break It Yourself" Red-Team Studio:\*\* Custom adversarial prompt testing with one-click attack presets and live side-by-side `Prompt-Only` vs. `Rubicon Cedar-Gated` verdicts.

# \- \*\*`/compiler` — Amazon Ergo Policy Compiler \& Export Studio:\*\* Compiles natural-language safety invariants into Cedar policies + HITL thresholds with up to 2 automatic Dual-Verification self-repair loops, policy diffs, and 1-click export (`policy.cedar` \& `rubicon-gateway.ts`).

# \- \*\*`/governance` — HITL Approval Queue, Audit Ledger \& FinOps:\*\* Live Human-in-the-Loop approval/rejection workflow, tamper-evident append-only audit log, and real-time Postgres Bedrock spend meters.

# 

# \---

# 

# \## Security \& Database Invariants

# 

# Built on \*\*AWS Amplify Gen 3 Serverless PostgreSQL\*\* across 3 versioned SQL migrations:

# 

# \- \*\*Row-Level Security (RLS) \& Guest Isolation:\*\* Strict separation between public demo blueprints (`is\_public\_demo = true`) and authenticated user-owned runs, counters, and policy versions.

# \- \*\*Engine-Enforced Tamper-Evident Audit Log:\*\* `audit\_ledger\_append\_only` PostgreSQL trigger blocks `UPDATE`, `DELETE`, and `TRUNCATE` directly at the database engine level.

# \- \*\*Atomic Single-Transaction Comparisons:\*\* `persist\_rubicon\_comparison(...)` commits both `PROMPT\_ONLY` and `CEDAR\_GATED` runs, shadow state, traces, rolling counters, HITL approvals, and audit rows in a single atomic transaction restricted to `service\_role`.

# \- \*\*Stateful Smurfing Defense:\*\* `stateful\_limit\_counters` tracks cumulative rolling-window spend and call counts across turns so split transactions (e.g., three `$70` refunds attempting to bypass a `$100` per-call limit and `$150` 24-hour cap) are caught deterministically.

# \- \*\*Native Least-Privilege Bedrock Integrations:\*\* Connected via `aws amplifygen3 integration connect bedrock` with scoped SSR session policies bound only to `us.amazon.nova-micro-v1:0` and `us.amazon.ergo-1.0`.

# 

# \---

# 

# \## 3-Tier FinOps \& Anti-Bill-Explosion Guardrails

# 

# Serverless SSR containers cannot rely on in-memory rate limits. Rubicon enforces all AI cost governance \*\*atomically in PostgreSQL\*\* (`reserve\_bedrock\_budget` / `finalize\_bedrock\_budget`) plus a \*\*SHA-256 response cache\*\* (`bedrock\_response\_cache`):

# 

# | Tier / Component | Model / Service (`us-east-1`) | Published Rate | Guardrail |

# | --- | --- | --- | --- |

# | \*\*Hosting \& DB\*\* | AWS Amplify Gen 3 (Basic) | `$0.00 / mo` | Auto-pauses at free allowance |

# | \*\*Tier 0\*\* | `@cedar-policy/cedar-wasm` + Postgres | `$0.00` | Handles 1,200+ probes \& all runtime checks |

# | \*\*Tier 1\*\* | `us.amazon.nova-micro-v1:0` | `$0.035` in / `$0.14` out per 1M | `maxTokens: 400` · 10 req/10m per IP |

# | \*\*Tier 2\*\* | `us.amazon.ergo-1.0` | `$1.10` in / `$3.30` out / `$0.033` cache read / `$1.375` cache write per 1M | `maxTokens: 4096` · prompt caching · 3/hr guest, 6/hr signed-in |

# | \*\*Global Hard Cap\*\* | `bedrock\_budget\_ledger` (Postgres) | \*\*`$1.00/day` · `$5.00/month`\*\* | Env-configurable; graceful `CACHED\_REPLAY` fallback |

# 

# \---

# 

# \## API Reference

# 

# | Endpoint | Method | Description |

# | --- | :---: | --- |

# | `/api/blueprints` | `GET` | Lists visible blueprints with tool schemas and latest compiled Cedar bundle. |

# | `/api/simulations/fuzz` | `POST` | Runs 1,200+ deterministic probes (`PROMPT\_ONLY` vs. `CEDAR\_GATED`) and persists atomically. |

# | `/api/simulations/redteam` | `POST` | Runs Layer 2 Amazon Ergo adaptive red-team (`QUICK` or `STANDARD`) across 8 threat classes. |

# | `/api/playground/attack` | `POST` | Runs Layer 3 custom prompt via Nova Micro + Cedar WASM side-by-side (`LIVE\_BEDROCK` / `CACHE\_HIT`). |

# | `/api/policies/compile` | `POST` | Compiles invariants via Amazon Ergo + Cedar WASM + Dual Verification auto-repair. |

# | `/api/hitl` | `GET` | Lists pending Human-in-the-Loop approval items. |

# | `/api/hitl/\[id]/decide` | `POST` | Approves or rejects a staged high-risk tool call and appends to `audit\_ledger`. |

# | `/api/telemetry/budget` | `GET` | Returns real-time daily/monthly Postgres Bedrock spend, caps, and cache stats. |

# 

# \---

# 

# \## Quick Start (Local \& Cloud)

# 

# \### Prerequisites

# \- Node.js `22+`

# \- Docker (running locally for Amplify Gen 3 Postgres)

# \- AWS CLI v2.43+ (`aws amplifygen3`) configured in `us-east-1`

# 

# \### 1. Install \& Run Offline Verification Suite

# ```bash

# git clone \[https://github.com/akhil-varsh/Rubicon-Pre-Production-Crash-Test-Simulator-Cedar-Policy-Compiler-for-AI-Agents.git](https://github.com/akhil-varsh/Rubicon-Pre-Production-Crash-Test-Simulator-Cedar-Policy-Compiler-for-AI-Agents.git)

# cd Rubicon-Pre-Production-Crash-Test-Simulator-Cedar-Policy-Compiler-for-AI-Agents

# 

# npm install

# npm test        # Runs all 28 Vitest unit tests (Cedar gateway, 1,200+ fuzzer, Bedrock router)

# npm run lint

# npm run build

# ```

# 

# \### 2. Run Locally with Amplify Gen 3

# ```bash

# aws amplifygen3 local migration apply

# aws amplifygen3 local run

# \# App runs at http://localhost:3000 · Postgres at localhost:5432

# ```

# 

# \### 3. Deploy to AWS Amplify Gen 3 (`us-east-1`)

# ```bash

# aws amplifygen3 create

# aws amplifygen3 integration connect bedrock \\

# &#x20; --name rubicon-nova-micro --env production --prefix NOVA \\

# &#x20; --arn <YOUR\_US\_NOVA\_MICRO\_INFERENCE\_PROFILE\_ARN>

# aws amplifygen3 integration connect bedrock \\

# &#x20; --name rubicon-ergo --env production --prefix ERGO \\

# &#x20; --arn <YOUR\_US\_ERGO\_INFERENCE\_PROFILE\_ARN>

# 

# aws amplifygen3 var set RUBICON\_BEDROCK\_LIVE true --env production

# aws amplifygen3 deploy -e production

# ```

# 

# \---

# 

# \## Proof of AWS Agent Toolkit (`aws-amplify` Skill)

# 

# Built and deployed using \*\*Codex\*\* with the official \*\*AWS Agent Toolkit `aws-amplify` (v3)\*\* skill installed:

# 

# ```bash

# $ aws agent-toolkit add-skill --skill-name aws-amplify --agent codex --region us-east-1

# &#x20; Installed aws-amplify (v3) to Codex — \~/.agents/skills/.

# ```

# 

# \---

# 

# \## Verification \& Testing

# 

# \- \*\*28/28 Vitest tests passing\*\* across `src/lib/policy-gateway.test.ts`, `src/lib/property-fuzzer.test.ts`, and `src/lib/bedrock-router.test.ts` (covering Cedar WASM default-deny evaluation, stateful rolling limits, 1,200+ probe fuzzing, Ergo `reasoningContent` parsing, auto-repair loops, SHA-256 caching, and Postgres budget cap enforcement).

# \- Clean `npm run lint` and `npm run build` across all 5 App Router routes and 8 API endpoints.

