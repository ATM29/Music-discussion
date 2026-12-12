'use client';

import {
  collection,
  doc,
  addDoc,
  deleteDoc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { fb, ensureSignedIn, isFirebaseConfigured } from './firebase';

/**
 * Firestore layout — everything is namespaced under a `rooms` collection so it
 * can never collide with another app's data:
 *
 *   rooms/{ROOM}                      room doc (name, hostUid, playback*, pin)
 *   rooms/{ROOM}/queue/{trackId}      ordered playlist of songs
 *   rooms/{ROOM}/suggestions/{id}     guest song requests
 *   rooms/{ROOM}/members/{uid}        presence (lastSeen heartbeat)
 *   rooms/{ROOM}/messages/{id}        chat
 *   rooms/{ROOM}/reactions/{id}       floating emoji
 *
 * Storage: rooms/{ROOM}/audio/{file}
 */

const ROOM = (id) => doc(fb().db, 'rooms', id);
const COL = (id, name) => collection(fb().db, 'rooms', id, name);

let _uid = null;
async function uid() {
  if (_uid) return _uid;
  const user = await ensureSignedIn();
  _uid = user.uid;
  return _uid;
}

const toMs = (v) => {
  if (!v) return 0;
  if (typeof v === 'number') return v;
  if (v instanceof Timestamp) return v.toMillis();
  if (typeof v?.toMillis === 'function') return v.toMillis();
  return Number(v) || 0;
};

export const firebaseBackend = {
  mode: 'firebase',
  uid,

  async createRoom({ name, hostName }) {
    const me = await uid();
    // Short, human-readable, unambiguous code (no O/0, I/1) because guests type it.
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 10; attempt++) {
      const code = Array.from(
        { length: 6 },
        () => alphabet[Math.floor(Math.random() * alphabet.length)]
      ).join('');
      const roomRef = doc(fb().db, 'rooms', code);
      const existing = await getDoc(roomRef);
      if (existing.exists()) continue;
      await setDoc(roomRef, {
        name,
        hostUid: me,
        hostName,
        code,
        createdAt: serverTimestamp(),
        playback: {
          trackId: null,
          isPlaying: false,
          startAtMs: null,
          positionAtStart: 0,
          autoAdvance: true,
        },
      });
      return code;
    }
    throw new Error('Could not allocate a room code, please try again.');
  },

  async roomExists(id) {
    if (!isFirebaseConfigured || !id) return false;
    const snap = await getDoc(ROOM(id.toUpperCase()));
    return snap.exists();
  },

  async join(id, name) {
    const me = await uid();
    await setDoc(
      doc(fb().db, 'rooms', id, 'members', me),
      { uid: me, name, joinedAt: Date.now(), lastSeen: Date.now() },
      { merge: true }
    );
    return me;
  },

  async leave(id) {
    const me = await uid();
    try {
      await updateDoc(doc(fb().db, 'rooms', id, 'members', me), { lastSeen: 0 });
    } catch {
      /* room may already be gone */
    }
  },

  subscribe(id, cb) {
    const parts = {};
    let meNow = _uid;
    let closed = false;
    const deliver = () => {
      if (closed) return;
      const r = parts.room;
      if (!r) {
        cb(null);
        return;
      }
      const now = Date.now();
      const queue = Object.values(parts.queue || {})
        .sort((a, b) => a.order - b.order);
      const suggestions = Object.values(parts.suggestions || {})
        .sort((a, b) => b.createdAt - a.createdAt);
      const members = Object.values(parts.members || {})
        .filter((m) => now - m.lastSeen < 45000)
        .sort((a, b) => a.joinedAt - b.joinedAt);
      const messages = Object.values(parts.messages || {})
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(-120);
      const reactions = Object.values(parts.reactions || {})
        .filter((x) => now - x.createdAt < 6000);
      cb({ room: r, queue, suggestions, members, messages, reactions, me: meNow, mode: 'firebase' });
    };

    uid().then((me) => {
      meNow = me;
      parts.me = me;
      deliver();
    });

    const unsubs = [];

    unsubs.push(
      onSnapshot(
        ROOM(id),
        (snap) => {
          if (!snap.exists()) {
            closed = true;
            cb(null);
            return;
          }
          const d = snap.data();
          parts.room = { id: snap.id, ...d, createdAt: toMs(d.createdAt) };
          deliver();
        },
        (err) => console.error('[room]', err)
      )
    );

    unsubs.push(
      onSnapshot(
        query(COL(id, 'queue'), orderBy('order', 'asc')),
        (snap) => {
          parts.queue = Object.fromEntries(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
          deliver();
        },
        (err) => console.error('[queue]', err)
      )
    );

    unsubs.push(
      onSnapshot(
        query(COL(id, 'suggestions'), orderBy('createdAt', 'desc'), limit(50)),
        (snap) => {
          parts.suggestions = Object.fromEntries(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
          deliver();
        },
        (err) => console.error('[suggestions]', err)
      )
    );

    unsubs.push(
      onSnapshot(
        COL(id, 'members'),
        (snap) => {
          parts.members = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
          deliver();
        },
        (err) => console.error('[members]', err)
      )
    );

    unsubs.push(
      onSnapshot(
        query(COL(id, 'messages'), orderBy('createdAt', 'asc'), limit(150)),
        (snap) => {
          parts.messages = Object.fromEntries(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
          deliver();
        },
        (err) => console.error('[messages]', err)
      )
    );

    unsubs.push(
      onSnapshot(
        query(COL(id, 'reactions'), orderBy('createdAt', 'desc'), limit(20)),
        (snap) => {
          parts.reactions = Object.fromEntries(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
          deliver();
        },
        (err) => console.error('[reactions]', err)
      )
    );

    // Presence and floating reactions are time-windowed, so re-deliver on a timer
    // as well as on snapshot changes — otherwise a guest who closes their tab
    // lingers in the room list forever.
    const tick = setInterval(deliver, 10000);

    return () => {
      closed = true;
      clearInterval(tick);
      unsubs.forEach((u) => u());
    };
  },

  async setPlayback(id, patch) {
    await updateDoc(ROOM(id), {
      playback: { ...patch },
    });
  },

  async addTrack(id, track) {
    const me = await uid();
    const queueSnap = await new Promise((resolve) => {
      const unsub = onSnapshot(query(COL(id, 'queue'), orderBy('order', 'desc'), limit(1)), (s) => {
        unsub();
        resolve(s);
      });
    });
    const last = queueSnap.docs[0]?.data();
    const order = (last?.order ?? 0) + 1;
    await addDoc(COL(id, 'queue'), { ...track, order, addedBy: me, createdAt: Date.now() });
  },

  async removeTrack(id, trackId) {
    await deleteDoc(doc(fb().db, 'rooms', id, 'queue', trackId));
  },

  async addSuggestion(id, s) {
    await addDoc(COL(id, 'suggestions'), { ...s, createdAt: Date.now() });
  },

  async removeSuggestion(id, sid) {
    await deleteDoc(doc(fb().db, 'rooms', id, 'suggestions', sid));
  },

  async promoteSuggestion(id, sid) {
    const snap = await getDoc(doc(fb().db, 'rooms', id, 'suggestions', sid));
    if (!snap.exists()) return;
    const s = snap.data();
    await this.addTrack(id, {
      title: s.title,
      artist: s.artist,
      src: s.src,
      start: s.start || 0,
      end: s.end || 120,
      duration: s.duration || 0,
      provider: s.provider || 'file',
    });
    await deleteDoc(doc(fb().db, 'rooms', id, 'suggestions', sid));
  },

  async sendMessage(id, msg) {
    const me = await uid();
    await addDoc(COL(id, 'messages'), { ...msg, uid: me, createdAt: Date.now() });
  },

  async sendReaction(id, reaction) {
    const me = await uid();
    await addDoc(COL(id, 'reactions'), { ...reaction, uid: me, createdAt: Date.now() });
  },

  async heartbeat(id, name) {
    const me = await uid();
    await setDoc(
      doc(fb().db, 'rooms', id, 'members', me),
      { uid: me, name, lastSeen: Date.now() },
      { merge: true }
    );
  },

  uploadAudio(id, file, onProgress) {
    return new Promise(async (resolve, reject) => {
      try {
        const me = await uid();
        const safe = file.name.replace(/[^\w.\-]+/g, '_');
        const path = `rooms/${id}/audio/${me}-${Date.now()}-${safe}`;
        const task = uploadBytesResumable(ref(fb().storage, path), file, {
          contentType: file.type || 'audio/mpeg',
        });
        task.on(
          'state_changed',
          (snap) => {
            if (onProgress) {
              onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
            }
          },
          reject,
          async () => {
            const url = await getDownloadURL(task.snapshot.ref);
            resolve({ url, path, name: file.name });
          }
        );
      } catch (e) {
        reject(e);
      }
    });
  },
};
