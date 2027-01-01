// ─── PLAYER VIDEO ─────────────────────────────────────────────────────────────
// Optional camera video in place of the avatars. The server never sees or stores
// any video: it only decides who may take part and passes along the messages
// browsers need to connect. The video itself is encrypted between the players and
// travels through a relay (TURN), so nobody learns anyone else's internet address.
//
// Off unless accounts are on and the relay settings below exist.

const { randomUUID } = require('crypto');
const accounts = require('./accounts');

const KEY_ID = process.env.TURN_KEY_ID || '';
const API_TOKEN = process.env.TURN_API_TOKEN || '';
const enabled = Boolean(accounts.enabled && KEY_ID && API_TOKEN);

const PASS_SECONDS = 6 * 60 * 60;      // how long a relay pass works: longer than any game
const PASS_REUSE_MS = 60 * 60 * 1000;  // joining again within this reuses the same pass
const MAX_SIGNAL = 20_000;             // characters
const SIGNALS_PER_10S = 150;

// A short-lived pass for the relay. The API token itself never leaves the server.
async function relayServers(socket) {
  const old = socket.data.relay;
  if (old && Date.now() - old.at < PASS_REUSE_MS) return old.servers;
  const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(KEY_ID)}/credentials/generate-ice-servers`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl: PASS_SECONDS }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Relay refused (${res.status})`);
  const { iceServers } = await res.json();
  const servers = [iceServers].flat()
    // Browsers block port 53 and would wait for it
    .map(s => ({ ...s, urls: [s.urls].flat().filter(u => !/:53(\?|$)/.test(u)) }))
    .filter(s => s.urls.length && s.credential);
  if (!servers.length) throw new Error('Relay sent no servers');
  socket.data.relay = { at: Date.now(), servers };
  return servers;
}

// Who is taking part: { playerId: { session, camera } }. Everyone in the room gets
// this, so people who haven't joined can see that video is available.
const stateOf = room => Object.fromEntries(
  room.players.filter(p => p.video).map(p => [p.id, p.video]),
);
const share = (io, room) => io.to(room.code).emit('video:state', stateOf(room));

// Call when a seat is left, dropped, or its owner signs out
function leave(io, room, player) {
  if (!player?.video) return;
  player.video = null;
  if (room) share(io, room);
}

function attach(io, socket, { seatedPlayer, roomOf }) {
  socket.on('video:info', (_, callback) => callback?.({ ok: true, enabled }));

  // The person says they are an adult and accept the video rules
  socket.on('video:agree', async ({ adult, rules } = {}, callback) => {
    if (!enabled) return callback?.({ ok: false, error: 'Video is not set up yet' });
    if (!socket.data.accountId) return callback?.({ ok: false, error: 'Please sign in first' });
    if (adult !== true || rules !== true) return callback?.({ ok: false, error: 'Please confirm both' });
    const { accountId } = socket.data;
    try {
      const profile = await accounts.agreeToVideo(accountId);
      if (socket.data.accountId === accountId) socket.data.videoAgreed = Boolean(profile?.videoAgreed);
      callback?.(profile ? { ok: true, profile } : { ok: false, error: 'Please sign in again' });
    } catch (err) {
      console.error('video:agree error', err.message);
      callback?.({ ok: false, error: "Couldn't save that. Try again soon" });
    }
  });

  // Join to watch, and with `camera` to be seen. Each join is a new session, so
  // messages meant for an earlier connection can't reach this one.
  socket.on('video:join', async ({ camera } = {}, callback) => {
    if (!enabled) return callback?.({ ok: false, error: 'Video is not set up yet' });
    await socket.data.signingIn;
    const allowed = () => socket.data.accountId && socket.data.videoAgreed;
    if (!allowed()) return callback?.({ ok: false, error: 'Please accept the video rules first' });
    if (!seatedPlayer(socket)) return callback?.({ ok: false, error: 'Not in a room' });
    try {
      const servers = await relayServers(socket);
      // Things may have changed while waiting for the relay
      const player = seatedPlayer(socket);
      if (!player || !allowed()) return callback?.({ ok: false, error: 'Not in a room' });
      player.video = { session: randomUUID(), camera: camera === true };
      const room = roomOf(socket);
      callback?.({ ok: true, servers, session: player.video.session, state: stateOf(room) });
      share(io, room);
    } catch (err) {
      console.error('video:join error', err.message);
      callback?.({ ok: false, error: "Video isn't available right now" });
    }
  });

  socket.on('video:camera', ({ on } = {}, callback) => {
    const player = seatedPlayer(socket);
    if (!player?.video) return callback?.({ ok: false, error: 'Not on video' });
    player.video = { ...player.video, camera: on === true };
    share(io, roomOf(socket));
    callback?.({ ok: true });
  });

  socket.on('video:leave', (_, callback) => {
    leave(io, roomOf(socket), seatedPlayer(socket));
    callback?.({ ok: true });
  });

  // Connection messages between two players who have both joined
  socket.on('video:signal', ({ to, session, data } = {}) => {
    const player = seatedPlayer(socket);
    const other = player?.video && roomOf(socket).players.find(p => p.id === to);
    if (!other || other === player || !other.connected || other.video?.session !== session) return;
    const now = Date.now();
    const recent = socket.data.signals;
    if (!recent || now - recent.since > 10_000) socket.data.signals = { since: now, count: 1 };
    else if (++recent.count > SIGNALS_PER_10S) return;
    if (!data || typeof data !== 'object' || JSON.stringify(data).length > MAX_SIGNAL) return;
    io.sockets.sockets.get(other.socketId)?.emit('video:signal', { from: player.id, session: player.video.session, data });
  });
}

module.exports = { enabled, attach, leave, stateOf };
