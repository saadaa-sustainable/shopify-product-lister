'use client'

import { useState, type ReactNode } from 'react'
import { Lightbulb } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'

const Section = ({ tag, children }: { tag: string; children: ReactNode }) => (
  <section className="mt-5 first:mt-0">
    <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">{tag}</p>
    <ul className="space-y-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">{children}</ul>
  </section>
)

const Code = ({ children }: { children: ReactNode }) => (
  <code className="rounded border border-[var(--border-primary)] bg-[var(--bg-white)] px-1 font-mono text-[0.85em] text-[var(--text-primary)]">{children}</code>
)

/** "Know More" — the same orientation the DAM shows on its Master Hub. */
export function KnowMoreButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] border border-[var(--border-primary)] bg-[var(--bg-surface)] px-[0.7rem] py-[0.45rem] text-[12px] font-semibold leading-none text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        <Lightbulb size={13} aria-hidden /> Know More
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title="Master Hub" width={760}>
        <p className="-mt-2 mb-5 text-[13px] leading-relaxed text-[var(--text-tertiary)]">
          The nomenclature masters — the Shopify-synced product warehouse plus the product taxonomy
          (master category, sub category, fabric, fit) with its codes. The same table the DAM reads, live:
          a value added or retired here is in both apps at once. The DAM&apos;s video-workflow vocabularies
          (Core Theme, Visual Format) live in the DAM&apos;s Master Hub only.
        </p>

        <Section tag="Where the data comes from">
          <li><strong>Shopify sync</strong> · the DAM pulls every product/variant twice daily (08:00 / 20:00 IST) with title, type, SKUs, price, colour and the product&apos;s full tag list.</li>
          <li><strong>Taxonomy derivation</strong> · a database rule matches those tags against the taxonomy: <Code>Fabric - Airy Linen</Code> or the bare code <Code>ALI</Code> → Fabric; <Code>Fit - Regular Fit</Code> / <Code>RGL</Code> → Fit; <Code>Kurtas</Code>, <Code>Pants</Code>, <Code>T-shirts</Code> → Sub category. Master category comes from the product type.</li>
          <li><strong>Codes per the Nomenclature &amp; Definitions sheet</strong> · e.g. WTW / WBW / MTW / MBW (master), KUR / TOP / SHI / PAN (sub), COT / ALI / VIS / PLI (fabric), RGL / RLX / OVS (fit). The Upload step tags new products from this list.</li>
        </Section>

        <Section tag="Reading the page">
          <li><strong>Product-code level</strong> · both views show one row/card per <strong>product code</strong> (base SKU, e.g. <Code>SDCP</Code>) with its colour/SKU counts and price range — not individual size variants. Search still matches any variant SKU inside a family.</li>
          <li><strong>List / Kanban toggle</strong> · Kanban columns follow the chosen dimension — master category, sub category, fabric or fit (the <Code>Group:</Code> selector) — with an <strong>Unmapped</strong> column collecting product codes the tags couldn&apos;t place. Your last choice is remembered on this device.</li>
          <li><strong>Status = Shopify status</strong> · Active / Draft / Archived straight from Shopify. <strong>Archived products are hidden by default</strong>; tick <Code>Show archived / inactive</Code> to reveal them. Coverage counts only Active + Draft.</li>
          <li><strong>Coverage chips</strong> · how many active variants have a mapped sub category / fabric / fit. The goal is 100% — an <strong>unmapped</strong> chip means the product isn&apos;t tagged (or is tagged with an unknown value) in Shopify. Click a chip for the rows behind it.</li>
          <li><strong>Overview</strong> · on a product card/row it opens every product in that code — featured image, title, price and the <strong>per-size stock</strong> (fetched live from Shopify when the overlay opens; the synced copy shows until it arrives, red chip = out of stock). On a <strong>taxonomy value</strong> it&apos;s tag-wise: every product <em>code</em> carrying that tag.</li>
        </Section>

        <Section tag="Discontinue">
          <li><strong>What it does</strong> · adds the Shopify tag <Code>discontinued</Code> to the product. The tag only marks it: nothing is hidden, unpublished or repriced. <strong>Revert</strong> removes the tag again.</li>
          <li><strong>Two levels</strong> · the button on a product-code card or row takes <strong>every colour</strong> of that code (archived ones too). The button on a colour inside Overview takes <strong>that colour only</strong>.</li>
          <li><strong>Always confirmed</strong> · every button first shows the exact products it will change; only the button in that popup writes to Shopify. For now only Sohan, Devesh and the founders see the buttons; everyone else sees the badges.</li>
          <li><strong>Discontinue list</strong> · the <Code>DISCONTINUE</Code> tab of the FY26-27 Production Sheet checked against Shopify, line by line: to tag, tag comes off, already tagged, awaiting approval, not in Shopify. Only a line with Final Approval of AK / MT ticked is tagged. Every other product carrying the tag loses it: approval blank or unticked, or not on the sheet at all. Pick Any bundles and A/B copies are never written. The same check runs by itself every night.</li>
          <li><strong>Who and when</strong> · each run is in <strong>History</strong> (top of this page) and in the Master Change Log sheet.</li>
        </Section>

        <Section tag="Master tabs (the taxonomy hub)">
          <li><strong>One tab per dimension</strong> · Sub Category / Fabric / Size Focused / Master Category — each with <strong>Cards, Rows and Kanban</strong> views. Adding a value needs a name, a code and a <strong>reason</strong>; it appears immediately in both apps. The hub is visible to uploaders; <strong>adding and deactivating stays with admins</strong>.</li>
          <li><strong>Delete never deletes</strong> · removing a value deactivates it (with a mandatory reason, both stored with the actor). Dropdowns lose the option; tag generation stops using it; re-adding the same name reactivates it.</li>
          <li><strong>Shopify-linked dimensions</strong> (sub category / fabric / size-fit) · adding a value re-scans all product tags in the DAM — products already tagged with it map instantly; deactivating clears it from mapped products and re-scans. Master Category is derived from the product type — a reference list.</li>
          <li><strong>Error Portal</strong> (red tab) · both directions of a broken taxonomy link. <strong>Products missing taxonomy tags</strong>: per product code, which dimensions its Shopify tags don&apos;t carry yet. <strong>In Master but not in Shopify</strong>: values that map to <strong>zero products</strong>. Both fix the same way — tag in Shopify, the next sync resolves them.</li>
        </Section>

        <p className="mt-5 rounded-[10px] border border-[var(--info-mid)]/40 bg-[var(--info-bg)] px-3.5 py-3 text-[13px] leading-relaxed text-[var(--info-text)]">
          Fixing a product&apos;s mapping = fix the tag in Shopify; the DAM&apos;s next sync updates this view automatically.
          Product data is never edited here (the Discontinue tag is the one exception) — Shopify is the source of truth. The taxonomy (the code lists) IS edited here, by admins.
        </p>
      </Modal>
    </>
  )
}
