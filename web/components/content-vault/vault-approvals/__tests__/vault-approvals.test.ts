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

  it('derives and counts multi-listing slot reviews consistently', () => {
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
      }),
    )

    expect(html).toContain('data-testid="cva-landing-grid"')
    expect(html).toContain('data-testid="cva-grid-cards"')
    expect(html).toContain('data-testid="cva-grid-select-mode"')
    expect(html).toContain('data-testid="cva-grid-select-all"')
    expect(html).toContain('data-testid="cva-grid-fullscreen-toggle"')
    expect(html).toContain('data-testid="cva-grid-check-sample-SUOST-beige-1"')
    expect(html).toContain('E01_HeroFront')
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
})
