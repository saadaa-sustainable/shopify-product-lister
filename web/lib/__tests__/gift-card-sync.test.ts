import { giftCardStatus, programForNote, toGiftCardInsert } from '../gift-card-sync'

jest.mock('../lister-db', () => ({}))

const TODAY = '2026-10-07'

describe('gift card status mapping', () => {
  it('disabled > used > expired (after the IST day) > active', () => {
    expect(giftCardStatus({ enabled: false, balance: 0, expiresOn: '2020-01-01' }, TODAY)).toBe('disabled')
    expect(giftCardStatus({ enabled: true, balance: 0, expiresOn: '2020-01-01' }, TODAY)).toBe('used')
    expect(giftCardStatus({ enabled: true, balance: 10, expiresOn: '2026-10-06' }, TODAY)).toBe('expired')
    expect(giftCardStatus({ enabled: true, balance: 10, expiresOn: TODAY }, TODAY)).toBe('active')
    expect(giftCardStatus({ enabled: true, balance: 10, expiresOn: null }, TODAY)).toBe('active')
  })

  it('maps a Shopify card: program by note prefix, last characters only', () => {
    const programs = [{ id: 'p1', note_prefix: 'Saadaa Sagun' }]
    expect(programForNote('Refund credit', programs)).toBeNull()
    const r = toGiftCardInsert({
      id: 'gid://shopify/GiftCard/1', lastCharacters: 'fh22', initialValue: { amount: '500.0' }, balance: { amount: '120.5' }, expiresOn: null,
      enabled: true, createdAt: '2026-10-07T10:00:00Z', customer: null, note: 'Saadaa Sagun ₹500 for order #1',
    }, programs, TODAY, new Date('2026-10-07T20:00:00Z'))
    expect(r).toMatchObject({ last_characters: 'fh22', program_id: 'p1', source: 'program', initial_value: 500, balance: 120.5, status: 'active' })
    expect(JSON.stringify(r)).not.toMatch(/code/i)
  })
})
