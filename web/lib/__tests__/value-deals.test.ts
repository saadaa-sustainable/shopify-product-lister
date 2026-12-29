import { canPair, cutFor, dealsFor, genderOf, isSingle, kindOf, pairProblem, pairState, type VdProduct } from '../value-deals'

const make = (id: string, over: Partial<VdProduct> = {}): VdProduct => ({
  id, handle: id, title: `Women ${id}`, type: 'Women Shirt', gender: 'Women', kind: 'top', family: id, colour: '', image: 'x', price: 999, mrp: 1998, stock: 50, sizes: { S: 5, M: 0 }, goodbye: false, pairs: [], ...over,
})
const shirt = make('shirt', { price: 1199, pairs: ['pant', 'trouser', 'coat'], type: 'Women Airy Linen Shirt', family: 'shirts' })
const pant = make('pant', { kind: 'bottom', price: 999 })
const trouser = make('trouser', { kind: 'bottom', price: 1699 })
const coat = make('coat', { price: 999 })
const palazzo = make('palazzo', { kind: 'bottom', price: 899, goodbye: true })
const ecru = make('ecru', { family: 'shirts', colour: 'Ecru', price: 1199 })
const all = [shirt, pant, trouser, coat, palazzo, ecru, make('man', { gender: 'Men', kind: 'bottom', goodbye: true })]
const byId = new Map(all.map(p => [p.id, p]))

describe('green price', () => {
  it('counts only what the code adds', () => {
    expect(cutFor(999, { pieces: 1, amount: 1199 })).toEqual({ cut: 300, code: 'RAHOSAADAA' })
    expect(cutFor(1699, { pieces: 1, amount: 1199 })).toEqual({ cut: 500, code: '500OFF' })
    expect(cutFor(899, { pieces: 2, amount: 2198 })).toEqual({ cut: 500, code: '500OFF' }) // from ₹300 to ₹500: the whole code, never ₹200
    expect(cutFor(799, { pieces: 2, amount: 1698 })).toEqual({ cut: 0, code: '' })         // still under ₹2,499: RAHOSAADAA was usable already
    expect(cutFor(1199, { pieces: 2, amount: 2898 })).toEqual({ cut: 0, code: '' })         // ₹500 is given once
    expect(cutFor(250, { pieces: 1, amount: 500 })).toEqual({ cut: 0, code: '' })           // never below zero
  })
})

describe('the six cards', () => {
  it('pairs first, then Goodbye, then other colours; one gender', () => {
    const { deals, code } = dealsFor(shirt, all, 'S', { pieces: 1, amount: 1199 })
    expect(deals.map(d => [d.product.id, d.why])).toEqual([['pant', 'Pairs well'], ['trouser', 'Pairs well'], ['palazzo', 'Goodbye Edition'], ['ecru', 'Your shirt in Ecru']])
    expect(code).toBe('RAHOSAADAA')
  })
  it('skips a size that is sold out and lets the next pair step in', () => {
    const noS = { ...pant, sizes: { S: 0, M: 9 } }
    expect(dealsFor(shirt, all.map(p => (p.id === 'pant' ? noS : p)), 'S', { pieces: 1, amount: 1199 }).deals.slice(0, 2).map(d => d.product.id)).toEqual(['trouser', 'coat'])
  })
  it('keeps showing the code the bag can already use', () => {
    expect(dealsFor(shirt, all, 'S', { pieces: 2, amount: 2898 }).code).toBe('500OFF')
  })
})

describe('checks', () => {
  it('state of a pair', () => {
    expect(pairState(shirt, byId)).toBe('ok')
    expect(pairState({ ...shirt, pairs: ['pant'] }, byId)).toBe('low')
    expect(pairState({ ...shirt, pairs: [] }, byId)).toBe('none')
  })
  it('refuses a bad save with a reason', () => {
    expect(pairProblem(shirt, ['pant', 'trouser'], byId)).toBeNull()
    expect(pairProblem(shirt, [], byId)).toBeNull()
    expect(pairProblem(shirt, ['man'], byId)).toMatch(/for Men/)
    expect(pairProblem(shirt, ['ecru'], byId)).toMatch(/same style/)
    expect(pairProblem(shirt, ['shirt'], byId)).toMatch(/itself/)
    expect(pairProblem(shirt, ['pant', 'pant'], byId)).toMatch(/twice/)
    expect(pairProblem(shirt, ['gone'], byId)).toMatch(/not on the site/)
    expect(pairProblem(undefined, [], byId)).toMatch(/not on the site/)
  })
  it('reads gender, kind and singles', () => {
    expect([genderOf('Women Cotton Pant', ''), genderOf('Men Polo', ''), genderOf('Unisex Hoodie', ''), genderOf('Gift', '')]).toEqual(['Women', 'Men', 'Unisex', null])
    expect([kindOf('Women Wide Leg Trouser'), kindOf('Men Short Kurta'), kindOf('Women Tier Dress')]).toEqual(['bottom', 'top', 'other'])
    expect([isSingle('Women Shirt', 'x', []), isSingle('Parent Pick any 2 Combo', 'x', []), isSingle('Women Shirt', 'x', ['AB-hide'])]).toEqual([true, false, false])
    expect(canPair({ id: 'a', gender: 'Unisex' }, { id: 'b', gender: 'Men' })).toBe(true)
  })
})
