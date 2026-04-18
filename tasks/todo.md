# Shopify Product Lister — Todo

## 🔴 High priority
- [ ] Mobile QA on a real phone (upload, stepper, confirm dialog, results)

## 🟡 Medium priority
- [ ] Lighthouse audit on Vercel preview (target ≥ 90 Performance + Accessibility)

## ✅ Done
- [x] Next.js 16 scaffold + auth (proxy.ts, HttpOnly cookie)
- [x] Excel upload + parser (SheetJS)
- [x] Shopify validation (read-only pre-flight, module-level client cache)
- [x] 4-phase SSE upload (REST → metafields → category → channels)
- [x] Channel publishing: 13 sequential calls → 1 single GraphQL call
- [x] Module-level client singleton (metafield defs + publications cached across rows)
- [x] Progress bar driven by SSE phase events (real-time, hits 100% on outcome)
- [x] Confetti fires immediately on completion (Sheets log non-blocking)
- [x] AI enrichment (rule-based + Claude Haiku fallback)
- [x] Google Sheets logging (file path + base64 both supported)
- [x] Light/dark theme (default light, no FOUC, html.dark toggle)
- [x] Sticky header + stepper
- [x] Full-width layout
- [x] Status badges readable in light + dark mode
- [x] Rule #1 (Shopify writes need confirmation) in CLAUDE.md + memory
- [x] Rule #2 (plan + todo list every response) in CLAUDE.md
- [x] Deploy to Vercel (live at saadaa-product-lister.vercel.app)
- [x] Google Sheets logging working end-to-end
- [x] Direct Shopify admin links in results table
- [x] Retry failed rows
- [x] Excel download for results
- [x] Batch size control
