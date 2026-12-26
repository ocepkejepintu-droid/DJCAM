import workletUrl from './worklet.ts?worker&url'
import type { AudioFrame } from './analyzer'
import { makeBeat } from './testBeat'

export type SoundSource = 'device' | 'computer' | 'file' | 'test' | 'none'

/** Only Chrome and Edge can pass on the sound of another tab or app. */
export const CAN_SHARE_SOUND = !!navigator.mediaDevices?.getDisplayMedia
  && 'suppressLocalAudioPlayback' in navigator.mediaDevices.getSupportedConstraints()

/** Gets sound in, from a mic, a mixer cable, a track or the test beat. */
export class SoundInput {
  source: SoundSource = 'none'
  /** Set when the chosen device stops, for example a pulled cable. */
  onLost: () => void = () => {}
  private ctx: AudioContext | null = null
  private listener: AudioWorkletNode | null = null
  private stopSource: () => void = () => {}
  private sensitivity = 0.5
  private request = 0
  private player: { el: HTMLAudioElement; node: MediaElementAudioSourceNode } | null = null
  /** A track is ready, but the browser wants a click first. */
  private waiting = false
  /** The microphone or input really in use. */
  deviceId = ''
  /** The browser removes the computer's own music from the microphone. */
  filtered = false

  constructor(private onFrame: (f: AudioFrame) => void) {}

  get blocked() {
    // Safari has a state of its own, "interrupted", so ask what it should be.
    return this.waiting || (!!this.ctx && this.ctx.state !== 'running')
  }

  setSensitivity(v: number) {
    this.sensitivity = v
    this.listener?.port.postMessage({ sensitivity: v })
  }

  async useDevice(deviceId: string | null) {
    const mine = ++this.request
    // Phone-call processing would flatten the beat, so all of it is turned off.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        echoCancellation: false, noiseSuppression: false, autoGainControl: false,
      },
    })
    const stop = () => stream.getTracks().forEach((t) => t.stop())
    const { ctx, listener } = await this.graph()
    if (mine !== this.request) return stop()
    const node = ctx.createMediaStreamSource(stream)
    node.connect(listener)
    stream.getAudioTracks()[0].addEventListener('ended', () => {
      if (mine === this.request) { this.source = 'none'; this.onLost() }
    })
    const now = stream.getAudioTracks()[0].getSettings()
    this.deviceId = now.deviceId ?? deviceId ?? ''
    this.filtered = now.echoCancellation === true
    this.replace('device', () => { node.disconnect(); stop() })
  }

  /**
   * The sound of a browser tab, or of the whole computer, without a cable or a
   * microphone. The browser shows its own picker.
   */
  async useComputer() {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      // Browsers insist on a picture too. It is never used, so keep it tiny.
      video: { width: { max: 160 }, frameRate: { max: 1 } },
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
      systemAudio: 'include', windowAudio: 'system', selfBrowserSurface: 'exclude',
    } as DisplayMediaStreamOptions)
    const stop = () => stream.getTracks().forEach((t) => t.stop())
    const [track] = stream.getAudioTracks()
    if (!track) {
      stop()
      throw new DOMException('Shared without sound', 'NoSoundError')
    }
    // Only now: closing the picker must leave the current sound alone.
    const mine = ++this.request
    const { ctx, listener } = await this.graph()
    if (mine !== this.request) return stop()
    const node = ctx.createMediaStreamSource(new MediaStream([track]))
    node.connect(listener)
    track.addEventListener('ended', () => {
      if (mine === this.request) { this.source = 'none'; this.onLost() }
    })
    this.replace('computer', () => { node.disconnect(); stop() })
  }

  /**
   * Call on every click and key. Safari only lets sound start from one, and
   * picking a file does not count.
   */
  touch() {
    if (this.ctx && this.blocked) void this.ctx.resume()
    if (this.waiting) void this.player?.el.play().then(() => { this.waiting = false }, () => {})
  }

  /** Plays a track out loud and reacts to it. Handy for testing at home. */
  async useFile(file: File) {
    const mine = ++this.request
    const { ctx, listener } = await this.graph()
    if (mine !== this.request) return
    if (!this.player) {
      const el = new Audio()
      el.loop = true
      // Connected before it ever plays: Safari hears only silence the other way round.
      this.player = { el, node: ctx.createMediaElementSource(el) }
      this.player.node.connect(ctx.destination)
    }
    const { el, node } = this.player
    this.replace('file', () => {
      this.waiting = false
      node.disconnect(listener)
      el.pause()
      URL.revokeObjectURL(el.src)
    })
    el.src = URL.createObjectURL(file)
    node.connect(listener)
    try {
      await el.play()
    } catch (e) {
      if (mine !== this.request) return
      if ((e as Error).name === 'NotAllowedError') { this.waiting = true; return }
      this.stop()
      throw e
    }
  }

  async useTestBeat() {
    const mine = ++this.request
    const { ctx, listener } = await this.graph()
    const beat = makeBeat({ bpm: 140, rate: ctx.sampleRate, bars: [8, 8, 16] })
    const buffer = ctx.createBuffer(1, Math.round((32 * 4 * 60 / 140) * ctx.sampleRate), ctx.sampleRate)
    buffer.copyToChannel(new Float32Array(beat.samples.subarray(0, buffer.length)), 0)
    if (mine !== this.request) return
    const node = ctx.createBufferSource()
    node.buffer = buffer
    node.loop = true
    const volume = ctx.createGain()
    volume.gain.value = 0.5
    node.connect(listener)
    node.connect(volume).connect(ctx.destination)
    node.start()
    this.replace('test', () => { node.stop(); node.disconnect(); volume.disconnect() })
  }

  stop() {
    this.request++
    this.replace('none', () => {})
  }

  private replace(source: SoundSource, stop: () => void) {
    this.stopSource()
    this.stopSource = stop
    this.source = source
    this.listener?.port.postMessage({ reset: true, sensitivity: this.sensitivity })
  }

  private async graph() {
    this.ctx ??= new AudioContext({ latencyHint: 'interactive' })
    const ctx = this.ctx
    void ctx.resume()
    if (!this.listener) {
      await ctx.audioWorklet.addModule(workletUrl)
      if (!this.listener) {
        const node = new AudioWorkletNode(ctx, 'listener', { numberOfInputs: 1, numberOfOutputs: 0 })
        node.port.onmessage = (e: MessageEvent<AudioFrame>) => this.onFrame(e.data)
        this.listener = node
      }
    }
    return { ctx, listener: this.listener }
  }
}
