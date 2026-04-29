import openpyxl
from openpyxl.styles import (PatternFill, Font, Alignment, Border, Side,
                              GradientFill)
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.table import Table, TableStyleInfo
from openpyxl.worksheet.filters import AutoFilter
from openpyxl.formatting.rule import ColorScaleRule, CellIsRule, FormulaRule
from openpyxl.chart import BarChart, Reference
import openpyxl.styles.numbers as num
from datetime import datetime

# ── Palette ──────────────────────────────────────────────────────────────────
BG_DARK   = "0D1117"
BG_CARD   = "161B22"
BG_HEADER = "1C2128"
ACCENT    = "58A6FF"
CRITICAL  = "F85149"
HIGH      = "FFA657"
MEDIUM    = "3FB950"
LOW       = "8B949E"
PURPLE    = "BC8CFF"
WHITE     = "E6EDF3"
MUTED     = "7D8590"

def mkfill(hex_color): return PatternFill("solid", fgColor=hex_color)
def mkfont(hex_color, bold=False, size=11, name="Calibri"):
    return Font(color=hex_color, bold=bold, size=size, name=name)
def mkalign(h="left", v="center", wrap=False):
    return Alignment(horizontal=h, vertical=v, wrap_text=wrap)
def thin_border():
    s = Side(style="thin", color="30363D")
    return Border(left=s, right=s, top=s, bottom=s)

REL_FILL = {"Critical": CRITICAL, "High": HIGH, "Medium": MEDIUM, "Low": LOW, "N/A": "30363D"}
REL_FONT = {"Critical": "FFFFFF", "High": "0D1117", "Medium": "0D1117", "Low": "E6EDF3", "N/A": "7D8590"}

# ── Master Skills Data ────────────────────────────────────────────────────────
SKILLS = [
    # name, icon, category, source, relevance, description, use_case, how_to_invoke, projects, benefit
    # AI & AGENTS
    ("claude-api","🧠","AI & Agents","ECC (158k★)","Critical","Anthropic API patterns — caching, streaming, tool use, batch, model routing","Modifying ai_enrichment.py, tuning Claude Haiku calls, adding prompt caching","Auto on `import anthropic` files · /claude-api","shopify-product-lister, any AI project","90% cost reduction via prompt caching"),
    ("cost-aware-llm-pipeline","💰","AI & Agents","ECC (158k★)","Critical","LLM cost optimization — model routing Haiku/Sonnet/Opus by task complexity","Optimizing AI enrichment spend, picking right model per task","/cost-aware-llm-pipeline","shopify-product-lister, any AI project","Reduce Claude API spend 60–80% with smart routing"),
    ("autonomous-loops","🔄","AI & Agents","ECC (158k★)","High","Sequential pipelines, PR loops, DAG orchestration for multi-step workflows","Orchestrating 4-phase Shopify upload pipeline","/autonomous-loops","shopify-product-lister","Reliable multi-step automation with error handling"),
    ("eval-harness","📊","AI & Agents","ECC (158k★)","High","Evaluation-driven development — build eval suites before features, measure quality","Testing AI enrichment quality (category/tag accuracy)","/eval-harness","shopify-product-lister","Measurable AI quality with regression detection"),
    ("iterative-retrieval","🔁","AI & Agents","ECC (158k★)","High","Progressive context refinement — retrieve more context only when needed","When subagents need to gather context incrementally","/iterative-retrieval","any agent project","50% fewer tokens in multi-step retrievals"),
    ("strategic-compact","📦","AI & Agents","ECC (158k★)","High","Manual context compaction — what to summarize vs keep verbatim in long sessions","When context window fills up during long upload sessions","/strategic-compact","all projects","Keep long sessions productive without quality loss"),
    ("prompt-optimizer","✨","AI & Agents","ECC (158k★)","High","Optimize prompts for quality, cost, reliability — CoT, few-shot, structured outputs","Improving AI enrichment prompts for category/tag generation","/prompt-optimizer","shopify-product-lister","Better AI output at lower cost"),
    ("agentic-engineering","🤖","AI & Agents","ECC (158k★)","Medium","Design principles for reliable agentic systems — state machines, error recovery","Adding new agentic features to the uploader","/agentic-engineering","any agent project","Robust agents that don't get stuck in loops"),
    ("mcp-server-patterns","🔌","AI & Agents","ECC (158k★)","Medium","Build MCP servers — resources, tools, prompts, transport patterns","Building custom Shopify MCP server","/mcp-server-patterns","custom MCP projects","First-class tool access for Claude"),
    ("council","🏛️","AI & Agents","ECC (158k★)","Medium","Multi-agent council — spawn specialized agents, aggregate outputs","Complex decisions requiring multiple perspectives","/council","any complex AI project","Better decisions through agent debate"),
    ("agent-harness-construction","🔧","AI & Agents","ECC (158k★)","Medium","Build agent execution harnesses — tool registration, memory, session management","Building new agentic capabilities","/agent-harness-construction","any agent project","Structured agent architecture"),
    ("agent-introspection-debugging","🔍","AI & Agents","ECC (158k★)","Medium","Debug agent reasoning — why did it choose that tool? Internal state visibility","When AI enrichment gives unexpected results","/agent-introspection-debugging","any AI project","Understand and fix agent reasoning failures"),
    # PYTHON
    ("python-patterns","🐍","Python","ECC (158k★)","Critical","Python idioms — type hints, dataclasses, async/await, context managers, generators","Every .py file — uploader.py, shopify_client.py, main.py","Auto on .py files · /python-patterns","shopify-product-lister","Clean, maintainable, type-safe Python"),
    ("python-testing","🧪","Python","ECC (158k★)","Critical","pytest — fixtures, parametrize, mocking, coverage, integration tests","Writing tests for uploader.py, metafield_builder.py, shopify_client.py","/python-testing","shopify-product-lister","Catch bugs before they hit production Shopify store"),
    ("api-design","🔗","Python","ECC (158k★)","Critical","REST API design — pagination, error responses, versioning, auth patterns","Understanding Shopify Admin API patterns, building internal APIs","/api-design","shopify-product-lister","Correct Shopify API usage and error handling"),
    ("regex-vs-llm-structured-text","⚖️","Python","ECC (158k★)","Critical","When to parse with regex vs LLM — performance and accuracy tradeoffs","ai_enrichment.py gender/wear-type rule-based parsing decisions","/regex-vs-llm-structured-text","shopify-product-lister","Pick right tool — faster, cheaper, reliable parsing"),
    ("backend-patterns","⚙️","Python","ECC (158k★)","High","API design, database patterns, caching, pagination, error handling","Shopify API client patterns, retry logic, rate limiting","/backend-patterns","shopify-product-lister","Robust API client with proper retry/backoff"),
    ("api-connector-builder","🔌","Python","ECC (158k★)","High","Build API connectors — auth, retry, rate limiting, response caching","Enhancing ShopifyClient with better caching and retry logic","/api-connector-builder","shopify-product-lister","Production-grade API client"),
    ("content-hash-cache-pattern","#️⃣","Python","ECC (158k★)","High","SHA-256 caching for file processing — deterministic keys, invalidation strategies","Caching AI enrichment results per product title","/content-hash-cache-pattern","shopify-product-lister","Zero redundant API calls for repeat titles"),
    ("database-migrations","🗃️","Python","ECC (158k★)","Medium","Migration patterns — schema changes without data loss","Managing metafield_definitions.json schema changes","/database-migrations","any DB project","Safe schema evolution"),
    # DESIGN
    ("ui-ux-pro-max","🎨","Design","uipro-cli","Critical","Full design system: 97 palettes, 57 fonts, 50+ styles, 99 UX guidelines, 25 chart types","Redesigning Streamlit UI, product listing dashboards, any UI work","Auto on UI requests · /ui-ux-pro-max","shopify-product-lister, any UI project","Professional design system in seconds"),
    ("frontend-design","🖼️","Design","ECC (158k★)","High","Design philosophy before touching code — bold aesthetics, distinctive typography","Building new Streamlit components or redesigning UI","/frontend-design","any frontend project","Intentional design decisions over defaults"),
    ("dashboard-builder","📊","Design","ECC (158k★)","High","Build analytics dashboards — metrics layout, data viz, filtering, real-time updates","Building upload stats dashboard or product analytics view","/dashboard-builder","shopify-product-lister","Clear, actionable upload monitoring UI"),
    ("frontend-patterns","⚛️","Design","ECC (158k★)","Medium","React/Next.js component patterns — hooks, server components, suspense, state","If building a Next.js version of the uploader UI","/frontend-patterns","Next.js projects","Correct React patterns"),
    ("liquid-glass-design","🔮","Design","ECC (158k★)","Low","iOS 26 Liquid Glass design system — translucent effects, depth layers","Mobile app UI","/liquid-glass-design","iOS apps","Native iOS 26 look"),
    # SEO
    ("seo","🔍","SEO","claude-seo","High","Master SEO skill — orchestrates all 23 sub-skills, full-spectrum strategy","Comprehensive SEO strategy for Saadaa Design store","/seo [url or topic]","saadaa-design.myshopify.com","Complete SEO coverage from one entry point"),
    ("seo-audit","🔎","SEO","claude-seo","High","Full site SEO audit with PDF/Excel export — technical, content, backlinks, schema","Auditing saadaa-design.myshopify.com for SEO issues","/seo-audit [url]","any website","Actionable SEO fix list with priority ranking"),
    ("seo-ecommerce","🛒","SEO","claude-seo","Critical","E-commerce SEO — product schema, category pages, Shopify-specific, merchant rich results","Optimizing Shopify product pages, collection SEO","/seo-ecommerce [url]","shopify-product-lister","Higher product visibility in Google Shopping + organic"),
    ("seo-technical","⚙️","SEO","claude-seo","High","Technical SEO — crawlability, Core Web Vitals, structured data, canonicals","Fixing technical issues on the Shopify store","/seo-technical [url]","any website","Remove technical barriers to ranking"),
    ("seo-content","📝","SEO","claude-seo","High","Content SEO — keyword research, content gap, topical authority, E-E-A-T signals","Writing SEO-optimized product descriptions for bulk upload","/seo-content [topic]","shopify-product-lister","Products rank for buyer-intent keywords"),
    ("seo-schema","🏷️","SEO","claude-seo","High","Schema markup — Product, Organization, BreadcrumbList, FAQ, Review","Adding rich results markup to Shopify product pages","/seo-schema [page type]","saadaa-design","Rich snippets in search — higher CTR"),
    ("seo-page","📄","SEO","claude-seo","High","Single-page SEO — title, meta, headings, content structure, internal links","Optimizing individual product pages after upload","/seo-page [url]","shopify product pages","Per-page ranking improvement"),
    ("seo-images","🖼️","SEO","claude-seo","High","Image SEO — alt text, file naming, WebP, lazy loading, image sitemaps","Optimizing product images during upload","/seo-images","shopify-product-lister","Images appear in Google Image search"),
    ("seo-plan","📋","SEO","claude-seo","High","Full SEO roadmap — 90-day plan, prioritized actions, effort vs impact matrix","Creating SEO strategy for Saadaa Design store","/seo-plan [domain]","saadaa-design","Prioritized roadmap instead of random SEO tasks"),
    ("seo-geo","🌐","SEO","claude-seo","Medium","GEO/AEO — Generative Engine Optimization for AI search (ChatGPT, Perplexity, Gemini)","Making Saadaa products discoverable via AI search engines","/seo-geo [brand]","any brand","AI search visibility alongside traditional SEO"),
    ("seo-competitor-pages","🏁","SEO","claude-seo","Medium","Competitor page analysis — what's ranking, why, content gaps","Analyzing competitor apparel stores for content gaps","/seo-competitor-pages [url]","saadaa-design","Find easy-win keyword opportunities"),
    ("seo-backlinks","🔗","SEO","claude-seo","Medium","Backlink analysis, toxic link audit, link building strategy, competitor gap","Building domain authority for saadaa-design.com","/seo-backlinks [domain]","any website","Higher DA = better rankings"),
    ("seo-programmatic","🤖","SEO","claude-seo","Medium","Programmatic SEO — generate 1000s of pages from data, template strategy","Auto-generating collection/category pages from product data","/seo-programmatic","large catalog stores","Scale organic traffic with data-driven pages"),
    ("seo-cluster","🕸️","SEO","claude-seo","Medium","Topic cluster strategy — pillar pages, cluster content, internal linking","Building topical authority around apparel categories","/seo-cluster [topic]","content-heavy sites","Topical authority → better rankings"),
    ("seo-drift","📉","SEO","claude-seo","Medium","Detect and fix content/ranking drift — pages losing rankings over time","Monitoring which products lose organic visibility","/seo-drift [domain]","established sites","Catch rank drops before they compound"),
    ("seo-sitemap","🗺️","SEO","claude-seo","Medium","XML sitemap generation, validation, submission, update frequency","Shopify sitemap optimization","/seo-sitemap [domain]","any website","Faster indexing of new products"),
    ("seo-image-gen","🎨","SEO","claude-seo","Medium","AI-generated SEO-optimized product images — aspect ratios, naming, compression","Generating product imagery with proper SEO attributes","/seo-image-gen","e-commerce","SEO-ready product imagery at scale"),
    ("seo-google","🔵","SEO","claude-seo","Medium","Google-specific — Search Console integration, GSC data analysis, algorithm recovery","Analyzing Google Search Console data for the store","/seo-google","any Google-indexed site","Act on real GSC data"),
    ("seo-sxo","🎯","SEO","claude-seo","Medium","SXO (Search Experience Optimization) — SEO + UX for better engagement signals","Improving product page UX to reduce bounce rate","/seo-sxo","any website","Better UX signals = better rankings"),
    ("seo-local","📍","SEO","claude-seo","Low","Local SEO — Google Business Profile, local citations, map pack optimization","Physical store presence","/seo-local","local businesses","Local search visibility"),
    ("seo-hreflang","🌍","SEO","claude-seo","Low","International SEO — hreflang tags, geo-targeting, multi-language sitemap","Expanding to international markets","/seo-hreflang","international sites","Serve right content to right country"),
    ("seo-maps","🗺️","SEO","claude-seo","Low","Google Maps/Local Pack optimization for physical locations","Physical store presence","/seo-maps","local businesses","Map pack visibility"),
    # SECURITY
    ("security-review","🛡️","Security","ECC (158k★)","Critical","Comprehensive security checklist — OWASP Top 10, secrets, injection, auth","Before every PR — Shopify token handling, Excel input validation","Auto before code review · /security-review","shopify-product-lister","No accidental leaks or injection vulnerabilities"),
    ("security-scan","🔒","Security","ECC (158k★)","High","AgentShield security auditor — static analysis, dependency vulns, misconfig",  "Scanning the codebase for security issues","/security-scan","all projects","Automated vulnerability detection"),
    ("security-bounty-hunter","🎯","Security","ECC (158k★)","Low","Bug bounty patterns — OWASP, API security, authentication flaws","Auditing Shopify API integration for security flaws","/security-bounty-hunter","API projects","Find security issues before attackers do"),
    # CONTENT
    ("article-writing","✍️","Content","ECC (158k★)","Critical","Long-form writing without generic AI tone — source-derived, voice-consistent","Writing product descriptions for bulk upload, brand copy","/article-writing [topic]","shopify-product-lister","Product descriptions that convert, not generic filler"),
    ("content-engine","🚀","Content","ECC (158k★)","High","Multi-platform content repurposing — one product → Instagram, tweet, email, blog","Marketing Saadaa Design products across channels after upload","/content-engine [product name]","saadaa-design","10x content output from single product listing"),
    ("brand-voice","🎙️","Content","ECC (158k★)","High","Extract and apply brand voice from existing content — tone, vocabulary, style","Ensuring all product descriptions match Saadaa Design tone","/brand-voice [sample content]","saadaa-design","Consistent brand identity across all products"),
    ("market-research","📈","Content","ECC (158k★)","High","Source-attributed competitor research, market sizing, trend analysis","Researching apparel trends, competitor pricing","/market-research [topic]","saadaa-design","Data-driven product and pricing decisions"),
    ("crosspost","📢","Content","ECC (158k★)","Medium","Cross-platform content distribution — format content for each platform's algorithm","Posting new arrivals to Instagram, Twitter, WhatsApp","/crosspost [content]","saadaa-design marketing","Platform-optimized posts for each channel"),
    ("social-graph-ranker","📊","Content","ECC (158k★)","Medium","Rank social content for algorithmic performance — timing, hashtags, engagement hooks","Optimizing Saadaa Design social posts for reach","/social-graph-ranker [post]","saadaa-design","Higher organic reach on social platforms"),
    ("lead-intelligence","🎯","Content","ECC (158k★)","Medium","Lead research — identify, qualify, enrich prospect data for outreach","Finding wholesale buyers or brand collaborators","/lead-intelligence [segment]","saadaa-design B2B","Qualified leads with contact info"),
    ("investor-materials","💼","Content","ECC (158k★)","Low","Pitch decks, one-pagers, financial models for fundraising","If seeking investment for Saadaa Design","/investor-materials","startups","Professional fundraising materials"),
    # WORKFLOW
    ("tdd-workflow","🧪","Workflow","ECC (158k★)","Critical","Test-driven development — failing test first, implement, refactor. 80%+ coverage","Adding new features to uploader.py, metafield_builder.py","/tdd-workflow","all coding projects","Features that work correctly from the start"),
    ("verification-loop","✅","Workflow","ECC (158k★)","Critical","Continuous build → test → lint → typecheck → security loop. Fails fast","After every significant change to the codebase","/verification-loop","all coding projects","No broken code reaches production"),
    ("coding-standards","📏","Workflow","ECC (158k★)","High","Universal coding standards — naming, file structure, documentation rules","Reviewing code consistency across all Python files","/coding-standards","all coding projects","Consistent, readable codebase"),
    ("plankton-code-quality","🔬","Workflow","ECC (158k★)","High","Write-time quality enforcement — checks quality as you write, not after","Real-time quality checks while coding new features","/plankton-code-quality","all coding projects","Catch quality issues before they pile up"),
    ("continuous-learning-v2","🧬","Workflow","ECC (158k★)","High","Instinct-based learning with confidence scoring — builds from session patterns","Building long-term project knowledge base","/continuous-learning-v2","all projects","Better decisions as system learns your codebase"),
    ("search-first","🔎","Workflow","ECC (158k★)","High","Research-before-coding — always check docs, existing solutions before writing code","Before adding any new Shopify API integration","/search-first [topic]","all projects","Avoid reinventing what already exists"),
    ("e2e-testing","🎭","Workflow","ECC (158k★)","Medium","Playwright E2E tests, Page Object Model, visual regression testing","Testing the Streamlit UI end-to-end","/e2e-testing","shopify-product-lister UI","UI regressions caught before users see them"),
    ("skill-stocktake","📋","Workflow","ECC (158k★)","Medium","Audit installed skills — quality, conflicts, coverage gaps","Reviewing your skill collection after bulk install","/skill-stocktake","all","Know what you have and what's missing"),
    ("ecc-tools-cost-audit","💸","Workflow","ECC (158k★)","Medium","Audit token usage across ECC tools — find expensive patterns","Monitoring Claude API spend","/ecc-tools-cost-audit","all AI projects","Control costs with usage visibility"),
    ("token-budget-advisor","💰","Workflow","ECC (158k★)","Medium","Advise on token budget allocation across context window","Managing context in long upload sessions","/token-budget-advisor","all AI projects","Stay under context limits without losing quality"),
    ("code-tour","🗺️","Workflow","ECC (158k★)","Medium","Generate interactive code tours for new contributors","Onboarding new developers to this project","/code-tour","any project","Hours of onboarding → minutes"),
    # SUPERPOWERS
    ("superpowers:write-plan","📋","Superpowers","Superpowers (156k★)","Critical","Write detailed implementation plans with bite-sized, checkable tasks before coding","Before every non-trivial feature addition or bug fix","/superpowers:write-plan [task]","all projects","Clear roadmap, no wasted effort"),
    ("superpowers:systematic-debugging","🐛","Superpowers","Superpowers (156k★)","Critical","4-phase root cause analysis: Observe → Hypothesize → Test → Fix. Never guess","Any bug in uploader.py, Shopify API errors, metafield failures","/superpowers:systematic-debugging [error]","shopify-product-lister","Fix actual root cause, not symptoms"),
    ("superpowers:verification-before-completion","✅","Superpowers","Superpowers (156k★)","Critical","Validate fixes actually solve the problem before marking done","After every bug fix in the upload pipeline","/superpowers:verification-before-completion","all projects","No false 'fixed' — actual verification"),
    ("superpowers:dispatching-parallel-agents","⚡","Superpowers","Superpowers (156k★)","Critical","Concurrent subagent workflows — run independent tasks in parallel","Running validation + enrichment + image processing in parallel","/superpowers:dispatching-parallel-agents [tasks]","shopify-product-lister","3–5x faster multi-step operations"),
    ("superpowers:test-driven-development","🔴","Superpowers","Superpowers (156k★)","Critical","RED-GREEN-REFACTOR cycle with testing anti-patterns reference","Adding new metafield types, new validation rules","/superpowers:test-driven-development","all coding projects","Bug-free feature additions"),
    ("superpowers:execute-plan","▶️","Superpowers","Superpowers (156k★)","Critical","Execute a written plan with human checkpoints at key milestones","After writing a plan — execute it step by step","/superpowers:execute-plan","all projects","Structured execution with progress visibility"),
    ("superpowers:brainstorming","💡","Superpowers","Superpowers (156k★)","High","Socratic design refinement — asks probing questions to improve ideas before building","Designing new features, architectural decisions","/superpowers:brainstorming [idea]","all projects","Better ideas through structured questioning"),
    ("superpowers:subagent-driven-development","🤝","Superpowers","Superpowers (156k★)","High","Fast iteration with two-stage review — subagent implements, reviewer checks","Large feature additions that need careful review","/superpowers:subagent-driven-development [feature]","all projects","Faster development with quality gate"),
    ("superpowers:requesting-code-review","👀","Superpowers","Superpowers (156k★)","High","Pre-review checklist — prepare code for review with proper context","Before every PR on this project","/superpowers:requesting-code-review","all projects","Higher quality PRs, faster reviews"),
    ("superpowers:receiving-code-review","📥","Superpowers","Superpowers (156k★)","High","Process code review feedback systematically — prioritize, respond, fix","Processing review feedback on PR","/superpowers:receiving-code-review","all projects","Address feedback completely, not partially"),
    ("superpowers:using-git-worktrees","🌿","Superpowers","Superpowers (156k★)","Medium","Parallel development branches using git worktrees","Working on hotfix while developing new feature","/superpowers:using-git-worktrees","all projects","Parallel development without branch switching"),
    ("superpowers:finishing-a-development-branch","🏁","Superpowers","Superpowers (156k★)","Medium","Merge/PR decision workflow — squash vs merge, cleanup, documentation","Completing any feature branch","/superpowers:finishing-a-development-branch","all projects","Clean git history, proper PR"),
    ("superpowers:writing-skills","📝","Superpowers","Superpowers (156k★)","Medium","Create new skills — SKILL.md format, frontmatter, triggers","Creating custom skills for Shopify-specific workflows","/superpowers:writing-skills [name]","all projects","Custom automation for your specific needs"),
    # VIDEO
    ("remotion-video-creation","🎬","Video & Media","ECC (158k★)","Medium","Programmatic video creation with React — product showcases, animated ads","Creating product launch videos for Saadaa Design","/remotion-video-creation [concept]","saadaa-design marketing","Professional product videos at scale"),
    ("fal-ai-media","🌟","Video & Media","ECC (158k★)","Medium","Unified image, video, audio generation via fal.ai — product mockups, lifestyle imagery","Generating product lifestyle images for Saadaa Design","/fal-ai-media [prompt]","saadaa-design","Professional product imagery without photoshoot"),
    ("video-editing","✂️","Video & Media","ECC (158k★)","Low","AI-assisted video editing with FFmpeg — cuts, transitions, captions","Editing product video content","/video-editing [path]","content creation","Automated video post-processing"),
    ("videodb","🗄️","Video & Media","ECC (158k★)","Low","Video database — ingestion, semantic search, scene detection, clip extraction","Managing product video library","/videodb","video-heavy projects","Search video content by meaning"),
    ("manim-video","📐","Video & Media","ECC (158k★)","Low","Mathematical animation creation with Manim — charts, data animations","Creating data visualization animations","/manim-video [concept]","data visualization","Animated explanations of complex data"),
    # DEVOPS
    ("github-ops","🐙","DevOps","ECC (158k★)","High","GitHub automation — issues, PRs, Actions, releases, branch protection","Setting up CI/CD for this project","/github-ops","all GitHub projects","Automated GitHub workflows"),
    ("google-workspace-ops","📁","DevOps","ECC (158k★)","Critical","Gmail, Google Sheets, Drive, Calendar, Chat automation via API","Managing the Google Sheets audit log in sheet_logger.py","/google-workspace-ops","shopify-product-lister","Robust Sheets integration and audit logging"),
    ("docker-patterns","🐳","DevOps","ECC (158k★)","Medium","Docker Compose, networking, volumes, security, multi-stage builds","Containerizing the Shopify uploader app","/docker-patterns","any deployed app","Portable, reproducible deployment"),
    ("deployment-patterns","🚀","DevOps","ECC (158k★)","Medium","CI/CD, Docker, health checks, rollbacks, blue-green deployments","Deploying Streamlit app to cloud","/deployment-patterns","any deployed app","Safe, automated deployments"),
    ("jira-integration","📌","DevOps","ECC (158k★)","Low","Jira issues, sprints, JQL queries, bulk operations","If using Jira for project management","/jira-integration","Jira-managed projects","Claude ↔ Jira bidirectional sync"),
    # RESEARCH
    ("graphify","🕸️","Research","graphify (pip)","High","Turn any codebase into a queryable knowledge graph — nodes, edges, communities, HTML report","Understanding codebase structure, impact analysis of changes","/graphify . (index repo)","all projects","Instant structural understanding, faster code navigation"),
    ("deep-research","🔬","Research","ECC (158k★)","High","Multi-source research with attribution — web, docs, papers. Returns cited findings","Researching Shopify API changes, metafield types, taxonomy updates","/deep-research [topic]","all projects","Thorough research with sources, not hallucinations"),
    ("documentation-lookup","📖","Research","ECC (158k★)","High","API reference lookup via Context7 — current docs, not training data","Looking up Shopify Admin API docs, GraphQL schema","/documentation-lookup [api]","shopify-product-lister","Accurate, current API docs — no hallucinated endpoints"),
    ("knowledge-ops","📚","Research","ECC (158k★)","Medium","Knowledge management — build, query, update internal knowledge bases","Managing Shopify API knowledge, metafield documentation","/knowledge-ops","knowledge-heavy projects","Persistent, queryable project knowledge"),
    ("exa-search","🔍","Research","ECC (158k★)","Medium","Neural search via Exa MCP — semantic search across the web","Finding similar products, trend research","/exa-search [query]","research tasks","Meaning-based search vs keyword search"),
    # BUSINESS
    ("inventory-demand-planning","📦","Business","ECC (158k★)","High","Inventory forecasting, demand planning, reorder points, stockout prevention","Planning product quantities for Shopify uploads based on demand","/inventory-demand-planning [data]","shopify-product-lister","Right stock levels — no oversell or stockout"),
    ("product-capability","⚡","Business","ECC (158k★)","Medium","Product capability analysis — feature mapping, gap identification, roadmap","Planning new uploader features","/product-capability","product development","Data-driven feature prioritization"),
    ("customer-billing-ops","💳","Business","ECC (158k★)","Low","Billing automation, invoice generation, payment reconciliation","Handling Saadaa Design billing","/customer-billing-ops","e-commerce","Automated billing workflows"),
    ("finance-billing-ops","💰","Business","ECC (158k★)","Low","Financial operations — P&L analysis, cash flow, expense categorization","Financial reporting for Saadaa Design","/finance-billing-ops","business finance","Automated financial analysis"),
    # OTHER
    ("blueprint","📐","Other","ECC (158k★)","High","Architecture blueprints — system design, component diagrams, API contracts before building","Planning major refactors or new subsystems","/blueprint [system name]","all projects","Aligned architecture before writing code"),
    ("data-scraper-agent","🕷️","Other","ECC (158k★)","Medium","Web scraping agent — extract structured data from any website","Scraping competitor product data for pricing","/data-scraper-agent [url]","data collection","Automated competitor data collection"),
    ("email-ops","📧","Other","ECC (158k★)","Medium","Email automation — compose, send, parse, categorize, respond to emails","Automated customer communication for orders","/email-ops","e-commerce","Automated email workflows"),
    ("configure-ecc","⚙️","Other","ECC (158k★)","Medium","Interactive ECC configuration wizard — customize installed skills and modules","Reconfiguring ECC after install","/configure-ecc","all","Tailored ECC setup for your needs"),
]

MCP_DATA = [
    # name, transport, install_command, env_vars, relevance, description, use_case, benefit
    ("shopify-dev","npx","claude mcp add shopify-dev -- npx -y @shopify/dev-mcp@latest","SHOPIFY_ACCESS_TOKEN, MYSHOPIFY_DOMAIN","Critical","Official Shopify Dev MCP — Admin API, storefront, metafields, products, orders","Direct product creation, variant management, publishing from Claude","Live Shopify store control without writing API code"),
    ("shopify-admin","npx","claude mcp add shopify-admin -- npx -y shopify-mcp --accessToken=TOKEN --domain=STORE.myshopify.com","SHOPIFY_ACCESS_TOKEN","Critical","Shopify Admin API MCP — full GraphQL + REST access with all write operations","All 4 upload phases directly through Claude",  "Complete Shopify Admin API access with Auth"),
    ("filesystem","npx","claude mcp add filesystem -- npx -y @modelcontextprotocol/server-filesystem D:/Claude\\ Code/shopify-product-lister","(none)","Critical","Read/write local files — Excel templates, .env, upload results, logs","Reading Excel uploads, writing output files directly","Full local file access without Bash tool"),
    ("github","http","claude mcp add github --scope user --transport http https://mcp.github.com","GITHUB_TOKEN","High","Official GitHub MCP — repos, issues, PRs, Actions, code search","Managing this repo's issues, PRs, releases","GitHub automation from Claude directly"),
    ("context7","npx","claude mcp add context7 -- npx -y @upstash/context7-mcp","(none)","High","Live API documentation lookup — Shopify, Python, any library docs","Looking up Shopify GraphQL schema, Python stdlib docs","Accurate, current docs instead of hallucinated APIs"),
    ("brave-search","npx","claude mcp add brave-search -- npx -y @modelcontextprotocol/server-brave-search","BRAVE_API_KEY","High","Web search with privacy — research competitor products, trends, pricing","Market research, trend analysis, competitor pricing",  "Web search without leaving Claude"),
    ("google-sheets","npx","claude mcp add google-sheets -- npx -y @modelcontextprotocol/server-google-sheets","GOOGLE_SERVICE_ACCOUNT_JSON","Critical","Google Sheets read/write — audit log, upload tracking, product data management","Managing upload audit log in Google Sheets directly","Direct Sheets access without gspread code"),
    ("memory","npx","claude mcp add memory -- npx -y @modelcontextprotocol/server-memory","(none)","High","Persistent knowledge graph memory — store facts across sessions","Remember Shopify store config, metafield definitions, recurring issues","Persistent project knowledge between conversations"),
    ("playwright","npx","claude mcp add playwright -- npx -y @modelcontextprotocol/server-playwright","(none)","Medium","Browser automation — test Streamlit UI, scrape competitor sites","End-to-end UI testing, competitor product research","Automated browser control for testing and research"),
    ("fetch","npx","claude mcp add fetch -- npx -y @modelcontextprotocol/server-fetch","(none)","High","Fetch any URL and return content — API testing, web scraping, doc lookup","Testing Shopify webhook endpoints, fetching competitor pages","Direct HTTP calls without writing request code"),
    ("git","npx","claude mcp add git -- npx -y @modelcontextprotocol/server-git","(none)","High","Git operations — commits, branches, diffs, history, blame","Code history analysis, automated commits, branch management","Full git control from Claude"),
    ("notion","http","claude mcp add notion --transport http https://mcp.notion.so","NOTION_TOKEN","Medium","Notion integration — pages, databases, blocks read/write","Project management, knowledge base in Notion","Notion ↔ Claude bidirectional sync"),
    ("linear","http","claude mcp add linear --transport http https://mcp.linear.app","LINEAR_API_KEY","Low","Linear project management — issues, projects, cycles, roadmap","If using Linear for task tracking","Issues and roadmap from Claude"),
    ("puppeteer","npx","claude mcp add puppeteer -- npx -y @modelcontextprotocol/server-puppeteer","(none)","Medium","Puppeteer browser automation — screenshots, PDF generation, scraping","Taking screenshots of Shopify products, generating PDF reports","Visual browser automation"),
    ("sqlite","npx","claude mcp add sqlite -- npx -y @modelcontextprotocol/server-sqlite","(none)","Low","SQLite database operations — queries, schema management","Local data storage for caching upload results","SQL database access from Claude"),
    ("google-drive","npx","claude mcp add google-drive -- npx -y @modelcontextprotocol/server-google-drive","GOOGLE_SERVICE_ACCOUNT_JSON","Medium","Google Drive — upload, download, search files","Managing Excel templates, sharing upload results","Drive file management from Claude"),
    ("postgres","npx","claude mcp add postgres -- npx -y @modelcontextprotocol/server-postgres","POSTGRES_CONNECTION_STRING","Low","PostgreSQL natural language queries — analytics, reporting","If using Postgres for data storage","SQL from natural language"),
    ("sentry","npx","claude mcp add sentry -- npx -y @sentry/mcp-server","SENTRY_AUTH_TOKEN, SENTRY_ORG","Low","Sentry error tracking — issues, events, releases, performance","Monitoring production errors in Streamlit app","Error investigation from Claude"),
]

# ── Build Workbook ─────────────────────────────────────────────────────────────
wb = openpyxl.Workbook()

# ── SHEET 1: All Skills ────────────────────────────────────────────────────────
ws1 = wb.active
ws1.title = "All Skills"
ws1.sheet_view.showGridLines = False
ws1.sheet_properties.tabColor = "58A6FF"

COLS = ["#","Skill Name","Icon","Category","Source","Relevance",
        "Description","Use Case","How to Invoke","Best For Projects","Benefit"]
WIDTHS = [5, 6, 28, 18, 18, 12, 50, 45, 40, 35, 45]

# Title row
ws1.merge_cells("A1:K1")
ws1["A1"] = "⚡  Claude Skills Knowledge Base — Saadaa Design"
ws1["A1"].fill = mkfill(BG_HEADER)
ws1["A1"].font = mkfont(ACCENT, bold=True, size=16)
ws1["A1"].alignment = mkalign("center")
ws1.row_dimensions[1].height = 40

# Subtitle
ws1.merge_cells("A2:K2")
ws1["A2"] = f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}  ·  Sources: ECC (158k★) · Superpowers (156k★) · claude-seo · ui-ux-pro-max  ·  Total: {len(SKILLS)} skills"
ws1["A2"].fill = mkfill(BG_CARD)
ws1["A2"].font = mkfont(MUTED, size=10)
ws1["A2"].alignment = mkalign("center")
ws1.row_dimensions[2].height = 22

# Header row
for ci, (col, w) in enumerate(zip(COLS, WIDTHS), 1):
    cell = ws1.cell(row=3, column=ci, value=col)
    cell.fill = mkfill(BG_CARD)
    cell.font = mkfont(ACCENT, bold=True, size=11)
    cell.alignment = mkalign("center")
    cell.border = thin_border()
    ws1.column_dimensions[get_column_letter(ci)].width = w
ws1.row_dimensions[3].height = 28

# Data rows
for ri, s in enumerate(SKILLS, 1):
    row_num = ri + 3
    row_data = [ri] + list(s)
    fill_color = BG_CARD if ri % 2 == 0 else BG_DARK
    rel = s[4]
    rel_color = REL_FILL.get(rel, "30363D")
    rel_fcolor = REL_FONT.get(rel, WHITE)

    for ci, val in enumerate(row_data, 1):
        cell = ws1.cell(row=row_num, column=ci, value=val)
        cell.fill = mkfill(fill_color)
        cell.font = mkfont(WHITE if ci != 6 else rel_fcolor, size=10)
        cell.alignment = mkalign("center" if ci <= 2 else "left", wrap=ci >= 7)
        cell.border = thin_border()
        if ci == 6:
            cell.fill = mkfill(rel_color)
            cell.font = mkfont(rel_fcolor, bold=True, size=10)
            cell.alignment = mkalign("center")
    ws1.row_dimensions[row_num].height = 48

ws1.freeze_panes = "A4"

# ── SHEET 2: Critical Skills for This Project ─────────────────────────────────
ws2 = wb.create_sheet("🔴 Critical for Project")
ws2.sheet_view.showGridLines = False
ws2.sheet_properties.tabColor = CRITICAL

critical = [s for s in SKILLS if s[4] == "Critical"]

ws2.merge_cells("A1:K1")
ws2["A1"] = f"🔴  Critical Skills for shopify-product-lister  ({len(critical)} skills)"
ws2["A1"].fill = mkfill(CRITICAL)
ws2["A1"].font = mkfont(WHITE, bold=True, size=14)
ws2["A1"].alignment = mkalign("center")
ws2.row_dimensions[1].height = 36

for ci, (col, w) in enumerate(zip(COLS, WIDTHS), 1):
    cell = ws2.cell(row=2, column=ci, value=col)
    cell.fill = mkfill(BG_CARD)
    cell.font = mkfont(ACCENT, bold=True)
    cell.alignment = mkalign("center")
    cell.border = thin_border()
    ws2.column_dimensions[get_column_letter(ci)].width = w
ws2.row_dimensions[2].height = 28

for ri, s in enumerate(critical, 1):
    row_data = [ri] + list(s)
    fill = BG_CARD if ri % 2 == 0 else BG_DARK
    for ci, val in enumerate(row_data, 1):
        cell = ws2.cell(row=ri+2, column=ci, value=val)
        cell.fill = mkfill(fill)
        cell.font = mkfont(WHITE if ci != 6 else "FFFFFF", size=10, bold=(ci==6))
        cell.alignment = mkalign("center" if ci<=2 else "left", wrap=(ci>=7))
        cell.border = thin_border()
        if ci == 6:
            cell.fill = mkfill(CRITICAL)
    ws2.row_dimensions[ri+2].height = 48

ws2.freeze_panes = "A3"

# ── SHEET 3: By Category Summary ─────────────────────────────────────────────
ws3 = wb.create_sheet("📂 By Category")
ws3.sheet_view.showGridLines = False
ws3.sheet_properties.tabColor = PURPLE

from collections import Counter, defaultdict
cats = defaultdict(list)
for s in SKILLS:
    cats[s[2]].append(s)

ws3.merge_cells("A1:F1")
ws3["A1"] = "📂  Skills by Category"
ws3["A1"].fill = mkfill(BG_HEADER)
ws3["A1"].font = mkfont(PURPLE, bold=True, size=14)
ws3["A1"].alignment = mkalign("center")
ws3.row_dimensions[1].height = 36

ws3.column_dimensions["A"].width = 22
ws3.column_dimensions["B"].width = 10
ws3.column_dimensions["C"].width = 12
ws3.column_dimensions["D"].width = 12
ws3.column_dimensions["E"].width = 12
ws3.column_dimensions["F"].width = 12

hdr = ["Category","Total","Critical","High","Medium","Low"]
for ci, h in enumerate(hdr, 1):
    cell = ws3.cell(row=2, column=ci, value=h)
    cell.fill = mkfill(BG_CARD)
    cell.font = mkfont(ACCENT, bold=True)
    cell.alignment = mkalign("center")
    cell.border = thin_border()
ws3.row_dimensions[2].height = 28

CAT_COLORS = {
    "AI & Agents": "1F6FEB", "Python": "3D8A3D", "Design": "A550A5",
    "SEO": "B08800", "Security": "C41E3A", "Content": "1A7F64",
    "Workflow": "386699", "Superpowers": "7B4FCC", "Video & Media": "A63D2F",
    "DevOps": "1D6E4E", "Research": "5A6E3A", "Business": "7A5C00",
    "Other": "30363D"
}

for ri, (cat, skills_in_cat) in enumerate(sorted(cats.items()), 1):
    counts = Counter(s[4] for s in skills_in_cat)
    row_num = ri + 2
    row_data = [cat, len(skills_in_cat), counts.get("Critical",0),
                counts.get("High",0), counts.get("Medium",0), counts.get("Low",0)]
    cat_color = CAT_COLORS.get(cat, "30363D")
    fill = BG_CARD if ri % 2 == 0 else BG_DARK
    for ci, val in enumerate(row_data, 1):
        cell = ws3.cell(row=row_num, column=ci, value=val)
        cell.fill = mkfill(cat_color if ci==1 else fill)
        cell.font = mkfont(WHITE, bold=(ci==1 or ci==2))
        cell.alignment = mkalign("center" if ci > 1 else "left")
        cell.border = thin_border()
        if ci == 3 and val > 0: cell.font = mkfont(CRITICAL, bold=True)
        elif ci == 4 and val > 0: cell.font = mkfont(HIGH, bold=True)
        elif ci == 5 and val > 0: cell.font = mkfont(MEDIUM, bold=True)
    ws3.row_dimensions[row_num].height = 24

# Skills detail under each category
current_row = len(cats) + 4
ws3.merge_cells(f"A{current_row}:F{current_row}")
ws3.cell(row=current_row, column=1, value="─── Skill Details by Category ───").fill = mkfill(BG_HEADER)
ws3.cell(row=current_row, column=1).font = mkfont(MUTED, bold=True)
ws3.cell(row=current_row, column=1).alignment = mkalign("center")
current_row += 1

for cat, skills_in_cat in sorted(cats.items()):
    cat_color = CAT_COLORS.get(cat, "30363D")
    ws3.merge_cells(f"A{current_row}:F{current_row}")
    ws3.cell(row=current_row, column=1, value=f"  {cat}  ({len(skills_in_cat)} skills)").fill = mkfill(cat_color)
    ws3.cell(row=current_row, column=1).font = mkfont(WHITE, bold=True)
    ws3.cell(row=current_row, column=1).alignment = mkalign("left")
    ws3.row_dimensions[current_row].height = 22
    current_row += 1
    for s in skills_in_cat:
        rel_color = REL_FILL.get(s[4], "30363D")
        data = [s[1]+" "+s[0], s[4], s[6][:80]+"…" if len(s[6])>80 else s[6], s[7][:50]+"…" if len(s[7])>50 else s[7], s[8], s[9][:50]+"…" if len(s[9])>50 else s[9]]
        for ci, val in enumerate(data, 1):
            cell = ws3.cell(row=current_row, column=ci, value=val)
            cell.fill = mkfill(BG_DARK)
            cell.font = mkfont(WHITE if ci!=2 else REL_FONT.get(s[4], WHITE), size=9, bold=(ci==2))
            cell.alignment = mkalign("left", wrap=True)
            cell.border = thin_border()
            if ci == 2: cell.fill = mkfill(rel_color)
        ws3.row_dimensions[current_row].height = 32
        current_row += 1

ws3.freeze_panes = "A3"

# ── SHEET 4: MCP Servers ──────────────────────────────────────────────────────
ws4 = wb.create_sheet("🔌 MCP Servers")
ws4.sheet_view.showGridLines = False
ws4.sheet_properties.tabColor = HIGH

ws4.merge_cells("A1:H1")
ws4["A1"] = f"🔌  MCP Servers for Claude Code  ({len(MCP_DATA)} servers)"
ws4["A1"].fill = mkfill(HIGH)
ws4["A1"].font = mkfont("0D1117", bold=True, size=14)
ws4["A1"].alignment = mkalign("center")
ws4.row_dimensions[1].height = 36

mcp_cols = ["#","Server Name","Transport","Install Command","Env Vars Required","Relevance","Description","Use Case / Benefit"]
mcp_widths = [5, 18, 10, 60, 35, 12, 45, 50]
for ci, (col, w) in enumerate(zip(mcp_cols, mcp_widths), 1):
    cell = ws4.cell(row=2, column=ci, value=col)
    cell.fill = mkfill(BG_CARD)
    cell.font = mkfont(ACCENT, bold=True)
    cell.alignment = mkalign("center")
    cell.border = thin_border()
    ws4.column_dimensions[get_column_letter(ci)].width = w
ws4.row_dimensions[2].height = 28

for ri, m in enumerate(MCP_DATA, 1):
    row_num = ri + 2
    name, transport, cmd, env, rel, desc, use_case, benefit = m
    rel_color = REL_FILL.get(rel, "30363D")
    rel_fcolor = REL_FONT.get(rel, WHITE)
    row_data = [ri, name, transport, cmd, env, rel, desc, f"{use_case}\n→ {benefit}"]
    fill = BG_CARD if ri % 2 == 0 else BG_DARK
    for ci, val in enumerate(row_data, 1):
        cell = ws4.cell(row=row_num, column=ci, value=val)
        cell.fill = mkfill(fill)
        cell.font = mkfont(WHITE if ci!=6 else rel_fcolor, size=10, bold=(ci==6))
        cell.alignment = mkalign("center" if ci<=3 else "left", wrap=(ci>=4))
        cell.border = thin_border()
        if ci == 6:
            cell.fill = mkfill(rel_color)
    ws4.row_dimensions[row_num].height = 52

ws4.freeze_panes = "A3"

# ── SHEET 5: Quick Reference ──────────────────────────────────────────────────
ws5 = wb.create_sheet("⚡ Quick Reference")
ws5.sheet_view.showGridLines = False
ws5.sheet_properties.tabColor = MEDIUM

ws5.column_dimensions["A"].width = 28
ws5.column_dimensions["B"].width = 42
ws5.column_dimensions["C"].width = 18
ws5.column_dimensions["D"].width = 14

ws5.merge_cells("A1:D1")
ws5["A1"] = "⚡  Quick Reference — Most Used Skills for shopify-product-lister"
ws5["A1"].fill = mkfill(MEDIUM)
ws5["A1"].font = mkfont("0D1117", bold=True, size=14)
ws5["A1"].alignment = mkalign("center")
ws5.row_dimensions[1].height = 36

sections = [
    ("🐛 DEBUGGING", ["superpowers:systematic-debugging","superpowers:verification-before-completion","agent-introspection-debugging"]),
    ("🛒 SHOPIFY UPLOADS", ["python-patterns","api-design","security-review","verification-loop","autonomous-loops"]),
    ("🎨 UI WORK", ["ui-ux-pro-max","frontend-design","dashboard-builder"]),
    ("🤖 AI ENRICHMENT", ["claude-api","cost-aware-llm-pipeline","prompt-optimizer","regex-vs-llm-structured-text","eval-harness"]),
    ("📊 GOOGLE SHEETS", ["google-workspace-ops"]),
    ("🔍 SEO", ["seo-ecommerce","seo-audit","seo-content","seo-schema","seo-images"]),
    ("📝 CONTENT", ["article-writing","content-engine","brand-voice","market-research"]),
    ("⚙️ CODE QUALITY", ["tdd-workflow","verification-loop","coding-standards","plankton-code-quality"]),
    ("📋 PLANNING", ["superpowers:write-plan","superpowers:execute-plan","superpowers:brainstorming","blueprint"]),
    ("⚡ PARALLEL AGENTS", ["superpowers:dispatching-parallel-agents","autonomous-loops","council"]),
]

SKILL_LOOKUP = {s[0]: s for s in SKILLS}
current_row = 2

ws5.cell(row=current_row, column=1, value="Scenario").fill = mkfill(BG_CARD)
ws5.cell(row=current_row, column=1).font = mkfont(ACCENT, bold=True)
ws5.cell(row=current_row, column=2, value="How to Invoke").fill = mkfill(BG_CARD)
ws5.cell(row=current_row, column=2).font = mkfont(ACCENT, bold=True)
ws5.cell(row=current_row, column=3, value="Skill").fill = mkfill(BG_CARD)
ws5.cell(row=current_row, column=3).font = mkfont(ACCENT, bold=True)
ws5.cell(row=current_row, column=4, value="Relevance").fill = mkfill(BG_CARD)
ws5.cell(row=current_row, column=4).font = mkfont(ACCENT, bold=True)
for ci in range(1,5):
    ws5.cell(row=current_row, column=ci).alignment = mkalign("center")
    ws5.cell(row=current_row, column=ci).border = thin_border()
ws5.row_dimensions[current_row].height = 26
current_row += 1

for section_name, skill_names in sections:
    ws5.merge_cells(f"A{current_row}:D{current_row}")
    cell = ws5.cell(row=current_row, column=1, value=section_name)
    cell.fill = mkfill(BG_HEADER)
    cell.font = mkfont(ACCENT, bold=True, size=11)
    cell.alignment = mkalign("left")
    ws5.row_dimensions[current_row].height = 24
    current_row += 1
    for sname in skill_names:
        sd = SKILL_LOOKUP.get(sname)
        rel = sd[4] if sd else "N/A"
        how = sd[8] if sd else f"/{sname}"
        desc = sd[6][:60]+"…" if sd and len(sd[6])>60 else (sd[6] if sd else "")
        rel_color = REL_FILL.get(rel, "30363D")
        rel_fcolor = REL_FONT.get(rel, WHITE)
        fill = BG_DARK
        row_vals = [sname, desc, how.split(" · ")[0].split(" or ")[0], rel]
        for ci, val in enumerate(row_vals, 1):
            cell = ws5.cell(row=current_row, column=ci, value=val)
            cell.fill = mkfill(rel_color if ci==4 else fill)
            cell.font = mkfont(rel_fcolor if ci==4 else WHITE, bold=(ci==4), size=10)
            cell.alignment = mkalign("left" if ci<4 else "center", wrap=(ci==2))
            cell.border = thin_border()
        ws5.row_dimensions[current_row].height = 30
        current_row += 1

ws5.freeze_panes = "A3"

# ── SHEET 6: Auto-Activation Guide ────────────────────────────────────────────
ws6 = wb.create_sheet("🔧 How It Works")
ws6.sheet_view.showGridLines = False
ws6.sheet_properties.tabColor = PURPLE
ws6.column_dimensions["A"].width = 28
ws6.column_dimensions["B"].width = 55
ws6.column_dimensions["C"].width = 40

ws6.merge_cells("A1:C1")
ws6["A1"] = "🔧  How Skills Are Activated — Both Modes Explained"
ws6["A1"].fill = mkfill(BG_HEADER)
ws6["A1"].font = mkfont(PURPLE, bold=True, size=14)
ws6["A1"].alignment = mkalign("center")
ws6.row_dimensions[1].height = 36

guide = [
    ("MODE 1: Auto (Hook-based)", "", ""),
    ("What happens", "On every message you type, a hook script fires and scans your message for keywords.", "No slash command needed"),
    ("Keyword → Skill", "design/ui/color → ui-ux-pro-max activated", "You type: 'make this button prettier'"),
    ("", "bug/fix/error → systematic-debugging activated", "You type: 'this upload is failing'"),
    ("", "shopify/product → shopify rules applied", "You type: 'add a new metafield'"),
    ("", "agent/parallel → dispatching-parallel-agents", "You type: 'run these 3 tasks at once'"),
    ("", "plan/task/todo → writing-plans activated", "You type: 'plan the refactor'"),
    ("Hook script location", "C:/Users/saadaa/.claude/hooks/skill-activator.sh", "Registered in ~/.claude/settings.json"),
    ("", "", ""),
    ("MODE 2: Slash Commands (Manual)", "", ""),
    ("How to use", "Type /skill-name in Claude Code — forces immediate activation", "Example: /python-patterns"),
    ("When to use", "When you want a specific skill, not the auto-detected one", "Or when hook doesn't detect correctly"),
    ("Examples", "/superpowers:systematic-debugging [describe the bug]", "Forces debugging mode"),
    ("", "/ui-ux-pro-max [describe your UI]", "Forces design system mode"),
    ("", "/seo-ecommerce [your shopify URL]", "Forces e-commerce SEO mode"),
    ("", "/superpowers:write-plan [feature description]", "Forces planning mode"),
    ("", "", ""),
    ("MODE 3: Inline (Natural Language)", "", ""),
    ("How to use", "Just mention the skill by name in your message", "Example: 'using python-patterns, refactor this'"),
    ("", "", ""),
    ("SKILL SOURCES INSTALLED", "", ""),
    ("ECC", "affaan-m/everything-claude-code — 158,000 ★", "183 skills, 50 agents, rules"),
    ("Superpowers", "obra/superpowers — 156,000 ★", "15 dev workflow skills"),
    ("claude-seo", "AgriciDaniel/claude-seo", "24 SEO skills"),
    ("ui-ux-pro-max", "nextlevelbuilder/ui-ux-pro-max-skill", "Design intelligence system"),
    ("graphify", "safishamsi/graphify (pip)", "Knowledge graph builder"),
    ("Vercel Plugin", "Official Vercel Claude Code plugin", "30+ Vercel-specific skills"),
]

GUIDE_HEADERS = {"MODE 1: Auto (Hook-based)", "MODE 2: Slash Commands (Manual)", "MODE 3: Inline (Natural Language)", "SKILL SOURCES INSTALLED"}

for ri, (col_a, col_b, col_c) in enumerate(guide, 2):
    is_header = col_a in GUIDE_HEADERS
    is_separator = col_a == "" and col_b == ""
    fill = BG_CARD if is_header else BG_DARK
    fcolor = ACCENT if is_header else WHITE
    for ci, val in enumerate([col_a, col_b, col_c], 1):
        cell = ws6.cell(row=ri, column=ci, value=val)
        cell.fill = mkfill(fill)
        cell.font = mkfont(fcolor, bold=is_header)
        cell.alignment = mkalign("left", wrap=True)
        cell.border = thin_border()
    ws6.row_dimensions[ri].height = 28 if not is_separator else 8

# ── Save ──────────────────────────────────────────────────────────────────────
out = "D:/Claude Code/shopify-product-lister/tasks/Claude_Skills_KnowledgeBase.xlsx"
wb.save(out)
print(f"OK Excel saved: {out}")
print(f"   Sheets: All Skills ({len(SKILLS)}) | Critical | By Category | MCP Servers ({len(MCP_DATA)}) | Quick Reference | How It Works")
