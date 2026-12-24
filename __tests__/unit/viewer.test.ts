import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clampSlice,
  createWheelCounter,
  dragPerSlice,
  limitZoom,
  MAX_SCALE,
  NO_ZOOM,
  preloadOrder,
  zoomAround,
} from '@/lib/viewer'
import { getSliceLoader, SliceLoader } from '@/lib/sliceLoader'

describe('moving through a stack', () => {
  it('stops at the first and last image', () => {
    expect(clampSlice(-3, 120)).toBe(0)
    expect(clampSlice(120, 120)).toBe(119)
    expect(clampSlice(Infinity, 120)).toBe(119)
    expect(clampSlice(-Infinity, 120)).toBe(0)
    expect(clampSlice(41.6, 120)).toBe(42)
  })

  it('needs less travel per image in a long stack, within limits', () => {
    expect(dragPerSlice(650, 120)).toBeCloseTo(5.4, 1)
    expect(dragPerSlice(280, 150)).toBe(3)
    expect(dragPerSlice(280, 20)).toBe(8)
  })

  it('counts one click of any mouse wheel as one image', () => {
    const chromeWheel = createWheelCounter()
    expect([100, 120, 300, -100].map((deltaY) => chromeWheel({ deltaY, deltaMode: 0 }))).toEqual([1, 1, 1, -1])
    // Firefox counts in lines
    expect(createWheelCounter()({ deltaY: 3, deltaMode: 1 })).toBe(1)
  })

  it('adds up the small steps of a trackpad, and forgets them when the direction turns', () => {
    const wheel = createWheelCounter()
    expect([10, 10, 10, 10, 10].map((deltaY) => wheel({ deltaY, deltaMode: 0 }) + 0)).toEqual([0, 0, 1, 0, 1])
    expect([20, -10, -10, -10].map((deltaY) => wheel({ deltaY, deltaMode: 0 }) + 0)).toEqual([0, 0, 0, -1])
  })
})

describe('zooming', () => {
  const frame = { width: 400, height: 800 }
  const picture = { width: 768, height: 768 }

  it('keeps the point under the fingers in place', () => {
    // A point 100 right of the middle, at double size, needs the picture moved 100 left
    expect(zoomAround(NO_ZOOM, 2, { x: 100, y: 0 })).toEqual({ scale: 2, x: -100, y: 0 })
    // Two fingers also carry the picture along
    expect(zoomAround(NO_ZOOM, 2, { x: 100, y: 0 }, { x: 130, y: 20 })).toEqual({ scale: 2, x: -70, y: 20 })
  })

  it('stays between the whole picture and the largest size', () => {
    expect(zoomAround(NO_ZOOM, 0.2, { x: 0, y: 0 }).scale).toBe(1)
    expect(zoomAround(NO_ZOOM, 99, { x: 0, y: 0 }).scale).toBe(MAX_SCALE)
  })

  it("can't push the picture out of the frame", () => {
    expect(limitZoom({ scale: 1, x: 50, y: 50 }, frame, picture)).toEqual({ scale: 1, x: 0, y: 0 })
    // 400 wide at 3x is 1200: 400 to spare on each side, and 200 above and below
    expect(limitZoom({ scale: 3, x: 999, y: -999 }, frame, picture)).toEqual({ scale: 3, x: 400, y: -200 })
  })
})

describe('preload order', () => {
  it('starts with the image on screen and moves outward', () => {
    expect(preloadOrder(7, 3)).toEqual([3, 4, 2, 5, 1, 6, 0])
  })

  it('carries on to the far end when the start is near an edge', () => {
    expect(preloadOrder(5, 0)).toEqual([0, 1, 2, 3, 4])
    expect(preloadOrder(5, 3)).toEqual([3, 4, 2, 1, 0])
  })

  it('has every image once', () => {
    expect([...preloadOrder(150, 61)].sort((a, b) => a - b)).toEqual(Array.from({ length: 150 }, (_, i) => i))
  })
})

describe('SliceLoader', () => {
  /** Stands in for the browser's Image. The test decides when each download ends. */
  class FakeImage {
    static asked: FakeImage[] = []
    onload = () => {}
    onerror = () => {}
    decode = () => Promise.resolve()
    address = ''
    set src(address: string) {
      this.address = address
      FakeImage.asked.push(this)
    }
  }
  const asked = () => FakeImage.asked.map(({ address }) => Number(address))
  const finish = async (how: 'onload' | 'onerror', ...images: FakeImage[]) => {
    images.forEach((image) => image[how]())
    await vi.advanceTimersByTimeAsync(0)
  }
  const loaderFor = (count: number, position = 0) => {
    const loader = new SliceLoader(Array.from({ length: count }, (_, i) => String(i)))
    loader.moveTo(position)
    return loader
  }

  beforeEach(() => {
    vi.useFakeTimers()
    FakeImage.asked = []
    vi.stubGlobal('Image', FakeImage)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('downloads nothing until a viewer shows the stack', () => {
    loaderFor(20)
    expect(asked()).toEqual([])
  })

  it('downloads six at a time, from the starting image outward', async () => {
    loaderFor(20, 10).start()
    expect(asked()).toEqual([10, 11, 9, 12, 8, 13])
    await finish('onload', FakeImage.asked[0], FakeImage.asked[1])
    expect(asked().slice(6)).toEqual([7, 14])
  })

  it('goes on around the place the player has scrolled to', async () => {
    const loader = loaderFor(100, 10)
    loader.start()
    loader.moveTo(80)
    await finish('onload', ...FakeImage.asked.slice(0, 3))
    expect(asked().slice(6)).toEqual([80, 81, 79])
  })

  it('gives the closest image while the right one is on its way', async () => {
    const loader = loaderFor(100, 10)
    loader.start()
    expect(loader.closest(10)).toBeUndefined()
    await finish('onload', FakeImage.asked[0], FakeImage.asked[3])
    expect(loader.closest(10)).toBe(FakeImage.asked[0])
    expect(loader.closest(60)).toBe(FakeImage.asked[3])
  })

  it('pauses when the viewer closes and carries on when it opens again', async () => {
    const loader = loaderFor(20)
    const pause = loader.start()
    pause()
    await finish('onload', ...FakeImage.asked)
    expect(asked()).toHaveLength(6)
    expect(loader.loaded).toBe(6)
    loader.start()
    expect(asked()).toHaveLength(12)
  })

  it('tries a failed image three times, then offers to try again', async () => {
    const loader = loaderFor(2)
    loader.start()
    await finish('onload', FakeImage.asked[0])
    for (const wait of [1000, 2000, 0]) {
      expect(loader.failed).toBe(false)
      await finish('onerror', FakeImage.asked.at(-1)!)
      await vi.advanceTimersByTimeAsync(wait)
    }
    expect(asked()).toEqual([0, 1, 1, 1])
    expect(loader.failed).toBe(true)

    loader.retry()
    expect(loader.failed).toBe(false)
    await finish('onload', FakeImage.asked.at(-1)!)
    expect(loader.loaded).toBe(2)
  })

  it('still uses an image that Safari refuses to decode ahead of time', async () => {
    const loader = loaderFor(1)
    loader.start()
    FakeImage.asked[0].decode = () => Promise.reject(new Error('EncodingError'))
    await finish('onload', FakeImage.asked[0])
    expect(loader.has(0)).toBe(true)
  })

  it('is shared by every viewer of the same stack', () => {
    expect(getSliceLoader(['a/0', 'a/1'])).toBe(getSliceLoader(['a/0', 'a/1']))
    expect(getSliceLoader(['a/0', 'a/1'])).not.toBe(getSliceLoader(['b/0', 'b/1']))
  })
})
