import PersonWorker from './person.worker?worker'
import type { FromWorker, Person } from './person.worker'

export type { Person }
export interface Mask { data: Uint8Array<ArrayBuffer>; width: number; height: number; person: Person }

/** Finds the person in a camera picture, off the main thread, one at a time. */
export class PersonFinder {
  state: 'loading' | 'ready' | 'failed' = 'loading'
  private worker: Worker | null = null
  private waiting: ((m: Mask | null) => void) | null = null
  private id = 0
  private timer = 0

  start() {
    if (this.worker) return
    const worker = new PersonWorker({ name: new URL('models/person.tflite', document.baseURI).href })
    this.worker = worker
    worker.onerror = (e) => this.fail(e.message)
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data
      if (m.type === 'ready') this.state = 'ready'
      else if (m.type === 'failed') this.fail(m.reason)
      else if (m.id === this.id) this.answer({ data: m.mask, width: m.width, height: m.height, person: m.person })
    }
  }

  get idle() {
    return this.state === 'ready' && !this.waiting
  }

  /** The picture is read immediately, so it can be paired with this exact frame. */
  find(video: HTMLVideoElement, done: (m: Mask | null) => void) {
    const id = ++this.id
    this.waiting = done
    this.timer = window.setTimeout(() => { if (id === this.id) this.answer(null) }, 1500)
    createImageBitmap(video, { resizeWidth: 256, resizeHeight: 144, resizeQuality: 'low' }).then(
      (image) => this.worker!.postMessage({ image, id }, [image]),
      () => { if (id === this.id) this.answer(null) },
    )
  }

  private answer(m: Mask | null) {
    clearTimeout(this.timer)
    const done = this.waiting
    this.waiting = null
    done?.(m)
  }

  private fail(reason: string) {
    console.warn('Person cut-out is off:', reason)
    this.state = 'failed'
    this.answer(null)
  }
}
