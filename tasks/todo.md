# Shopify Product Lister — Todo

## 🔴 High priority
- [ ] Rename Vercel project to `saadaa-product-lister` (Settings → General → Project Name)
- [ ] Mobile QA on a real phone (upload, stepper, confirm dialog, results)

## 🟡 Medium priority
- [ ] Lighthouse audit on Vercel preview (target ≥ 90 Performance + Accessibility)

## 🟢 Nice to have
- [ ] Download results as Excel (currently CSV only)
- [ ] Batch size control (how many rows to upload at once)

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
- [x] Deploy to Vercel (live at product-lister-saadaa.vercel.app)
- [x] Google Sheets JSON crash fixed (loadCredentials wrapped in try-catch)
- [x] Sheets URL now uses server-side SHOPIFY_STORE
- [x] Direct Shopify admin links in results table (desktop + mobile)
- [x] Sheets tab auto-detected (no GOOGLE_SHEET_WORKSHEET needed)
- [x] Google Sheets logging working end-to-end ("Logged 1 row(s)")
- [x] Retry failed rows (RETRY_FAILED action + merge with kept outcomes)
