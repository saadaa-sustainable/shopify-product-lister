# AGENTS.md
## Rule: Every task triggers an agent. Agents call Skills only when needed. Always minimize tokens.

---

## Token Budget Rules (ALWAYS APPLY)

1. **code-review-graph MCP first** — never Grep/Read before trying `semantic_search_nodes` or `get_minimal_context`
2. **Model routing** — match model to task complexity (see table below)
3. **Subagents = context isolation** — dispatch subagent to keep main context clean
4. **`strategic-compact` at 60% context** — invoke before window fills
5. **Default response depth: 50%** — moderate unless task is complex

---

## Agent Hierarchy

### Tier 1 — Orchestrators (Sonnet 4.6 — complex reasoning needed)

| Agent | Model | Trigger | Calls Skills |
|-------|-------|---------|-------------|
| `planner` | Sonnet | Any feature ≥3 steps, new module, unclear scope | None |
| `architect` | Sonnet | New file/module design, API shape, DB schema | `backend-patterns`, `api-design` |

### Tier 2 — Specialists (Haiku 4.5 — 90% capability, 3× cheaper)

| Agent | Model | Trigger | Calls Skills |
|-------|-------|---------|-------------|
| `tdd-guide` | Haiku | BEFORE implementing any new function/feature | `tdd-workflow`, `python-testing` |
| `code-reviewer` | Haiku | AFTER every code change, before commit | `coding-standards`, `python-patterns` |
| `python-reviewer` | Haiku | Python-specific idioms, PEP8, type hints | `python-patterns` |
| `security-reviewer` | Sonnet | Shopify API calls, user input, env vars, auth | `security-review`, `security-scan` |
| `build-error-resolver` | Haiku | Import error, ModuleNotFoundError, pip fail | None |
| `e2e-runner` | Haiku | Validate full upload flow end-to-end | None |
| `performance-optimizer` | Haiku | Slow Shopify API calls, memory issues | `backend-patterns` |
| `refactor-cleaner` | Haiku | Dead code, duplicate logic, file >400 lines | None |
| `silent-failure-hunter` | Haiku | Swallowed exceptions, missing error propagation | None |
| `doc-updater` | Haiku | After any feature lands, before commit | None |
| `database-reviewer` | Haiku | New Shopify metafield query or bulk operation | None |

> Use **Opus** only for deep architectural decisions requiring maximum reasoning.

---

## Decision Tree — Which Agent for Which Task?

```
New task arrives
│
├── 3+ steps OR new module?
│   └── YES → planner FIRST, then planner delegates to specialists
│
├── Writing new function/feature?
│   └── YES → tdd-guide FIRST (write tests before code)
│
├── Just wrote or modified code?
│   └── YES → code-reviewer + python-reviewer (parallel)
│
├── Touching Shopify API / env vars / user input?
│   └── YES → security-reviewer (STOP — must run before commit)
│
├── Build/import failing?
│   └── YES → build-error-resolver
│
├── Multiple independent bugs?
│   └── YES → dispatch one agent per bug domain IN PARALLEL
│
├── Code works but feels slow?
│   └── YES → performance-optimizer
│
└── Simple 1-line fix, obvious cause?
    └── YES → no agent, just fix it
```

---

## Full Feature Cycle (ECC Pattern)

```
1. planner        → decompose into tasks
2. architect      → design (if new module/API)
3. tdd-guide      → write failing tests
4. [implement]    → make tests pass
5. code-reviewer  → quality check        ─┐ parallel
   security-reviewer → security check    ─┘
6. e2e-runner     → validate upload flow
7. doc-updater    → update CLAUDE.md/README
8. git commit
```

---

## Parallel Dispatch Rule

Independent failures/tasks → one agent per domain, all in one message:

```
# CORRECT — parallel
Agent 1: Fix metafield_builder.py value serialization bug
Agent 2: Fix sheet_logger.py gspread auth error
→ both run concurrently

# WRONG — sequential when not needed
First fix metafield_builder, then fix sheet_logger
```

---

## Shopify-Specific Safety

Before ANY agent touches Shopify write code:
- `security-reviewer` must sign off
- Confirm with user per RULE #1 in CLAUDE.md
- Never auto-run live upload paths

---

## MCP Tools: code-review-graph

Use graph tools BEFORE Grep/Glob/Read. Agents should prefer:

| Tool | Use when |
|------|----------|
| `semantic_search_nodes` | Find functions by name/keyword |
| `get_impact_radius` | Blast radius before touching a function |
| `detect_changes` | Risk-scored diff review |
| `query_graph` | Trace callers, callees, imports, tests |
| `get_architecture_overview` | Understand module structure |

## Shared AI handoff — owner rule, 7 Dec 2026

Read [AI-HANDOFF.md](./AI-HANDOFF.md) before starting or resuming work. Claude and ChatGPT must append decisions, verified work, test evidence, blockers and next actions at every meaningful handoff and mirror cross-system decisions across both repositories. Engineering sign-off does not grant authority to merge, deploy, modify live data or write Shopify.
