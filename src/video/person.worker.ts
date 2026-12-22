import { ImageSegmenter } from '@mediapipe/tasks-vision'
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import binary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'

/** Where the person is, in 0..1 of the camera picture with y pointing down. */
export interface Person { faceX: number; faceY: number; area: number }
export type FromWorker =
  | { type: 'ready' }
  | { type: 'failed'; reason: string }
  | { type: 'mask'; mask: Uint8Array<ArrayBuffer>; width: number; height: number; person: Person; id: number }

declare const self: Pick<Worker, 'postMessage' | 'onmessage'> & { name: string; location: Location }
const send = (m: FromWorker, transfer: Transferable[] = []) => self.postMessage(m, transfer)

const loading = ImageSegmenter.createFromOptions(
  { wasmLoaderPath: new URL(loader, self.location.href).href, wasmBinaryPath: new URL(binary, self.location.href).href },
  {
    // The processor, not the graphics chip: that one is busy drawing the show.
    baseOptions: { modelAssetPath: self.name, delegate: 'CPU' },
    runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false,
  },
)
loading.then(() => send({ type: 'ready' }), (e) => send({ type: 'failed', reason: String(e) }))

let clock = 0
self.onmessage = async (e: MessageEvent<{ image: ImageBitmap; id: number }>) => {
  const { image, id } = e.data
  try {
    const segmenter = await loading
    segmenter.segmentForVideo(image, (clock += 33), (result) => {
      const m = result.confidenceMasks!.at(-1)!
      const { width, height } = m
      const values = m.getAsFloat32Array()
      const mask = new Uint8Array(values.length)
      for (let i = 0; i < values.length; i++) mask[i] = values[i] * 255
      send({ type: 'mask', mask, width, height, person: locate(mask, width, height), id }, [mask.buffer])
    })
  } catch (err) {
    send({ type: 'failed', reason: String(err) })
  } finally {
    image.close()
  }
}

function locate(mask: Uint8Array, w: number, h: number): Person {
  let area = 0
  let top = -1
  let headSum = 0
  let headX = 0
  for (let y = 0; y < h; y++) {
    let row = 0
    let rowX = 0
    for (let x = 0; x < w; x++) if (mask[y * w + x] > 128) { row++; rowX += x }
    area += row
    if (top < 0 && row > w * 0.03) top = y
    if (top >= 0 && y < top + h * 0.22) { headSum += row; headX += rowX }
  }
  return {
    faceX: headSum ? headX / headSum / w : 0.5,
    faceY: top < 0 ? 0.4 : Math.min(0.85, top / h + 0.18),
    area: area / (w * h),
  }
}
