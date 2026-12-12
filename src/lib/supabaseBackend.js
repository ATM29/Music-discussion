'use client';

import { sb, isSupabaseConfigured } from './supabaseClient';
import { getUid } from './demo';

/**
 * Supabase backend. Mirrors the interface of the Firebase and demo backends, so
 * nothing in the UI has to know which one is live.
 *
 *   jam_rooms        one row per room (playback lives in a jsonb column)
 *   jam_tracks       the queue, ordered by sort_order
 *   jam_suggestions  guest requests awaiting host approval
 *   jam_messages     room chat
 *   jam_reactions    time-windowed floating emoji
 *   jam_members      presence, refreshed by heartbeat
 *   storage: jam-audio bucket
 */

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const DEFAULT_PLAYBACK = {
  trackId: null,
  isPlaying: false,
  startAtMs: null,
  positionAtStart: 0,
  autoAdvance: true,
};

const ts = (v) => (v ? new Date(v).getTime() : 0);

const toTrack = (r) => ({
  id: r.id,
  title: r.title,
  artist: r.artist,
  src: r.src,
  youtubeId: r.youtube_id,
  provider: r.provider,
  start: Number(r.start_s) || 0,
  end: Number(r.end_s) || 0,
  duration: Number(r.duration_s) || 0,
  order: Number(r.sort_order) || 0,
  addedBy: r.added_by,
  addedByName: r.added_by_name,
  spotifyId: r.spotify_id,
  spotifyKind: r.spotify_kind,
  externalUrl: r.external_url,
  artwork: r.artwork,
  providerName: r.provider_name,
  createdAt: ts(r.created_at),
});

function fail(res, what) {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

export const supabaseBackend = {
  mode: 'supabase',
  uid: async () => getUid(),

  async createRoom({ name, hostName }) {
    const client = sb();
    const uid = getUid();
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = Array.from(
        { length: 6 },
        () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
      ).join('');
      const res = await client
        .from('jam_rooms')
        .insert({ id: code, name, host_uid: uid, host_name: hostName, playback: DEFAULT_PLAYBACK })
        .select('id');
      if (!res.error) return code;
      // 23505 = unique violation, i.e. the code is taken; try another one
      if (res.error.code !== '23505') throw new Error(res.error.message);
    }
    throw new Error('Could not allocate a room code, please try again.');
  },

  async roomExists(id) {
    if (!isSupabaseConfigured || !id) return false;
    const { data } = await sb().from('jam_rooms').select('id').eq('id', id.toUpperCase()).maybeSingle();
    return Boolean(data);
  },

  async join(id, name) {
    const uid = getUid();
    await sb()
      .from('jam_members')
      .upsert(
        { room_id: id, uid, name, last_seen: new Date().toISOString() },
        { onConflict: 'room_id,uid' }
      );
    return uid;
  },

  async leave(id) {
    const uid = getUid();
    await sb()
      .from('jam_members')
      .update({ last_seen: new Date(0).toISOString() })
      .eq('room_id', id)
      .eq('uid', uid);
  },

  subscribe(id, cb) {
    const client = sb();
    const me = getUid();
    const parts = {
      room: null,
      queue: [],
      suggestions: [],
      members: [],
      messages: [],
      reactions: [],
    };
    let closed = false;
    let roomChecked = false; // do not report "gone" before the first fetch lands

    const deliver = () => {
      if (closed) return;
      if (!parts.room) {
        if (roomChecked) cb(null); // genuinely missing
        return;
      }
      const now = Date.now();
      cb({
        room: parts.room,
        queue: parts.queue,
        suggestions: parts.suggestions,
        members: parts.members.filter((m) => now - m.lastSeen < 45000),
        messages: parts.messages.slice(-120),
        reactions: parts.reactions.filter((x) => now - x.createdAt < 6000),
        me,
        mode: 'supabase',
      });
    };

    const loadRoom = async () => {
      const { data, error } = await client.from('jam_rooms').select('*').eq('id', id).maybeSingle();
      roomChecked = true;
      if (error || !data) {
        parts.room = null;
        cb(null);
        return;
      }
      parts.room = {
        id: data.id,
        name: data.name,
        hostUid: data.host_uid,
        hostName: data.host_name,
        createdAt: ts(data.created_at),
        playback: data.playback || DEFAULT_PLAYBACK,
      };
      deliver();
    };

    const loadQueue = async () => {
      const { data } = await client
        .from('jam_tracks')
        .select('*')
        .eq('room_id', id)
        .order('sort_order', { ascending: true });
      parts.queue = (data || []).map(toTrack);
      deliver();
    };

    const loadSuggestions = async () => {
      const { data } = await client
        .from('jam_suggestions')
        .select('*')
        .eq('room_id', id)
        .order('created_at', { ascending: false })
        .limit(50);
      parts.suggestions = (data || []).map((r) => ({
        id: r.id,
        title: r.title,
        artist: r.artist,
        src: r.src,
        provider: r.provider,
        suggestedBy: r.suggested_by,
        createdAt: ts(r.created_at),
      }));
      deliver();
    };

    const loadMessages = async () => {
      const { data } = await client
        .from('jam_messages')
        .select('*')
        .eq('room_id', id)
        .order('created_at', { ascending: true })
        .limit(150);
      parts.messages = (data || []).map((r) => ({
        id: r.id,
        uid: r.uid,
        name: r.name,
        text: r.text,
        createdAt: ts(r.created_at),
      }));
      deliver();
    };

    const loadMembers = async () => {
      const { data } = await client.from('jam_members').select('*').eq('room_id', id);
      parts.members = (data || []).map((r) => ({
        uid: r.uid,
        name: r.name,
        joinedAt: ts(r.joined_at),
        lastSeen: ts(r.last_seen),
      }));
      deliver();
    };

    const loadReactions = async () => {
      const { data } = await client
        .from('jam_reactions')
        .select('*')
        .eq('room_id', id)
        .order('created_at', { ascending: false })
        .limit(20);
      parts.reactions = (data || []).map((r) => ({
        id: r.id,
        emoji: r.emoji,
        uid: r.uid,
        createdAt: ts(r.created_at),
      }));
      deliver();
    };

    loadRoom();
    loadQueue();
    loadSuggestions();
    loadMessages();
    loadMembers();
    loadReactions();

    // Realtime: a change anywhere in this room triggers a reload of just that slice.
    // Reloading the affected table keeps ordering and derived fields consistent.
    const channel = client
      .channel(`jam:${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jam_rooms', filter: `id=eq.${id}` }, loadRoom)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jam_tracks', filter: `room_id=eq.${id}` }, loadQueue)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jam_suggestions', filter: `room_id=eq.${id}` }, loadSuggestions)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jam_messages', filter: `room_id=eq.${id}` }, loadMessages)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jam_members', filter: `room_id=eq.${id}` }, loadMembers)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jam_reactions', filter: `room_id=eq.${id}` }, loadReactions)
      .subscribe();

    // Presence and reactions are time-windowed, so re-derive them on a timer too.
    const tick = setInterval(() => {
      loadMembers();
      loadReactions();
    }, 12000);

    return () => {
      closed = true;
      clearInterval(tick);
      client.removeChannel(channel);
    };
  },

  async setPlayback(id, patch) {
    fail(
      await sb()
        .from('jam_rooms')
        .update({ playback: patch, updated_at: new Date().toISOString() })
        .eq('id', id),
      'playback'
    );
  },

  async addTrack(id, track) {
    const client = sb();
    const { data: last } = await client
      .from('jam_tracks')
      .select('sort_order')
      .eq('room_id', id)
      .order('sort_order', { ascending: false })
      .limit(1)
      .maybeSingle();
    fail(
      await client.from('jam_tracks').insert({
        room_id: id,
        title: track.title || '',
        artist: track.artist || '',
        src: track.src || '',
        youtube_id: track.youtubeId || null,
        provider: track.provider || 'file',
        start_s: track.start || 0,
        end_s: track.end || 0,
        duration_s: track.duration || 0,
        sort_order: (Number(last?.sort_order) || 0) + 1,
        added_by: track.addedBy || getUid(),
        added_by_name: track.addedByName || '',
        spotify_id: track.spotifyId || null,
        spotify_kind: track.spotifyKind || null,
        external_url: track.externalUrl || null,
        artwork: track.artwork || null,
        provider_name: track.providerName || null,
      }),
      'add track'
    );
  },

  async removeTrack(id, trackId) {
    await sb().from('jam_tracks').delete().eq('room_id', id).eq('id', trackId);
  },

  async addSuggestion(id, s) {
    fail(
      await sb().from('jam_suggestions').insert({
        room_id: id,
        title: s.title || '',
        artist: s.artist || '',
        src: s.src || '',
        provider: s.provider || 'file',
        suggested_by: s.suggestedBy || '',
      }),
      'request'
    );
  },

  async removeSuggestion(id, sid) {
    await sb().from('jam_suggestions').delete().eq('room_id', id).eq('id', sid);
  },

  async promoteSuggestion(id, sid) {
    const { data } = await sb().from('jam_suggestions').select('*').eq('id', sid).maybeSingle();
    if (!data) return;
    await this.addTrack(id, {
      title: data.title,
      artist: data.artist,
      src: data.src,
      provider: data.provider,
      start: 0,
      end: 120,
      duration: 0,
      addedByName: data.suggested_by,
    });
    await sb().from('jam_suggestions').delete().eq('id', sid);
  },

  async sendMessage(id, msg) {
    fail(
      await sb().from('jam_messages').insert({
        room_id: id,
        uid: getUid(),
        name: msg.name || 'guest',
        text: msg.text,
      }),
      'message'
    );
  },

  async sendReaction(id, reaction) {
    await sb().from('jam_reactions').insert({
      room_id: id,
      uid: getUid(),
      emoji: reaction.emoji,
    });
  },

  async heartbeat(id, name) {
    await sb()
      .from('jam_members')
      .upsert(
        { room_id: id, uid: getUid(), name, last_seen: new Date().toISOString() },
        { onConflict: 'room_id,uid' }
      );
  },

  uploadAudio(id, file, onProgress) {
    return new Promise((resolve, reject) => {
      const client = sb();
      const safe = file.name.replace(/[^\w.\-]+/g, '_');
      const path = `${id}/${Date.now()}-${safe}`;
      const sizeMb = Math.max(1, Math.round(file.size / 1024 / 1024));
      if (onProgress) onProgress(5);

      // supabase-js has no upload progress event, so we animate progress over the
      // expected duration of the transfer rather than pretending it is exact.
      const estimate = Math.min(90000, Math.max(2500, sizeMb * 1800));
      let pct = 5;
      const timer = setInterval(() => {
        pct = Math.min(92, pct + Math.max(1, Math.round((92 - pct) / 6)));
        if (onProgress) onProgress(pct);
      }, Math.max(180, Math.round(estimate / 12)));

      client.storage
        .from('jam-audio')
        .upload(path, file, { contentType: file.type || 'audio/mpeg', upsert: false })
        .then(({ error }) => {
          clearInterval(timer);
          if (error) return reject(new Error(error.message));
          const { data } = client.storage.from('jam-audio').getPublicUrl(path);
          if (onProgress) onProgress(100);
          resolve({ url: data.publicUrl, path, name: file.name });
        })
        .catch((e) => {
          clearInterval(timer);
          reject(e);
        });
    });
  },
};
