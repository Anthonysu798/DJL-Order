// Small records a shared tablet keeps while offline (IndexedDB, 08 §4.7, §7a). If the browser refuses storage
// (private mode) every call quietly does nothing and the caller keeps its copy in memory.
const DB = "maple-board";
const STORE = "pending";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: "orderId" }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("indexedDB"));
  });
}

async function withStore<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  try {
    const db = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const req = work(db.transaction(STORE, mode).objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("indexedDB"));
      });
    } finally { db.close(); }
  } catch { return null; }
}

export const saveRecord = (record: { readonly orderId: string }) => withStore("readwrite", (s) => s.put(record));
export const dropRecord = (orderId: string) => withStore("readwrite", (s) => s.delete(orderId));
export const allRecords = async (): Promise<unknown[]> => (await withStore<unknown[]>("readonly", (s) => s.getAll())) ?? [];
/** Sign-out leaves nothing behind on a shared tablet. */
export const clearRecords = () => withStore("readwrite", (s) => s.clear());
