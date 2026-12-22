/** Remembers added videos in this browser, so they are there at the next gig. */
export interface SavedClip { id: number; name: string; file: Blob }

const open = () => new Promise<IDBDatabase>((resolve, reject) => {
  const r = indexedDB.open('djcam', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('clips', { keyPath: 'id' })
  r.onsuccess = () => resolve(r.result)
  r.onerror = () => reject(r.error)
})

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction('clips', mode)
      const request = work(t.objectStore('clips'))
      t.oncomplete = () => resolve(request.result)
      t.onerror = t.onabort = () => reject(t.error)
    })
  } finally {
    db.close()
  }
}

export const loadClips = () => run<SavedClip[]>('readonly', (s) => s.getAll())
export const saveClip = (c: SavedClip) => run('readwrite', (s) => s.put(c))
export const deleteClip = (id: number) => run('readwrite', (s) => s.delete(id))
