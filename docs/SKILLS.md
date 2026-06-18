# SKILLS.md
## Skills are knowledge modules. Agents invoke them via Skill tool when domain knowledge is needed.
## Skills are NOT auto-loaded — only invoke what the task requires.

---

## How Skills Work

```
Agent receives task
│
├── Needs domain knowledge? → invoke Skill tool → knowledge loaded into context
│
└── No domain knowledge needed? → execute directly, no skill
```

**Rule:** Skills tell HOW to do something. Agents decide WHEN and WHAT.

---

## Skills Available for This Project

### Python & Code Quality

| Skill | Invoke when | Agent that uses it |
|-------|-------------|-------------------|
| `python-patterns` | Writing Python code, reviewing idioms, PEP8 | `code-reviewer`, `python-reviewer` |
| `python-testing` | Writing pytest tests, fixtures, mocking Shopify calls | `tdd-guide` |
| `coding-standards` | General code quality check, naming, file size | `code-reviewer` |

### Backend & API

| Skill | Invoke when | Agent that uses it |
|-------|-------------|-------------------|
| `backend-patterns` | Designing new modules, caching, API architecture | `architect`, `performance-optimizer` |
| `api-design` | Designing REST/GraphQL wrappers around Shopify API | `architect` |
| `api-connector-builder` | Building new Shopify API client patterns | `architect` |

### Security

| Skill | Invoke when | Agent that uses it |
|-------|-------------|-------------------|
| `security-review` | Reviewing Shopify token handling, env vars, input | `security-reviewer` |
| `security-scan` | Full checklist scan before commit | `security-reviewer` |

### TDD & Verification

| Skill | Invoke when | Agent that uses it |
|-------|-------------|-------------------|
| `tdd-workflow` | Enforcing Red→Green→Refactor cycle | `tdd-guide` |
| `eval-harness` | Setting up evaluation for upload accuracy | `tdd-guide` |

### Research

| Skill | Invoke when | Agent that uses it |
|-------|-------------|-------------------|
| `search-first` | Before implementing anything — find existing patterns | Any agent |
| `deep-research` | Researching Shopify API behavior, edge cases | `planner`, `architect` |

### Continuous Learning

| Skill | Invoke when | Agent that uses it |
|-------|-------------|-------------------|
| `continuous-learning-v2` | Extracting session patterns into reusable instincts | Auto via hooks |

---

## Skill Invocation Examples

### Example 1: tdd-guide writing tests for metafield_builder.py
```
tdd-guide invokes: python-testing  → learns pytest fixture patterns
tdd-guide invokes: tdd-workflow    → enforces Red→Green→Refactor
```

### Example 2: security-reviewer checking uploader.py
```
security-reviewer invokes: security-review → runs Shopify-specific security checklist
```

### Example 3: architect designing a new batch-upload module
```
architect invokes: backend-patterns  → learns caching + API patterns
architect invokes: api-design        → learns REST envelope conventions
```

### Example 4: code-reviewer reviewing a new function
```
code-reviewer invokes: python-patterns  → checks idiomatic Python
code-reviewer invokes: coding-standards → checks size, nesting, naming
```

---

## Token Management Skills (Always Available)

| Skill | Invoke when | Saves tokens by |
|-------|-------------|-----------------|
| `strategic-compact` | Context window >60% full | Compressing history before it overflows |
| `iterative-retrieval` | Subagent needs codebase context | Progressive loading instead of dumping full files |
| `cost-aware-llm-pipeline` | Designing any multi-agent pipeline | Routing cheap tasks to Haiku, expensive to Sonnet/Opus |
| `token-budget-advisor` | User asks about response length/depth | Offering 25/50/75/100% depth choice before responding |

---

## Skills NOT Relevant to This Project

These are installed globally but not applicable here — agents should NOT invoke them for this project:

- `django-*`, `laravel-*`, `springboot-*` — wrong framework
- `frontend-patterns`, `frontend-design` — no frontend (Streamlit only)
- `golang-*`, `rust-*`, `kotlin-*` — wrong language
- `x-api`, `crosspost`, `fal-ai-media` — not applicable
- `clickhouse-io`, `jpa-patterns` — wrong DB layer

---

## Adding a New Skill

If a task requires domain knowledge not covered above:
1. Check `~/.claude/skills/` for existing skill
2. Invoke it: `Skill tool with skill name`
3. If it doesn't exist, use `deep-research` or `search-first` to gather the knowledge
4. Consider running `/evolve` after the session to promote learned patterns into a new skill
