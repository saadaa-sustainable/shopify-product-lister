import { rotate } from '../rotate'

describe('rotate', () => {
  it('starts at the offset and wraps round', () => {
    expect(rotate([1, 2, 3, 4], 2)).toEqual([3, 4, 1, 2])
    expect(rotate([1, 2, 3], 5)).toEqual([3, 1, 2])
    expect(rotate([1, 2, 3], 0)).toEqual([1, 2, 3])
    expect(rotate([], 3)).toEqual([])
  })
})
