import workletUrl from './worklet.ts?worker&url'
import type { AudioFrame } from './analyzer'
import { makeBeat } from './testBeat'

export type SoundSource = 'device' | 'file' | 'test' | 'none'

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

  constructor(private onFrame: (f: AudioFrame) => void) {}

  get blocked() {
    return this.ctx?.state === 'suspended'
  }

  async resume() {
    await this.ctx?.resume()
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
    this.replace('device', () => { node.disconnect(); stop() })
  }

  /** Plays a track out loud and reacts to it. Handy for testing at home. */
  async useFile(file: File) {
    const mine = ++this.request
    const { ctx, listener } = await this.graph()
    const el = new Audio(URL.createObjectURL(file))
    el.loop = true
    try {
      await el.play()
    } catch (e) {
      URL.revokeObjectURL(el.src)
      throw e
    }
    const drop = () => { el.pause(); URL.revokeObjectURL(el.src) }
    if (mine !== this.request) return drop()
    const node = ctx.createMediaElementSource(el)
    node.connect(listener)
    node.connect(ctx.destination)
    this.replace('file', () => { node.disconnect(); drop() })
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
