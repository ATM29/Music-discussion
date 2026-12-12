'use client';

/**
 * Demo mode needs uploaded audio to survive a refresh and reach other tabs in the
 * same browser. Blob URLs are scoped to the document that made them, so we park
 * the bytes in IndexedDB (shared per origin) and hand out `idb:` pseudo-URLs.
 * On Firebase this path is never used — real files get https download URLs.
 */

const DB_NAME = 'lr_audio_v1';
const STORE = 'files';

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no indexeddb'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveAudio(key, blob) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(blob, key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadAudio(key) {
  const db = await openDb();
  const blob = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return blob;
}

const cache = new Map();

/** Turns `idb:key` into a playable object URL (cached per session). */
export async function resolveAudioSrc(src) {
  if (!src || !src.startsWith('idb:')) return src;
  if (cache.has(src)) return cache.get(src);
  const blob = await loadAudio(src.slice(4));
  if (!blob) throw new Error('audio missing from this browser');
  const url = URL.createObjectURL(blob);
  cache.set(src, url);
  return url;
}
