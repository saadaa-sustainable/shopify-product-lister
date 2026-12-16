import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  ACTION_FEEDBACK,
  LIFESTYLE_QUICK_NOTES,
  QUICK_NOTES,
  noteRequiredMessage,
  quickNotesForChannel,
  type SlotReview,
} from '../status'
import { sampleLifestyleSubmission, sampleSubmission, sampleSubmissions } from '../sample'
import { VaultReviewBox, type QueueSlot } from '../VaultSlotReview'
import { VaultApprovalLightbox } from '../VaultApprovalLightbox'

// CSS imports in jest node environment are ignored by mocking or skipped when needed — check if jest needs stub.
jest.mock('../vault-approvals.css', () => ({}))

const SLOTS: QueueSlot[] = [
  { position: 1, slotCode: 'E01_HeroFront', src: '/content-vault-sample/01.webp', version: 1, deltaE00: 0.72 },
  { position: 3, slotCode: 'E02_FullBodyFront', src: '/content-vault-sample/03.webp', version: 1, deltaE00: 1.85 },
]

describe('UI Canvas universal approvals (E-Com + Lifestyle)', () => {
  it('provides both E-Com and Lifestyle SUOST oversized t-shirt practice listings with local WebP assets', () => {
    const all = sampleSubmissions()
    expect(all).toHaveLength(2)
    expect(sampleSubmission().payload.channel).toBe('ecom')
    expect(sampleSubmission().payload.product.sku).toBe('SUOST')
    expect(sampleLifestyleSubmission().payload.channel).toBe('lifestyle')
    expect(sampleLifestyleSubmission().payload.product.sku).toBe('SUOST')
    expect(sampleLifestyleSubmission().payload.media).toHaveLength(4)
    for (const m of sampleLifestyleSubmission().payload.media) {
      expect(m.previewUrl).toMatch(/^\/content-vault-sample\/lifestyle\/.+\.webp$/)
    }
  })

  it('returns channel-appropriate quick notes and enforces note rules for rework/reject', () => {
    expect(quickNotesForChannel('ecom')).toEqual(QUICK_NOTES)
    expect(quickNotesForChannel('lifestyle')).toEqual(LIFESTYLE_QUICK_NOTES)
    expect(quickNotesForChannel('lifestyle').some(q => q.label === 'Lighting / mood')).toBe(true)

    expect(noteRequiredMessage('approved')).toBeNull()
    expect(noteRequiredMessage('rework')).toMatch(/rework note/i)
    expect(noteRequiredMessage('rejected')).toMatch(/rejection reason/i)
    expect(ACTION_FEEDBACK.approved.label).toBe('Approved')
    expect(ACTION_FEEDBACK.rework.label).toBe('Rework Requested')
    expect(ACTION_FEEDBACK.rejected.label).toBe('Rejected')
  })

  it('renders the full-screen trigger button in VaultReviewBox alongside slot navigation', () => {
    const html = renderToStaticMarkup(
      h(VaultReviewBox, {
        slot: SLOTS[0],
        review: { status: 'in_review', history: [] },
        sku: 'SDJRT',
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
          sku: 'SDJRT',
          productTitle: "Women's Relaxed Round Neck T-Shirt - Beige",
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
