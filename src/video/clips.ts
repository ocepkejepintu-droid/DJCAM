import { deleteClip, loadClips, saveClip } from './clipStore'
import { LOOPS } from './loops'

/** Anything the renderer can show from a video element. */
export interface Picture { video: HTMLVideoElement; flip: boolean; gain: number }

export interface Clip {
  id: number
  name: string
  /** Number of a built-in loop, or null for a video somebody added. */
  loop: number | null
  picture: Picture | null
  url: string
}

export class Clips {
  list: Clip[] = LOOPS.map((name, i) => ({ id: i, name, loop: i, picture: null, url: '' }))
  onChange: () => void = () => {}

  /** Brings back the videos added last time. */
  async restore() {
    for (const c of await loadClips()) await this.open(c.id, c.name, c.file).catch(() => deleteClip(c.id))
    this.onChange()
  }

  /** Returns an error message, or nothing when it worked. */
  async add(file: File): Promise<string | void> {
    const id = Date.now() + Math.floor(Math.random() * 1000)
    const name = file.name.replace(/\.[^.]+$/, '')
    try {
      await this.open(id, name, file)
    } catch {
      return `${file.name} did not open. Try an MP4 or WebM video.`
    }
    this.onChange()
    try {
      await saveClip({ id, name, file })
    } catch {
      return `${file.name} works now, but there is no room to remember it for next time.`
    }
  }

  async remove(clip: Clip) {
    this.list = this.list.filter((c) => c !== clip)
    clip.picture?.video.pause()
    if (clip.url) URL.revokeObjectURL(clip.url)
    this.onChange()
    await deleteClip(clip.id)
  }

  /** Runs only the videos on screen, from a new spot each time they come up. */
  play(...wanted: (Clip | null)[]) {
    for (const { picture } of this.list) {
      if (!picture) continue
      const on = wanted.some((c) => c?.picture === picture)
      const { video } = picture
      if (on && video.paused) {
        if (Number.isFinite(video.duration) && video.duration > 6) video.currentTime = Math.random() * (video.duration - 5)
        void video.play().catch(() => {})
      } else if (!on && !video.paused) video.pause()
    }
  }

  /**
   * Browsers pause videos that belong to a covered window. While the second screen
   * is on, they live there, so the controls can disappear behind other software.
   */
  moveTo(doc: Document) {
    for (const { picture } of this.list) {
      if (!picture || picture.video.ownerDocument === doc) continue
      doc.adoptNode(picture.video)
      picture.video.load()
    }
  }

  private async open(id: number, name: string, file: Blob) {
    const video = document.createElement('video')
    video.muted = video.loop = video.playsInline = true
    video.preload = 'auto'
    const url = URL.createObjectURL(file)
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => (video.videoWidth ? resolve() : reject(new Error('no picture')))
      video.onerror = () => reject(video.error)
      video.src = url
    }).catch((e) => { URL.revokeObjectURL(url); throw e })
    this.list.push({ id, name, loop: null, picture: { video, flip: false, gain: 1 }, url })
  }
}
