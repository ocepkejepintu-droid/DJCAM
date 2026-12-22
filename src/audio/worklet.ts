import { Analyzer, type AudioFrame } from './analyzer'

// The audio thread has its own globals that TypeScript does not know about.
declare const sampleRate: number
declare function registerProcessor(name: string, c: unknown): void
declare class AudioWorkletProcessor { readonly port: MessagePort }

class Listener extends AudioWorkletProcessor {
  private analyzer = new Analyzer(sampleRate)
  private mono = new Float32Array(128)

  constructor() {
    super()
    this.port.onmessage = (e: MessageEvent<{ sensitivity?: number; reset?: boolean }>) => {
      const { sensitivity, reset } = e.data
      if (reset) {
        const keep = this.analyzer.sensitivity
        this.analyzer = new Analyzer(sampleRate)
        this.analyzer.sensitivity = keep
      }
      if (sensitivity !== undefined) this.analyzer.sensitivity = sensitivity
    }
  }

  process(inputs: Float32Array[][]) {
    const input = inputs[0]
    const n = input[0]?.length ?? 128
    if (this.mono.length !== n) this.mono = new Float32Array(n)
    this.mono.fill(0)
    for (const ch of input) for (let i = 0; i < n; i++) this.mono[i] += ch[i] / input.length
    this.analyzer.process(this.mono, (f: AudioFrame) => this.port.postMessage(f))
    return true
  }
}

registerProcessor('listener', Listener)
