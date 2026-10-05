import { bundlePhotos, mediaHandles } from '../bundle-media'
import type { Bundle } from '@/lib/bundles'

const bundle = (over: Partial<Bundle>): Bundle => ({
  id: 'gid://1', handle: 'b', displayName: 'B', source: 'combo_config', slots: [], slotCount: 2, handles: [], parents: [], ...over,
})
const parent = { id: 'p', handle: 'p', title: 'P', status: 'ACTIVE', offerId: '', themeOfferId: '', templateSuffix: 'pick-any', image: 'parent.jpg' }

describe('bundle media', () => {
  it('photographs one distinct member per slot', () => {
    const b = bundle({ slotCount: 2, handles: ['white', 'black', 'yellow'] })
    expect(mediaHandles(b)).toEqual(['white', 'black'])
    expect(bundlePhotos(b, ['w.jpg', 'k.jpg'])).toEqual(['w.jpg', 'k.jpg'])
  })

  it('repeats when there are fewer colours than slots, skipping missing images', () => {
    expect(bundlePhotos(bundle({ slotCount: 3 }), ['only.jpg', null])).toEqual(['only.jpg', 'only.jpg', 'only.jpg'])
  })

  it('caps at six and falls back to the bundle image, then nothing', () => {
    expect(mediaHandles(bundle({ slotCount: 9, handles: 'abcdefghij'.split('') }))).toHaveLength(6)
    expect(bundlePhotos(bundle({ parents: [parent] }), [])).toEqual(['parent.jpg'])
    expect(bundlePhotos(bundle({}), [undefined])).toEqual([])
  })
})
