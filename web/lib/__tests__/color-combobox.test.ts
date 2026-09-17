import { rankColors } from '../../components/duplicate/ColorCombobox'

const LIB = [
  { name: 'Smoke Marl', rgb: 'rgb(1,1,1)' },
  { name: 'Maroon', rgb: 'rgb(172,45,56)' },
  { name: 'Mauve', rgb: 'rgb(2,2,2)' },
  { name: 'Black', rgb: 'rgb(0,0,0)' },
]

describe('rankColors', () => {
  it('puts a prefix hit above a mid-word one', () => {
    expect(rankColors(LIB, 'ma').map(o => o.name)).toEqual(['Maroon', 'Mauve', 'Smoke Marl'])
  })

  it('puts the exact name first', () => {
    expect(rankColors(LIB, 'maroon')[0].name).toBe('Maroon')
  })

  it('returns everything when nothing is typed, and nothing for junk', () => {
    expect(rankColors(LIB, '')).toHaveLength(4)
    expect(rankColors(LIB, 'zzz')).toHaveLength(0)
  })
})
