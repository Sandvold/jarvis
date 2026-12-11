const DB_NAME = 'jarvis-lokal-db';
const STORE_NAME = 'mappe-handtak';
const HANDLE_KEY = 'jarvis-minne-rot';

function apneDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function lagreMappeHandtak(
  handle: FileSystemDirectoryHandle,
): Promise<void> {
  const db = await apneDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(handle, HANDLE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function hentLagretMappeHandtak(): Promise<FileSystemDirectoryHandle | null> {
  const db = await apneDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(HANDLE_KEY);
    req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function fjernLagretMappeHandtak(): Promise<void> {
  const db = await apneDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(HANDLE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export type TillatelseStatus = 'granted' | 'prompt' | 'denied';

export async function sjekkMappeTillatelse(
  handle: FileSystemDirectoryHandle,
  beOmTillatelse: boolean,
): Promise<TillatelseStatus> {
  const opts = { mode: 'readwrite' as const };
  const q = await handle.queryPermission(opts);
  if (q === 'granted') return 'granted';
  if (!beOmTillatelse) return q;
  return await handle.requestPermission(opts);
}
