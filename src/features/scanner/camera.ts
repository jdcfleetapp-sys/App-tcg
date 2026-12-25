type CameraCapabilities = MediaTrackCapabilities & {
  torch?: boolean
  focusMode?: string[]
}

export function readCameraCaps(track: MediaStreamTrack): { torch: boolean; focus: string[] } {
  if (typeof track.getCapabilities !== 'function') return { torch: false, focus: [] }
  const caps = track.getCapabilities() as CameraCapabilities
  return {
    torch: caps.torch === true,
    focus: Array.isArray(caps.focusMode) ? caps.focusMode : [],
  }
}

export async function applyContinuousFocus(track: MediaStreamTrack): Promise<void> {
  const { focus } = readCameraCaps(track)
  if (!focus.includes('continuous')) return
  await applyAdvanced(track, { focusMode: 'continuous' })
}

export async function refocusTrack(track: MediaStreamTrack): Promise<void> {
  const { focus } = readCameraCaps(track)
  if (focus.includes('single-shot')) {
    await applyAdvanced(track, { focusMode: 'single-shot' })
    if (focus.includes('continuous')) await applyAdvanced(track, { focusMode: 'continuous' })
    return
  }
  if (focus.includes('continuous')) await applyAdvanced(track, { focusMode: 'continuous' })
}

/** Una página necesita más píxeles que una carta. Son ideales: una cámara modesta se queda con lo que tenga. */
export function videoSize(page: boolean): Pick<MediaTrackConstraints, 'width' | 'height'> {
  return page ? { width: { ideal: 3840 }, height: { ideal: 2160 } } : { width: { ideal: 2560 }, height: { ideal: 1440 } }
}

export async function applyResolution(track: MediaStreamTrack, page: boolean): Promise<void> {
  await track.applyConstraints(videoSize(page))
}

export async function applyTorch(track: MediaStreamTrack, enabled: boolean): Promise<void> {
  await applyAdvanced(track, { torch: enabled })
}

async function applyAdvanced(track: MediaStreamTrack, constraint: { focusMode?: string; torch?: boolean }): Promise<void> {
  await track.applyConstraints({ advanced: [constraint as MediaTrackConstraintSet] })
}
