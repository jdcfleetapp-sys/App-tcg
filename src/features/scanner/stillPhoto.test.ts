import { afterEach, describe, expect, it, vi } from 'vitest'
import { boxRegion } from './pageBox'
import { photoRegion, photoSize, stillOrFrame, takeStill } from './stillPhoto'

const track = () => ({ readyState: 'live' }) as MediaStreamTrack
const camera = (takePhoto: (settings?: unknown) => Promise<Blob>, caps: unknown = {}) =>
  vi.stubGlobal('ImageCapture', class {
    takePhoto = takePhoto
    getPhotoCapabilities = async () => caps
  })
const photo = new Blob(['foto'], { type: 'image/jpeg' })
const shoot = (still: Promise<Blob | null>) => stillOrFrame(still, async (blob) => (blob.size ? 'foto' : null), async () => 'video')

describe('foto real de la cámara', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('usa takePhoto cuando existe, a la mayor medida y sin destello', async () => {
    const take = vi.fn(async () => photo)
    camera(take, { imageWidth: { min: 320, max: 4000 }, imageHeight: { min: 240, max: 3000 }, fillLightMode: ['auto', 'off', 'flash'] })
    expect(await shoot(takeStill(track()))).toBe('foto')
    expect(take).toHaveBeenCalledWith({ imageWidth: 4000, imageHeight: 3000, fillLightMode: 'off' })
  })

  it('sin ImageCapture, o sin cámara, usa el video', async () => {
    vi.stubGlobal('ImageCapture', undefined)
    expect(await shoot(takeStill(track()))).toBe('video')
    camera(async () => photo)
    expect(await shoot(takeStill(null))).toBe('video')
  })

  it('si rechaza o tarda usa el video, y no vuelve a esperar a esa cámara', async () => {
    const rejected = track()
    const reject = vi.fn(async () => Promise.reject(new Error('NotReadableError')))
    camera(reject)
    expect(await shoot(takeStill(rejected))).toBe('video')
    expect(await shoot(takeStill(rejected))).toBe('video')
    expect(reject).toHaveBeenCalledTimes(1)

    camera(() => new Promise(() => undefined))
    const started = Date.now()
    expect(await shoot(takeStill(track(), 30))).toBe('video')
    expect(Date.now() - started).toBeLessThan(1000)
  })

  it('una foto que no se puede abrir o que no sirve también cae al video', async () => {
    expect(await stillOrFrame(Promise.resolve(photo), async () => Promise.reject(new Error('dañada')), async () => 'video')).toBe('video')
    expect(await stillOrFrame(Promise.resolve(photo), async () => null, async () => 'video')).toBe('video')
  })

  it('una cámara de 200 MP no agota la memoria', () => {
    expect(photoSize({ max: 16320 }, { max: 12240 })).toEqual({ width: 4096, height: 3072 })
    expect(photoSize({ max: 1920 }, { max: 1080 })).toEqual({ width: 1920, height: 1080 })
    expect(photoSize(undefined, { max: 1080 })).toBeNull()
  })
})

describe('del marco del video a la foto', () => {
  const video = { width: 2160, height: 3840 }

  it('el mismo punto de la hoja cae en el mismo lugar, aunque la foto sea 4:3', () => {
    // Video 9:16 dentro de una foto 3:4: misma altura, y la foto ve más a los lados.
    const region = photoRegion({ sx: 310, sy: 842, sw: 1540, sh: 2156 }, video, { width: 3072, height: 4096 })!
    const scale = 4096 / 3840
    expect(region.sx).toBeCloseTo((3072 - 2160 * scale) / 2 + 310 * scale)
    expect(region.sy).toBeCloseTo(842 * scale)
    expect(region.sw / region.sh).toBeCloseTo(1540 / 2156)
    // Tu foto sale del mismo recorte que recibe scan-card: una carta al centro sigue al centro.
    const card = boxRegion([400, 400, 600, 600], region.sw, region.sh)!
    expect(region.sx + card.sx + card.sw / 2).toBeCloseTo(3072 / 2)
  })

  it('el margen agrega aire sin salirse de la foto', () => {
    const size = { width: 2160, height: 3840 }
    expect(photoRegion({ sx: 0, sy: 1000, sw: 2160, sh: 2000 }, video, size, 0.04)).toEqual({ sx: 0, sy: 920, sw: 2160, sh: 2160 })
  })

  it('una foto girada o con menos detalle que el video no se usa', () => {
    const region = { sx: 0, sy: 0, sw: 2160, sh: 3840 }
    expect(photoRegion(region, video, { width: 4096, height: 3072 })).toBeNull()
    expect(photoRegion(region, video, { width: 1080, height: 1440 })).toBeNull()
  })
})
