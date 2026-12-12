'use client';

/**
 * Offline "demo" backend.
 *
 * It mirrors the Firebase backend's interface exactly, but keeps state in
 * localStorage and syncs across browser tabs with BroadcastChannel. That means
 * you can open two tabs side by side and watch them stay in sync, with no
 * accounts and no setup. Real listening parties should use Firebase mode.
 */

const KEY = 'lr_demo_state_v1';
const CHANNEL = 'lr_demo_bus_v1';
const UID_KEY = 'lr_uid_v1';

export function getUid() {
  if (typeof window === 'undefined') return 'server';
  let uid = localStorage.getItem(UID_KEY);
  if (!uid) {
    uid = 'u_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(UID_KEY, uid);
  }
  return uid;
}

function emptyState() {
  return { rooms: {} };
}

let state = null;
let channel = null;
const listeners = new Set();

function load() {
  if (state) return state;
  try {
    state = JSON.parse(localStorage.getItem(KEY) || '') || emptyState();
  } catch {
    state = emptyState();
  }
  if (!state.rooms) state.rooms = {};
  return state;
}

function persist(broadcast = true) {
  localStorage.setItem(KEY, JSON.stringify(state));
  if (broadcast && channel) channel.postMessage({ t: 'sync', at: Date.now() });
  emit();
}

function emit() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* noop */
    }
  });
}

function ensureChannel() {
  if (typeof window === 'undefined' || channel) return;
  load();
  channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (ev) => {
    if (ev.data?.t === 'sync') {
      try {
        state = JSON.parse(localStorage.getItem(KEY) || '') || emptyState();
      } catch {
        state = emptyState();
      }
      emit();
    }
  };
  window.addEventListener('storage', (ev) => {
    if (ev.key === KEY) {
      try {
        state = JSON.parse(ev.newValue || '') || emptyState();
      } catch {
        state = emptyState();
      }
      emit();
    }
  });
}

function room(id) {
  load();
  if (!state.rooms[id]) throw new Error('Room not found');
  return state.rooms[id];
}

function mutate(id, fn) {
  load();
  const r = state.rooms[id];
  if (!r) return;
  fn(r);
  persist();
}

export const demoBackend = {
  mode: 'demo',
  uid: () => getUid(),

  async createRoom({ name, hostName }) {
    ensureChannel();
    const id = Math.random().toString(36).slice(2, 8).toUpperCase();
    const uid = getUid();
    load();
    state.rooms[id] = {
      room: {
        id,
        name,
        hostUid: uid,
        hostName,
        createdAt: Date.now(),
        playback: {
          trackId: null,
          isPlaying: false,
          startAtMs: null,
          positionAtStart: 0,
          autoAdvance: true,
        },
      },
      queue: {},
      suggestions: {},
      members: {},
      messages: {},
      reactions: {},
      seq: 1,
    };
    persist();
    return id;
  },

  async roomExists(id) {
    ensureChannel();
    load();
    return Boolean(state.rooms[(id || '').toUpperCase()]);
  },

  async join(id, name) {
    ensureChannel();
    const uid = getUid();
    mutate(id, (r) => {
      r.members[uid] = { uid, name, joinedAt: r.members[uid]?.joinedAt || Date.now(), lastSeen: Date.now() };
    });
    return uid;
  },

  async leave(id) {
    const uid = getUid();
    mutate(id, (r) => {
      if (r.members[uid]) r.members[uid].lastSeen = 0;
    });
  },

  subscribe(id, cb, meta) {
    ensureChannel();
    load();
    const build = () => {
      const r = state.rooms[id];
      if (!r) {
        cb(null);
        return;
      }
      const now = Date.now();
      const queue = Object.values(r.queue).sort((a, b) => a.order - b.order);
      const suggestions = Object.values(r.suggestions).sort((a, b) => b.createdAt - a.createdAt);
      const members = Object.values(r.members).filter((m) => now - m.lastSeen < 45000);
      const messages = Object.values(r.messages).sort((a, b) => a.createdAt - b.createdAt).slice(-120);
      const reactions = Object.values(r.reactions).filter((x) => now - x.createdAt < 6000);
      cb({ room: r.room, queue, suggestions, members, messages, reactions, me: getUid(), mode: 'demo' });
    };
    build();
    listeners.add(build);
    const iv = setInterval(build, 2000); // keeps presence + reaction windows fresh
    return () => {
      listeners.delete(build);
      clearInterval(iv);
    };
  },

  async setPlayback(id, patch) {
    mutate(id, (r) => {
      r.room.playback = { ...r.room.playback, ...patch };
    });
  },

  async addTrack(id, track) {
    mutate(id, (r) => {
      const n = r.seq++;
      r.queue[n] = { ...track, id: 't' + n, order: n, createdAt: Date.now() };
    });
  },

  async removeTrack(id, trackId) {
    mutate(id, (r) => {
      delete r.queue[trackId];
    });
  },

  async addSuggestion(id, s) {
    mutate(id, (r) => {
      const n = r.seq++;
      r.suggestions[n] = { ...s, id: 's' + n, createdAt: Date.now() };
    });
  },

  async removeSuggestion(id, sid) {
    mutate(id, (r) => {
      delete r.suggestions[sid];
    });
  },

  async promoteSuggestion(id, sid) {
    mutate(id, (r) => {
      const s = r.suggestions[sid];
      if (!s) return;
      delete r.suggestions[sid];
      const n = r.seq++;
      r.queue[n] = { ...s, id: 't' + n, order: n, createdAt: Date.now() };
    });
  },

  async sendMessage(id, msg) {
    mutate(id, (r) => {
      const n = r.seq++;
      r.messages[n] = { ...msg, id: 'm' + n, createdAt: Date.now() };
    });
  },

  async sendReaction(id, reaction) {
    mutate(id, (r) => {
      const n = r.seq++;
      r.reactions[n] = { ...reaction, id: 'x' + n, createdAt: Date.now() };
      // keep the collection from growing forever
      const keys = Object.keys(r.reactions);
      if (keys.length > 40) {
        keys.slice(0, keys.length - 40).forEach((k) => delete r.reactions[k]);
      }
    });
  },

  async heartbeat(id, name) {
    const uid = getUid();
    mutate(id, (r) => {
      if (!r.members[uid]) r.members[uid] = { uid, name, joinedAt: Date.now(), lastSeen: Date.now() };
      else {
        r.members[uid].lastSeen = Date.now();
        r.members[uid].name = name;
      }
    });
  },

  /**
   * Demo mode has no server, so the file goes into IndexedDB. That keeps it
   * available to every tab in this browser (and after a refresh), which is
   * exactly enough to rehearse a listening party on one machine.
   */
  async uploadAudio(idOrFile, maybeFile, onProgress) {
    const file = maybeFile instanceof Blob ? maybeFile : idOrFile;
    const key = `demo-${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
    const { saveAudio } = await import('./idbAudio');
    await saveAudio(key, file);
    if (onProgress) onProgress(100);
    return { url: `idb:${key}`, localOnly: true, name: file.name };
  },
};
