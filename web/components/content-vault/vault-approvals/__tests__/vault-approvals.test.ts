import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  ACTION_FEEDBACK,
  LIFESTYLE_QUICK_NOTES,
  QUICK_NOTES,
  countListingReviews,
  deriveListingReviews,
  noteRequiredMessage,
  quickNotesForChannel,
  type SlotReview,
} from '../status'
import { sampleLifestyleSubmission, sampleSubmission, sampleSubmissions } from '../sample'
import { VaultReviewBox, type QueueSlot } from '../VaultSlotReview'
import { VaultApprovalLightbox } from '../VaultApprovalLightbox'
import { VaultApprovalGrid, type GridApprovalItem } from '../VaultApprovalGrid'
import { WebsitePreviewPanel, type WebsitePreviewListing } from '../WebsitePreviewPanel'
import {
  SHOPIFY_PDP_SLOTS,
  buildWebsitePreviewSlots,
  getShopifySlotMeta,
  groupItemsBySku,
  summarizeStatuses,
} from '../pdp-index'

jest.mock('../vault-approvals.css', () => ({}))

const SLOTS: QueueSlot[] = [
  { position: 1, slotCode: 'E01_HeroFront', src: '/content-vault-sample/01.webp', version: 1, deltaE00: 0.72 },
  { position: 3, slotCode: 'E02_FullBodyFront', src: '/content-vault-sample/03.webp', version: 1, deltaE00: 1.85 },
]

describe('UI Canvas universal approvals (E-Com active)', () => {
  it('provides E-Com SUOST oversized t-shirt practice listing by default (and keeps lifestyle helper available)', () => {
    const active = sampleSubmissions()
    expect(active).toHaveLength(1)
    expect(active[0].payload.channel).toBe('ecom')
    expect(sampleSubmission().payload.channel).toBe('ecom')
    expect(sampleSubmission().payload.product.sku).toBe('SUOST')
    expect(sampleSubmission().payload.media.filter(m => !m.preserveExisting)).toHaveLength(13)
    expect(sampleLifestyleSubmission().payload.channel).toBe('lifestyle')
    expect(sampleLifestyleSubmission().payload.product.sku).toBe('SUOST')
    expect(sampleLifestyleSubmission().payload.media).toHaveLength(4)
  })

  it('returns channel-appropriate quick notes and enforces note rules for rework/reject', () => {
    expect(quickNotesForChannel('ecom')).toEqual(QUICK_NOTES)
    expect(quickNotesForChannel('lifestyle')).toEqual(LIFESTYLE_QUICK_NOTES)
    expect(quickNotesForChannel('lifestyle').some(q => q.label === 'Lighting / mood')).toBe(true)
    expect(quickNotesForChannel('all').some(q => q.label === 'Lighting / mood')).toBe(true)

    expect(noteRequiredMessage('approved')).toBeNull()
    expect(noteRequiredMessage('rework')).toMatch(/rework note/i)
    expect(noteRequiredMessage('rejected')).toMatch(/rejection reason/i)
    expect(ACTION_FEEDBACK.approved.label).toBe('Approved')
    expect(ACTION_FEEDBACK.rework.label).toBe('Rework Requested')
    expect(ACTION_FEEDBACK.rejected.label).toBe('Rejected')
  })

  it('derives and counts multi-listing slot reviews consistently (including server-side rejected slots)', () => {
    const reviews = deriveListingReviews(
      {
        idempotencyKey: 'sample:SUOST:beige:practice',
        serverStatus: 'pending_review',
        incoming: [{ position: 1, version: 1 }, { position: 3, version: 1 }],
        flaggedPositions: [],
      },
      { 1: { status: 'approved', history: [] } },
    )
    expect(reviews.get(1)?.status).toBe('approved')
    expect(reviews.get(3)?.status).toBe('in_review')
    expect(countListingReviews(reviews)).toEqual({
      in_review: 1,
      approved: 1,
      rework: 0,
      rejected: 0,
      all: 2,
    })

    const serverRejected = deriveListingReviews(
      {
        idempotencyKey: 'scv-test',
        serverStatus: 'rejected',
        incoming: [{ position: 1 }, { position: 3 }, { position: 4 }],
        flaggedPositions: [3, 4],
        rejectedPositions: [4],
      },
      {},
    )
    expect(countListingReviews(serverRejected)).toEqual({
      in_review: 0,
      approved: 1,
      rework: 1,
      rejected: 1,
      all: 3,
    })
  })

  it('defines canonical 1..15 Shopify website PDP slots, groups by SKU in strict position order, and maintains exact count invariants', () => {
    expect(SHOPIFY_PDP_SLOTS).toHaveLength(15)
    expect(getShopifySlotMeta(1).slotCode).toBe('E01_HeroFront')
    expect(getShopifySlotMeta(2).pinned).toBe(true)
    expect(getShopifySlotMeta(15).pinned).toBe(true)

    const unsorted: GridApprovalItem[] = [
      {
        key: 'sdjrt::5', idempotencyKey: 'k-sdjrt', itemId: 'SDJRT:beige', position: 5,
        slotCode: 'E04_StudioBack', src: '/content-vault-sample/05.webp', channel: 'ecom',
        sku: 'SDJRT', productTitle: 'Women Tee', colourName: 'Beige', colourHex: '#D6C8B4',
        review: { status: 'rework', history: [] }, editable: true,
      },
      {
        key: 'suost::4', idempotencyKey: 'k-suost', itemId: 'SUOST:beige', position: 4,
        slotCode: 'E03_SideProfile', src: '/content-vault-sample/04.webp', channel: 'ecom',
        sku: 'SUOST', productTitle: 'Oversized Tee', colourName: 'Beige', colourHex: '#D6C8B4',
        review: { status: 'rejected', history: [] }, editable: true,
      },
      {
        key: 'sdjrt::1', idempotencyKey: 'k-sdjrt', itemId: 'SDJRT:beige', position: 1,
        slotCode: 'E01_HeroFront', src: '/content-vault-sample/01.webp', channel: 'ecom',
        sku: 'SDJRT', productTitle: 'Women Tee', colourName: 'Beige', colourHex: '#D6C8B4',
        review: { status: 'approved', history: [] }, editable: true,
      },
      {
        key: 'suost::1', idempotencyKey: 'k-suost', itemId: 'SUOST:beige', position: 1,
        slotCode: 'E01_HeroFront', src: '/content-vault-sample/01.webp', channel: 'ecom',
        sku: 'SUOST', productTitle: 'Oversized Tee', colourName: 'Beige', colourHex: '#D6C8B4',
        review: { status: 'in_review', history: [] }, editable: true,
      },
    ]

    const sections = groupItemsBySku(unsorted)
    expect(sections.map(s => s.sku)).toEqual(['SDJRT', 'SUOST'])
    // Strict ascending Shopify website upload position order (#01 → #15) inside every SKU
    expect(sections[0].items.map(i => i.position)).toEqual([1, 5])
    expect(sections[1].items.map(i => i.position)).toEqual([1, 4])

    const totals = summarizeStatuses(unsorted)
    expect(totals).toEqual({ in_review: 1, approved: 1, rework: 1, rejected: 1, all: 4 })
    expect(totals.in_review + totals.approved + totals.rework + totals.rejected).toBe(totals.all)
    const skuSum = sections.reduce((acc, s) => acc + s.counts.all, 0)
    expect(skuSum).toBe(totals.all)
  })

  it('renders the full-screen trigger button in VaultReviewBox alongside slot navigation', () => {
    const html = renderToStaticMarkup(
      h(VaultReviewBox, {
        slot: SLOTS[0],
        review: { status: 'in_review', history: [] },
        sku: 'SUOST',
        colourName: 'Beige',
        colourHex: '#D6C8B4',
        channel: 'lifestyle',
        index: 0,
        total: 2,
        onPrev: () => {},
        onNext: () => {},
        onOpenFullscreen: () => {},
        onDecide: () => null,
        onReset: () => {},
        autoAdvance: true,
        onAutoAdvance: () => {},
        editable: true,
        itemId: 'test-item',
      }),
    )
    expect(html).toContain('data-testid="cva-open-fs-test-item"')
    expect(html).toContain('Lighting / mood')
    expect(html).toContain('Approve')
    expect(html).toContain('Rework')
    expect(html).toContain('Reject')
  })

  it('renders VaultApprovalGrid with all pending images, multi-select checkboxes, and full-screen grid toggle', () => {
    const gridItems: GridApprovalItem[] = [
      {
        key: 'ecom::1',
        idempotencyKey: 'sample:SUOST:beige:practice',
        itemId: 'sample-SUOST-beige',
        position: 1,
        slotCode: 'E01_HeroFront',
        src: '/content-vault-sample/01.webp',
        version: 1,
        deltaE00: 0.72,
        channel: 'ecom',
        sku: 'SUOST',
        productTitle: 'Unisex Oversized Round Neck T-Shirt (210 GSM) - Beige',
        colourName: 'Beige',
        colourHex: '#D6C8B4',
        review: { status: 'in_review', history: [] },
        editable: true,
      },
      {
        key: 'life::1',
        idempotencyKey: 'sample:SUOST:beige:lifestyle:practice',
        itemId: 'sample-SUOST-beige-lifestyle',
        position: 1,
        slotCode: 'L01_DaylightHero',
        src: '/content-vault-sample/lifestyle/01-editorial.webp',
        version: 1,
        deltaE00: 0.89,
        channel: 'lifestyle',
        sku: 'SUOST',
        productTitle: 'Unisex Oversized Round Neck T-Shirt (210 GSM) - Beige (Lifestyle)',
        colourName: 'Beige',
        colourHex: '#D6C8B4',
        review: { status: 'in_review', history: [] },
        editable: true,
      },
    ]

    const html = renderToStaticMarkup(
      h(VaultApprovalGrid, {
        items: gridItems,
        statusFilter: 'in_review',
        onStatusFilter: () => {},
        channelFilter: 'ecom',
        showChannelFilter: false,
        fullScreenGrid: false,
        onToggleFullScreenGrid: () => {},
        onOpenImage: () => {},
        onDecideItems: () => null,
        onResetItems: () => {},
        listingGates: [],
        targetKind: 'shopify-live',
      }),
    )

    expect(html).toContain('data-testid="cva-landing-grid"')
    expect(html).toContain('data-testid="cva-sku-section-SUOST"')
    expect(html).toContain('data-testid="cva-sku-tab-SUOST"')
    expect(html).toContain('data-testid="cva-exact-totals"')
    expect(html).toContain('data-testid="cva-grid-cards"')
    expect(html).toContain('data-testid="cva-grid-select-mode"')
    expect(html).toContain('data-testid="cva-grid-select-all"')
    expect(html).toContain('data-testid="cva-grid-fullscreen-toggle"')
    expect(html).toContain('data-testid="cva-grid-check-sample-SUOST-beige-1"')
    expect(html).toContain('#01 · Full Body')
    expect(html).toContain('E01_HeroFront')
    // Pinned Shopify website slots #02 & #15 appear in exact website upload pattern
    expect(html).toContain('Shopify #02')
    expect(html).toContain('Shopify #15')
    // Lifestyle image & channel switcher are excluded while E-Com-only mode is active
    expect(html).not.toContain('L01_DaylightHero')
    expect(html).not.toContain('cva-grid-channel-lifestyle')
  })

  it('renders VaultApprovalLightbox with lower-side controls and action-colored border tones', () => {
    const tones: Array<SlotReview['status']> = ['in_review', 'approved', 'rework', 'rejected']
    for (const status of tones) {
      const reviews = new Map<number, SlotReview>([
        [1, { status, note: status === 'rework' ? 'Check lighting' : undefined, history: [] }],
        [3, { status: 'in_review', history: [] }],
      ])
      const html = renderToStaticMarkup(
        h(VaultApprovalLightbox, {
          open: true,
          onClose: () => {},
          slots: SLOTS,
          selectedPosition: 1,
          onSelectPosition: () => {},
          reviews,
          counts: {
            in_review: status === 'in_review' ? 2 : 1,
            approved: status === 'approved' ? 1 : 0,
            rework: status === 'rework' ? 1 : 0,
            rejected: status === 'rejected' ? 1 : 0,
            all: 2,
          },
          channel: 'ecom',
          sku: 'SUOST',
          productTitle: 'Unisex Oversized Round Neck T-Shirt (210 GSM) - Beige',
          colourName: 'Beige',
          colourHex: '#D6C8B4',
          editable: true,
          autoAdvance: true,
          onAutoAdvance: () => {},
          onDecide: () => null,
          onReset: () => {},
          canFinalApprove: status === 'approved',
          finalReworkCount: status === 'rework' || status === 'rejected' ? 1 : 0,
          busy: false,
          onFinalApprove: () => {},
          onFinalRework: () => {},
          itemId: 'fs-item',
        }),
      )
      expect(html).toContain(`data-action-border="${status}"`)
      expect(html).toContain(`data-tone="${status}"`)
      expect(html).toContain('data-testid="cva-fs-dock-fs-item"')
      expect(html).toContain('data-testid="cva-fs-approve-fs-item"')
      expect(html).toContain('data-testid="cva-fs-rework-fs-item"')
      expect(html).toContain('data-testid="cva-fs-reject-fs-item"')
      expect(html).toContain('data-testid="cva-fs-prev-fs-item"')
      expect(html).toContain('data-testid="cva-fs-next-fs-item"')
      if (status !== 'in_review') {
        expect(html).toContain('data-testid="cva-fs-undo-fs-item"')
      }
    }
  })

  it('builds exact #01-#15 website preview slots containing only approved images plus pinned Shopify cards', () => {
    const slots = [
      { position: 5, slotCode: 'E04_StudioBack', src: '/content-vault-sample/05.webp', status: 'approved' as const },
      { position: 1, slotCode: 'E01_HeroFront', src: '/content-vault-sample/01.webp', status: 'approved' as const },
      { position: 3, slotCode: 'E02_FullBodyFront', src: '/content-vault-sample/03.webp', status: 'in_review' as const },
      { position: 4, slotCode: 'E03_SideProfile', src: '/content-vault-sample/04.webp', status: 'rework' as const },
    ]
    const approvedOnly = buildWebsitePreviewSlots({ slots, includePinned: true, includeUnapprovedGaps: false })
    expect(approvedOnly.map(c => `${c.position}:${c.kind}`)).toEqual([
      '1:approved',
      '2:pinned',
      '5:approved',
      '15:pinned',
    ])

    const withGaps = buildWebsitePreviewSlots({ slots, includePinned: true, includeUnapprovedGaps: true })
    expect(withGaps.map(c => `${c.position}:${c.kind}`)).toEqual([
      '1:approved',
      '2:pinned',
      '3:pending',
      '4:pending',
      '5:approved',
      '15:pinned',
    ])
  })

  it('renders WebsitePreviewPanel with SKU segmentation, saadaa.in 2-col desktop grid, and direct Shopify upload CTA', () => {
    const listings: WebsitePreviewListing[] = [
      {
        idempotencyKey: 'sample:SUOST:beige:practice',
        itemId: 'sample-SUOST-beige',
        sku: 'SUOST',
        vaultSku: 'SUOST',
        productTitle: 'Unisex Oversized Round Neck T-Shirt (210 GSM) - Beige',
        handle: 'unisex-oversized-t-shirts',
        collection: 'UNISEX',
        fabric: '100% Organic Cotton Jersey',
        gsm: '210 GSM',
        colourName: 'Beige',
        colourHex: '#D6C8B4',
        serverStatus: 'pending_review',
        slots: [
          { position: 1, slotCode: 'E01_HeroFront', src: '/content-vault-sample/01.webp', status: 'approved' },
          { position: 3, slotCode: 'E02_FullBodyFront', src: '/content-vault-sample/03.webp', status: 'approved' },
          { position: 4, slotCode: 'E03_SideProfile', src: '/content-vault-sample/04.webp', status: 'approved' },
        ],
        pinnedSlots: [
          { position: 2, label: 'Model Specs Card' },
          { position: 15, label: 'GSM & Care Infographic' },
        ],
        counts: { in_review: 0, approved: 3, rework: 0, rejected: 0, all: 3 },
        editable: true,
        busy: false,
        onFinalApprove: () => {},
      },
      {
        idempotencyKey: 'scv-sdjrt-live',
        itemId: 'SDJRT:beige',
        sku: 'SDJRT',
        vaultSku: 'SDJRT',
        productTitle: 'Women Daily Jersey Tee - Beige',
        colourName: 'Beige',
        colourHex: '#D6C8B4',
        serverStatus: 'approved',
        slots: [{ position: 1, slotCode: 'E01_HeroFront', src: '/content-vault-sample/01.webp', status: 'approved' }],
        pinnedSlots: [],
        counts: { in_review: 0, approved: 1, rework: 0, rejected: 0, all: 1 },
        editable: false,
        busy: false,
      },
    ]

    const html = renderToStaticMarkup(
      h(WebsitePreviewPanel, {
        listings,
        focusedKey: 'sample:SUOST:beige:practice',
        targetKind: 'shopify-live',
      }),
    )

    expect(html).toContain('data-testid="cva-website-preview-panel"')
    expect(html).toContain('data-testid="cva-web-sku-tab-SUOST"')
    expect(html).toContain('data-testid="cva-web-sku-tab-SDJRT"')
    expect(html).toContain('data-testid="cva-web-desktop-grid"')
    expect(html).toContain('data-testid="cva-web-product-info"')
    expect(html).toContain('data-testid="cva-web-layout-desktop"')
    expect(html).toContain('data-testid="cva-web-layout-mobile"')
    expect(html).toContain('data-testid="cva-web-layout-index_grid"')
    expect(html).toContain('data-testid="cva-web-slot-1"')
    expect(html).toContain('data-testid="cva-web-slot-2"')
    expect(html).toContain('data-testid="cva-web-slot-3"')
    expect(html).toContain('data-testid="cva-web-slot-4"')
    expect(html).toContain('data-testid="cva-web-slot-15"')
    expect(html).toContain('data-testid="cva-web-upload-shopify-sample-SUOST-beige"')
    expect(html).toContain('Final Approve &amp; Upload to Shopify')
  })
})
