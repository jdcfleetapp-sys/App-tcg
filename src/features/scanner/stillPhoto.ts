import type { Region } from './pageBox'

/** Una foto que tarda más llega cuando la mano ya se movió: se usa el cuadro del video. */
const PHOTO_TIMEOUT_MS = 2500
/** Lado largo que se pide: más no se envía, y una foto de 50 MP agota la memoria del teléfono. */
const PHOTO_LONG_SIDE = 4096

type PhotoRange = { min?: number; max?: number }
type PhotoCamera = {
  getPhotoCapabilities?: () => Promise<{ imageWidth?: PhotoRange; imageHeight?: PhotoRange; fillLightMode?: string[] }>
  takePhoto: (settings?: { imageWidth?: number; imageHeight?: number; fillLightMode?: string }) => Promise<Blob>
}
type Size = { width: number; height: number }

/** Cámaras cuya foto falló o tardó: el resto de la sesión van directo al video, sin esperar otra vez. */
const slowTracks = new WeakSet<MediaStreamTrack>()

/**
 * La foto real de la cámara, más nítida que un cuadro del video, o null si el navegador no puede (Safari de
 * iPhone), falla o tarda. La medida se pide porque algunos teléfonos toman por defecto la del video.
 */
export async function takeStill(track: MediaStreamTrack | null, timeoutMs = PHOTO_TIMEOUT_MS): Promise<Blob | null> {
  const Camera = (globalThis as { ImageCapture?: new (track: MediaStreamTrack) => PhotoCamera }).ImageCapture
  if (!Camera || !track || track.readyState !== 'live' || slowTracks.has(track)) return null
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const camera = new Camera(track)
    if (typeof camera.takePhoto !== 'function') return null
    const photo = await Promise.race([
      photoSettings(camera).then((settings) => camera.takePhoto(settings)),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs)
      }),
    ])
    if (photo && photo.size > 0) return photo
  } catch {
    // Sin foto: sirve el cuadro del video.
  } finally {
    clearTimeout(timer)
  }
  slowTracks.add(track)
  return null
}

async function photoSettings(camera: PhotoCamera): Promise<Parameters<PhotoCamera['takePhoto']>[0]> {
  const caps = await camera.getPhotoCapabilities?.().catch(() => null)
  const size = photoSize(caps?.imageWidth, caps?.imageHeight)
  return {
    ...(size ? { imageWidth: size.width, imageHeight: size.height } : {}),
    // Un destello sobre las micas borra los números.
    ...(caps?.fillLightMode?.includes('off') ? { fillLightMode: 'off' } : {}),
  }
}

/** La mayor medida de la cámara, reducida a su proporción si pasa del tope. Null si no la dice. */
export function photoSize(width: PhotoRange | undefined, height: PhotoRange | undefined): Size | null {
  if (!width?.max || !height?.max) return null
  const scale = Math.min(1, PHOTO_LONG_SIDE / Math.max(width.max, height.max))
  return { width: Math.max(width.min ?? 1, Math.round(width.max * scale)), height: Math.max(height.min ?? 1, Math.round(height.max * scale)) }
}

/**
 * El marco de la pantalla, llevado del video a la foto. El video es un recorte centrado de la foto: 16:9 dentro de
 * 4:3. `margin` deja un borde por si la cámara estabiliza o acerca el video. Null si la foto está girada respecto
 * al video o no aporta más detalle que él.
 */
export function photoRegion(region: Region, video: Size, photo: Size, margin = 0): Region | null {
  if (video.width > video.height !== photo.width > photo.height) return null
  const scale = Math.min(photo.width / video.width, photo.height / video.height)
  if (!Number.isFinite(scale) || scale < 1) return null
  const left = (photo.width - video.width * scale) / 2
  const top = (photo.height - video.height * scale) / 2
  const x0 = Math.max(0, left + (region.sx - region.sw * margin) * scale)
  const y0 = Math.max(0, top + (region.sy - region.sh * margin) * scale)
  const x1 = Math.min(photo.width, left + (region.sx + region.sw * (1 + margin)) * scale)
  const y1 = Math.min(photo.height, top + (region.sy + region.sh * (1 + margin)) * scale)
  return { sx: x0, sy: y0, sw: x1 - x0, sh: y1 - y0 }
}

/** Usa la foto si la hay y sirve; si no, el cuadro del video que se guardó al tocar el botón. */
export async function stillOrFrame<T>(photo: Promise<Blob | null>, fromPhoto: (photo: Blob) => Promise<T | null>, fromFrame: () => Promise<T>): Promise<T> {
  const blob = await photo.catch(() => null)
  const shot = blob ? await fromPhoto(blob).catch(() => null) : null
  return shot ?? fromFrame()
}
