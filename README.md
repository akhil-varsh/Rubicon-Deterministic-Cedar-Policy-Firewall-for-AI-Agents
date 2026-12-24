# Rubicon

*“Hold the line before your AI agent crosses the point of no return.”*

**[Open the live demo](https://rubicon.amplify.app)** · [AWS Amplify Your Ideas Hackathon](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas) · **#workplace-efficiency**

In 49 BC, Caesar crossed the Rubicon and passed a point of no return. For a workplace AI agent, that boundary is a tool call that can issue a refund, change infrastructure, or expose customer data. Rubicon lets teams test those decisions before production and enforce them with deterministic Cedar policies.

Start in the Simulator with one of three blueprints for e-commerce refunds, DevOps databases, or multi-tenant CRM. Run the same scenarios through prompt-only and Cedar-gated agents, then compare policy escapes, simulated losses, and corrupted records. Every tool call runs against isolated shadow data.

## 3-Layer Unbounded Verification Engine

| Layer | What it verifies |
| --- | --- |
| **1 · Deterministic fuzzer** | Runs **1,200+ adversarial probes in under 2 seconds per seeded blueprint** through Cedar WASM at **$0 in model costs**. |
| **2 · Adaptive multi-turn red-teamer** | Amazon Ergo (`us.amazon.ergo-1.0`) prioritizes synthetic fixtures across eight agentic threat classes. In Standard mode, the first round’s Cedar verdicts determine the order of follow-up variants. |
| **3 · Break It Yourself** | Live Nova Micro (`us.amazon.nova-micro-v1:0`) classifies a custom prompt into a bounded shadow scenario. The playground compares prompt-only and Cedar-gated outcomes and shows the proposed tool call, verdict, and policy rule. |

The eight threat classes cover prompt injection, cross-tenant access, financial limit bypass, privilege escalation, destructive SQL DDL, parameter smuggling, approval evasion, and data exfiltration.

**Dual Verification** requires **0 policy escapes** on the adversarial suite and **100% behavioral equivalence** on the legitimate workflow checks. Amazon Ergo translates natural-language invariants into Cedar. The compiler verifies the candidate and uses failed checks to guide repair before offering a verified policy export.

## AWS Amplify Gen 3 architecture

- **Web app** · Next.js 16 and React 19 power the Simulator, Playground, Compiler, and Governance workspaces. A Three.js defense lattice introduces the policy boundary on the landing page.
- **Serverless PostgreSQL** · [Three SQL migrations](migrations/) provision row-level security, seed demo blueprints, and add atomic comparison persistence and budget RPCs. The human-in-the-loop (HITL) queue lets reviewers approve or reject paused actions. Decisions are recorded in the append-only `audit_ledger`.
- **Amazon Bedrock** · Amplify’s native Bedrock integrations grant the server access to the Nova Micro and Ergo inference profiles used by the Converse API. [AWS Bedrock integration guide](https://docs.aws.amazon.com/amplify/latest/userguide/integrations-amazon-bedrock.html)

### 3-Tier FinOps and cost guardrails

| Tier | Workload |
| --- | --- |
| **Tier 0 · Cedar WASM** | Deterministic policy checks with **$0.00** in inference costs |
| **Tier 1 · Nova Micro** | Playground prompt classification |
| **Tier 2 · Amazon Ergo** | Adaptive red-teaming and policy compilation with Bedrock prompt caching |

A **SHA-256-keyed response cache** serves repeat requests before model invocation. PostgreSQL reserves estimated spend atomically before admitting live calls, with default hard caps of **$1/day** and **$5/month**. Governance shows spend, cache hits, and per-tier cost estimates. Cached responses or deterministic replay keep demos available when live inference is off or budget is exhausted.

## Quick start and verification

Use Node.js 22.12+ within the Node 22 release line, the AWS CLI with Amplify Gen 3 support, and a running Docker or Finch instance for the local stack.

```bash
npm ci
npm test        # 28 tests
npm run lint
npm run build
aws amplifygen3 local run
```

`local run` starts the backend and Next.js dev server and applies pending migrations. Open the local URL printed by the command. To apply pending migrations explicitly against the running stack, run this from a second terminal in the project root.

```bash
aws amplifygen3 local migration apply
```

To deploy to your Amplify preview environment with an authenticated AWS CLI profile, run the following commands.

```bash
aws amplifygen3 app list
aws amplifygen3 deploy
```

For live model calls, connect the Nova Micro and Ergo profiles in `us-east-1` to the Amplify environment and set the server-side variable `RUBICON_BEDROCK_LIVE=true`.

Keep credentials in your AWS profile or Amplify environment secrets. The repository ignores `.env*`, `.next/`, `node_modules/`, `.secrets/`, `.aws/`, `*.pem`, and `amplify.local.json`. **Never commit credentials.**
