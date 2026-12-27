import { afterEach, describe, expect, it, vi } from 'vitest'
import nextConfig from '@/next.config'
import { dataUrl } from '@/lib/anatomy/dataUrl'
import { IMAGE_BASE } from '@/lib/featuredImages'

const PATH = 'anatomy/library/0123456789ab.json'
afterEach(() => { vi.unstubAllGlobals() })

describe('where the library’s lists come from', () => {
  it('a browser asks this site, which passes it on to the image storage', async () => {
    vi.stubGlobal('window', {})
    expect(dataUrl(IMAGE_BASE, PATH)).toBe('/anatomy-files/library/0123456789ab.json')
    expect(await nextConfig.rewrites!()).toEqual([{ source: '/anatomy-files/:path*', destination: `${IMAGE_BASE}/anatomy/:path*` }])
  })

  it('the server asks the storage itself, and development its own files', () => {
    expect(dataUrl('/dev/anatomy/files', PATH)).toBe(`/dev/anatomy/files/${PATH}`)
    vi.stubGlobal('window', undefined)
    expect(dataUrl(IMAGE_BASE, PATH)).toBe(`${IMAGE_BASE}/${PATH}`)
  })
})
