export type Role = 'performer' | 'audience'

export interface Camera {
  deviceId: string
  name: string
  role: Role
  /** Mirrored left to right, which feels natural for a camera facing you. */
  flip: boolean
  video: HTMLVideoElement
  stream: MediaStream | null
  state: 'starting' | 'live' | 'lost'
  /** Brightness correction for dark rooms, updated a few times a second. */
  gain: number
}

export const MAX_CAMERAS = 4

/** Drops the hardware code Chrome puts after the name. */
const cleanName = (label: string) => label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '')

type Saved = Pick<Camera, 'deviceId' | 'name' | 'role' | 'flip'>

/** Keeps every added camera running, so switching between them is instant. */
export class Cameras {
  list: Camera[] = []
  active = 0
  onChange: () => void = () => {}
  private probe = document.createElement('canvas')

  constructor() {
    this.probe.width = 16
    this.probe.height = 9
    navigator.mediaDevices?.addEventListener('devicechange', () => {
      for (const c of this.list) if (c.state === 'lost') void this.open(c)
      this.onChange()
    })
    setInterval(() => this.measure(), 250)
  }

  get current(): Camera | undefined {
    return this.list[this.active]
  }

  async devices(): Promise<MediaDeviceInfo[]> {
    const all = await navigator.mediaDevices.enumerateDevices()
    return all.filter((d) => d.kind === 'videoinput' && d.deviceId)
  }

  /** Adds a camera; with no id, whichever one the browser offers first. */
  async add(saved?: Partial<Saved>): Promise<Camera | null> {
    if (this.list.length >= MAX_CAMERAS) return null
    const role = saved?.role ?? (this.list.length ? 'audience' : 'performer')
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    const camera: Camera = {
      deviceId: saved?.deviceId ?? '', name: saved?.name ?? 'Camera',
      role, flip: saved?.flip ?? role === 'performer',
      video, stream: null, state: 'starting', gain: 1,
    }
    this.list.push(camera)
    this.onChange()
    await this.open(camera)
    if (camera.state === 'lost' && !saved?.deviceId) this.remove(this.list.indexOf(camera))
    return camera
  }

  remove(index: number) {
    const [camera] = this.list.splice(index, 1)
    camera?.stream?.getTracks().forEach((t) => t.stop())
    if (index < this.active || this.active >= this.list.length) this.active = Math.max(0, this.active - 1)
    this.onChange()
  }

  select(index: number): boolean {
    if (index === this.active || this.list[index]?.state !== 'live') return false
    this.active = index
    this.onChange()
    return true
  }

  save(): Saved[] {
    return this.list.map(({ deviceId, name, role, flip }) => ({ deviceId, name, role, flip }))
  }

  lastError = ''

  private request(deviceId: string) {
    return navigator.mediaDevices.getUserMedia({
      video: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 },
      },
    })
  }

  private async open(camera: Camera) {
    camera.state = 'starting'
    this.lastError = ''
    try {
      const stream = await this.request(camera.deviceId).catch(async (e: Error) => {
        // Browsers hand out new ids now and then. The name still tells which it is.
        const used = this.list.filter((c) => c !== camera).map((c) => c.deviceId)
        const same = (await this.devices()).find((d) => cleanName(d.label) === camera.name && !used.includes(d.deviceId))
        if (e.name !== 'OverconstrainedError' || !same || same.deviceId === camera.deviceId) throw e
        return this.request(same.deviceId)
      })
      if (!this.list.includes(camera)) return stream.getTracks().forEach((t) => t.stop())
      const track = stream.getVideoTracks()[0]
      camera.stream = stream
      camera.deviceId = track.getSettings().deviceId ?? camera.deviceId
      camera.name = cleanName(track.label) || camera.name
      camera.video.srcObject = stream
      await camera.video.play()
      camera.state = 'live'
      track.addEventListener('ended', () => {
        camera.state = 'lost'
        // Never leave a dead camera on the big screen.
        if (this.current === camera) {
          const next = this.list.findIndex((c) => c.state === 'live')
          if (next >= 0) this.active = next
        }
        this.onChange()
      })
    } catch (e) {
      camera.state = 'lost'
      const name = (e as Error).name
      this.lastError =
        name === 'NotAllowedError' ? 'The browser blocked the camera. Allow it from the icon in the address bar, then add it again.'
        : name === 'NotReadableError' ? 'Another app is using this camera. Close that app, then add it again.'
        : name === 'NotFoundError' ? 'No camera found. Plug one in, then add it again.'
        : 'This camera did not start. Unplug it, plug it back in, and add it again.'
    }
    this.onChange()
  }

  /** Clubs are dark: lift the picture so the effects have something to chew on. */
  private measure() {
    const c = this.current
    if (!c || c.state !== 'live' || c.video.readyState < 2) return
    const g = this.probe.getContext('2d', { willReadFrequently: true })!
    g.drawImage(c.video, 0, 0, 16, 9)
    const px = g.getImageData(0, 0, 16, 9).data
    let sum = 0
    for (let i = 0; i < px.length; i += 4) sum += px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11
    const mean = sum / (px.length / 4) / 255
    const want = Math.min(3.2, Math.max(0.8, 0.4 / Math.max(mean, 0.02)))
    c.gain += (want - c.gain) * 0.2
  }
}
