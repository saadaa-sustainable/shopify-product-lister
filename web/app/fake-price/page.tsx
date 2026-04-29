import FakePriceBuilder from '@/components/FakePriceBuilder'

export default function FakePricePage() {
  return (
    <main className="min-h-screen" style={{ background: 'var(--bg)' }}>
        <div className="max-w-5xl mx-auto px-4 py-10">
          {/* Header */}
          <div className="mb-8">
            <div className="flex items-center gap-3 mb-1">
              <a
                href="/dashboard"
                className="text-xs hover:opacity-70 transition-opacity"
                style={{ color: 'var(--text3)' }}
              >
                ← Back to uploader
              </a>
            </div>
            <h1 className="text-2xl font-bold mb-2" style={{ color: 'var(--text)' }}>
              Fake Price Builder
            </h1>
            <p className="text-sm max-w-2xl" style={{ color: 'var(--text2)' }}>
              Generate display-only pre-launch prices for your Shopify theme. Enter products here,
              copy the snippets into the Shopify theme editor. <strong>Nothing writes to Shopify.</strong>
            </p>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { mode: 'Title Match', when: 'Product name is stable, selling price matches Shopify exactly', color: 'var(--accent-soft)', text: 'var(--accent)' },
                { mode: 'Tag Override', when: 'New products with unknown price, or when title alone isn\'t specific enough', color: 'rgba(234,179,8,0.12)', text: '#b45309' },
              ].map(({ mode, when, color, text }) => (
                <div
                  key={mode}
                  className="rounded-lg p-3 text-xs"
                  style={{ background: color, color: text }}
                >
                  <span className="font-semibold">{mode}: </span>
                  <span style={{ opacity: 0.85 }}>{when}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Builder */}
          <div
            className="rounded-2xl p-6 shadow-sm"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
          >
            <FakePriceBuilder />
          </div>

          {/* Placement guide */}
          <div
            className="mt-8 rounded-xl p-5 text-xs space-y-3"
            style={{ background: 'var(--surface2)', border: '1px solid var(--border)', color: 'var(--text2)' }}
          >
            <p className="font-semibold text-sm" style={{ color: 'var(--text)' }}>Where to paste each snippet</p>
            <table className="w-full border-collapse">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  <th className="text-left py-1.5 pr-4 font-medium">Snippet</th>
                  <th className="text-left py-1.5 font-medium">Paste location in Shopify theme editor</th>
                </tr>
              </thead>
              <tbody className="leading-6">
                {[
                  ['product_mappings (Title)', 'snippets/price-list.liquid + snippets/product-card.liquid — inside the {%- assign product_mappings = ... -%} block'],
                  ['Tag override block', 'snippets/price-list.liquid — inside the {%- if matched_selling_price == 0 -%} section'],
                  ['discountedProductData', 'sections/custom-sidecart.liquid (or equivalent) — replace the JS array'],
                  ['winterWearConfig', 'sections/fittora-homepage.liquid — replace the JS array'],
                ].map(([snippet, location]) => (
                  <tr key={snippet} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td className="py-1.5 pr-4 font-mono font-semibold" style={{ color: 'var(--accent)' }}>{snippet}</td>
                    <td className="py-1.5">{location}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </main>
  )
}
