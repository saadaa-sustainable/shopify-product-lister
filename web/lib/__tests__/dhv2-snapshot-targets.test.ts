import { targetThemeIds } from '../dhv2-targets'

describe('targetThemeIds', () => {
  it('published theme first, plus A/B themes while their test runs', () => {
    expect(targetThemeIds('161744879862', '', '2026-11-11')).toEqual(['161744879862', '168645460214', '168646377718'])
  })
  it('drops A/B themes after their end date', () => {
    expect(targetThemeIds('161744879862', '', '2026-11-25')).toEqual(['161744879862'])
  })
  it('env list overrides everything', () => {
    expect(targetThemeIds('161744879862', ' 1, 2 ', '2026-11-11')).toEqual(['1', '2'])
  })
})
