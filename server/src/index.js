const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const { pickAutoMove } = require('./engine');
const accounts = require('./accounts');
const video = require('./video');
const {
  createRoom, joinRoom, rejoinRoom, setReady, setTeam, setMode, addChat,
  startGame, playTile, passTurn, applyRoundScore, startNextRound,
  markAway, passHost, removePlayer, deleteRoom, getRoom, sanitizeForPlayer,
} = require('./rooms');

const TARGETS = [50, 100, 150, 200];
const EMOTES = ['up', 'down', 'laugh', 'cry']; // match client/src/game/emotes.js
const EMOTE_COOLDOWN_MS = 1200;
const CHAT_COOLDOWN_MS = 500;

// ── AWAY PLAYERS ──────────────────────────────────────────────────────────────
const AWAY_GRACE_MS = Number(process.env.AWAY_GRACE_MS) || 30_000;    // in a game: then the server plays for them
const LOBBY_GRACE_MS = Number(process.env.LOBBY_GRACE_MS) || 120_000; // in a lobby: then their seat is freed
const EMPTY_ROOM_MS = Number(process.env.EMPTY_ROOM_MS) || 600_000;   // nobody connected: then the room closes
const AUTO_MOVE_MS = 1500; // pause before each automatic move, so it can be seen
const OPENING_MOVE_MS = 6000; // the first one waits for the shuffle to finish (client/src/game/shuffle.js)

const app = express();
const server = http.createServer(app);

// ── CORS ORIGIN CHECK ─────────────────────────────────────────────────────────
// Accepts: localhost dev, any vercel.app preview, and the CLIENT_URL env var
function isAllowedOrigin(origin) {
  if (!origin) return true; // same-origin / server-to-server
  if (origin.includes('localhost') || origin.includes('127.0.0.1')) return true;
  if (origin.endsWith('.vercel.app')) return true;
  const clientUrl = process.env.CLIENT_URL || '';
  if (clientUrl && origin === clientUrl) return true;
  return false;
}

const corsOptions = {
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin)) {
      callback(null, true);
    } else {
      console.warn(`[CORS] Blocked origin: ${origin}`);
      callback(new Error(`CORS blocked: ${origin}`));
    }
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  credentials: true,
};

const io = new Server(server, {
  cors: corsOptions,
  transports: ['polling', 'websocket'],
  // Notice a dropped phone within about 25 seconds
  pingInterval: 10_000,
  pingTimeout: 15_000,
});

app.use(cors(corsOptions));
app.use(express.json());

// ── HEALTH CHECK ──────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/', (req, res) => {
  res.json({ service: 'Dominó server', status: 'running' });
});

// ── SOCKET EVENTS ─────────────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`[+] Connected: ${socket.id} from ${socket.handshake.headers.origin || 'unknown'}`);

  // ── ACCOUNT ──
  socket.on('account:signIn', async ({ accessToken } = {}, callback) => {
    if (!accounts.enabled) return callback?.({ ok: false, error: 'Accounts are not set up yet' });
    try {
      const signingIn = accounts.signIn(accessToken);
      socket.data.signingIn = signingIn.catch(() => {}); // video waits for this after a reconnect
      const profile = await signingIn;
      if (!profile) return callback?.({ ok: false, error: 'Please sign in again' });
      // Someone else's permission doesn't carry over
      if (socket.data.accountId !== profile.id) video.leave(io, getRoom(socket.data.roomCode), seatedPlayer(socket));
      socket.data.accountId = profile.id;
      socket.data.videoAgreed = profile.videoAgreed;
      const player = seatedPlayer(socket);
      if (player) player.accountId = profile.id;
      callback?.({ ok: true, profile });
    } catch (err) {
      console.error('account:signIn error', err.message);
      callback?.({ ok: false, error: "Couldn't load your account. Try again soon" });
    }
  });

  socket.on('account:signOut', () => {
    socket.data.accountId = null;
    socket.data.videoAgreed = false;
    const player = seatedPlayer(socket);
    if (player) player.accountId = null;
    video.leave(io, getRoom(socket.data.roomCode), player);
  });

  video.attach(io, socket, { seatedPlayer, roomOf: s => getRoom(s.data.roomCode) });

  socket.on('account:rename', async ({ name } = {}, callback) => {
    if (!socket.data.accountId) return callback?.({ ok: false, error: 'Please sign in first' });
    try {
      const profile = await accounts.rename(socket.data.accountId, name);
      callback?.(profile ? { ok: true, profile } : { ok: false, error: 'Enter a name' });
    } catch (err) {
      console.error('account:rename error', err.message);
      callback?.({ ok: false, error: "Couldn't save your name. Try again soon" });
    }
  });

  socket.on('room:create', ({ name, mode, target }, callback) => {
    try {
      leaveRoom(socket);
      const { room, player } = createRoom({
        socketId: socket.id,
        hostName: name || 'Player',
        mode: mode || 'teams',
        target: TARGETS.includes(target) ? target : 100,
      });
      seatSocket(socket, room, player);
      console.log(`[Room] Created ${room.code}`);
      callback({ ok: true, playerId: player.id, token: player.token, room: sanitizeForPlayer(room, player.id) });
    } catch (err) {
      console.error('room:create error', err);
      callback({ ok: false, error: err.message });
    }
  });

  socket.on('room:join', ({ code, name }, callback) => {
    try {
      const result = joinRoom({ code: code?.toUpperCase(), socketId: socket.id, playerName: name || 'Player' });
      if (result.error) return callback({ ok: false, error: result.error });
      const { room, player } = result;
      leaveRoom(socket);
      seatSocket(socket, room, player);
      broadcast(room, 'lobby:updated');
      callback({ ok: true, playerId: player.id, token: player.token, room: sanitizeForPlayer(room, player.id) });
    } catch (err) {
      console.error('room:join error', err);
      callback({ ok: false, error: err.message });
    }
  });

  // Take a seat back after a dropped connection, a page reload or a locked phone
  socket.on('room:rejoin', ({ code, token } = {}, callback) => {
    const result = rejoinRoom({ code, token, socketId: socket.id });
    if (result.error) return callback?.({ ok: false, gone: true, error: result.error });
    const { room, player, wasAway, oldSocketId } = result;

    const old = oldSocketId !== socket.id && io.sockets.sockets.get(oldSocketId);
    if (old) {
      // The newest connection wins; make the old one let go of the seat
      old.leave(room.code);
      clearSeat(old);
      old.emit('session:replaced');
    }
    if (socket.data.playerId !== player.id) leaveRoom(socket);
    seatSocket(socket, room, player);
    callback?.({ ok: true, playerId: player.id, room: sanitizeForPlayer(room, player.id) });
    if (wasAway) broadcast(room, 'player:rejoined', { playerId: player.id, playerName: player.name });
    checkAway(room.code);
  });

  socket.on('lobby:ready', ({ ready }, callback) => {
    const code = socket.data.roomCode;
    if (!code) return callback?.({ ok: false, error: 'Not in a room' });
    const result = setReady({ code, playerId: socket.data.playerId, ready });
    if (result.error) return callback?.({ ok: false, error: result.error });
    broadcast(result.room, 'lobby:updated');
    callback?.({ ok: true });
  });

  socket.on('lobby:setTeam', ({ team }, callback) => {
    const code = socket.data.roomCode;
    if (!code) return callback?.({ ok: false, error: 'Not in a room' });
    const result = setTeam({ code, playerId: socket.data.playerId, team });
    if (result.error) return callback?.({ ok: false, error: result.error });
    broadcast(result.room, 'lobby:updated');
    callback?.({ ok: true });
  });

  socket.on('lobby:setMode', ({ mode }, callback) => {
    const code = socket.data.roomCode;
    if (!code) return callback?.({ ok: false, error: 'Not in a room' });
    const result = setMode({ code, playerId: socket.data.playerId, mode });
    if (result.error) return callback?.({ ok: false, error: result.error });
    broadcast(result.room, 'lobby:updated');
    callback?.({ ok: true });
  });

  socket.on('lobby:chat', ({ message } = {}, callback) => {
    const code = socket.data.roomCode;
    if (!code) return callback?.({ ok: false, error: 'Not in a room' });
    const now = Date.now();
    if (now - (socket.data.lastChatAt || 0) < CHAT_COOLDOWN_MS) return callback?.({ ok: false, error: 'Slow down a little' });
    socket.data.lastChatAt = now;
    const result = addChat({ code, playerId: socket.data.playerId, message });
    if (result.error) return callback?.({ ok: false, error: result.error });
    io.to(code).emit('chat:message', result.msg);
    callback?.({ ok: true });
  });

  socket.on('game:start', (_, callback) => {
    const code = socket.data.roomCode;
    if (!code) return callback?.({ ok: false, error: 'Not in a room' });
    const result = startGame(code, socket.data.playerId);
    if (result.error) return callback?.({ ok: false, error: result.error });
    broadcast(result.room, 'game:started');
    checkAway(code);
    console.log(`[Game] Started in room ${code}`);
    callback?.({ ok: true });
  });

  socket.on('game:playTile', ({ tile, side }, callback) => {
    const code = socket.data.roomCode;
    if (!code) return callback?.({ ok: false, error: 'Not in a room' });
    const result = playTile({ code, playerId: socket.data.playerId, tile, side });
    if (result.error) return callback?.({ ok: false, error: result.error });
    finishMove(code, result);
    callback?.({ ok: true });
  });

  socket.on('game:pass', (_, callback) => {
    const code = socket.data.roomCode;
    if (!code) return callback?.({ ok: false, error: 'Not in a room' });
    const result = passTurn({ code, playerId: socket.data.playerId });
    if (result.error) return callback?.({ ok: false, error: result.error });
    finishMove(code, result);
    callback?.({ ok: true });
  });

  socket.on('game:emote', ({ emote } = {}, callback) => {
    const { roomCode: code, playerId } = socket.data;
    if (!code) return callback?.({ ok: false, error: 'Not in a room' });
    if (!EMOTES.includes(emote)) return callback?.({ ok: false, error: 'Unknown reaction' });
    const now = Date.now();
    if (now - (socket.data.lastEmoteAt || 0) < EMOTE_COOLDOWN_MS) return callback?.({ ok: false, error: 'Too fast' });
    socket.data.lastEmoteAt = now;
    io.to(code).emit('game:emote', { playerId, emote });
    callback?.({ ok: true });
  });

  socket.on('game:nextRound', (_, callback) => {
    const code = socket.data.roomCode;
    if (!code) return callback?.({ ok: false, error: 'Not in a room' });
    const room = getRoom(code);
    if (!room || room.hostId !== socket.data.playerId) return callback?.({ ok: false, error: 'Only host can advance round' });
    const result = startNextRound(code);
    if (result.error) return callback?.({ ok: false, error: result.error });
    broadcast(result.room, 'game:roundStarted');
    checkAway(code);
    callback?.({ ok: true });
  });

  socket.on('room:leave', (_, callback) => {
    leaveRoom(socket);
    callback?.({ ok: true });
  });

  socket.on('disconnect', () => {
    console.log(`[-] Disconnected: ${socket.id}`);
    dropSeat(socket, false);
  });
});

// ── ROOM HELPERS ──────────────────────────────────────────────────────────────
function seatSocket(socket, room, player) {
  socket.join(room.code);
  socket.data.roomCode = room.code;
  socket.data.playerId = player.id;
  if (socket.data.accountId) player.accountId = socket.data.accountId;
  // A new connection starts with video off
  player.video = null;
  if (video.enabled) io.to(room.code).emit('video:state', video.stateOf(room));
}

// Forget the seat but not who is signed in
function clearSeat(socket) {
  socket.data.roomCode = null;
  socket.data.playerId = null;
}

function seatedPlayer(socket) {
  return getRoom(socket.data.roomCode)?.players.find(p => p.id === socket.data.playerId);
}

// Save the finished game for everyone who is signed in and didn't quit.
// Never holds up the game: if the database is down, play carries on.
async function rewardPlayers(room, winTeam) {
  if (!accounts.enabled) return;
  const { gameId, mode } = room;
  const seats = room.players.filter(p => p.accountId && !p.left);
  for (const player of seats) {
    // One account in several seats would be playing against itself
    if (seats.filter(p => p.accountId === player.accountId).length > 1) continue;
    try {
      const saved = await accounts.recordGame({
        gameId, playerId: player.accountId, won: player.team === winTeam, mode,
      });
      if (saved) io.sockets.sockets.get(player.socketId)?.emit('account:updated', saved);
    } catch (err) {
      console.error('[Accounts] Could not save game:', err.message);
    }
  }
}

// Send everyone in the room their own view of it. With `extra`, the room is
// nested as { ...extra, room }.
function broadcast(room, event, extra) {
  room.players.forEach(player => {
    const view = sanitizeForPlayer(room, player.id);
    io.sockets.sockets.get(player.socketId)?.emit(event, extra ? { ...extra, room: view } : view);
  });
}

// Shared by real and automatic moves
function finishMove(code, result) {
  const { room } = result;
  // Always send the move itself, so everyone sees the piece that ends a round
  broadcast(room, 'game:stateUpdate');
  if (result.roundOver) {
    const { gameWon } = applyRoundScore(code, result.result);
    const summary = {
      scores: room.game.scores,
      hands: room.game.hands, // the round is over, so everyone shows their tiles
      result: result.result,
      capicu: result.capicu || false,
      blocked: result.blocked || false,
    };
    // Kept so a player who reconnects now still gets the result screen
    room.game.summary = { ...summary, gameWon };
    io.to(code).emit(gameWon ? 'game:over' : 'game:roundOver', summary);
    if (gameWon) rewardPlayers(room, result.result.winTeam);
  }
  checkAway(code);
}

function leaveRoom(socket) {
  dropSeat(socket, true);
}

function dropSeat(socket, left) {
  const { roomCode: code, playerId } = socket.data;
  if (!code) return;
  clearSeat(socket);
  socket.leave(code);
  const result = markAway({ code, playerId, left });
  if (!result) return;
  const { room, player } = result;
  video.leave(io, room, player);
  // Leaving on purpose takes effect at once; a dropped connection gets a grace period
  if (left && room.phase === 'lobby') removePlayer(room, playerId);
  else if (left && room.hostId === playerId) passHost(room);
  broadcast(room, 'player:left', { playerId, playerName: player.name, away: !left });
  checkAway(code);
}

// ── AWAY CLOCK ────────────────────────────────────────────────────────────────
// One timer per room. Each check does whatever is due for players who are away,
// then sleeps until the next thing is.
const awayTimers = new Map();

function checkAway(code) {
  clearTimeout(awayTimers.get(code));
  awayTimers.delete(code);
  const room = getRoom(code);
  if (!room) return;

  const wait = runAway(room, Date.now());
  if (wait === null || !getRoom(code)) return;
  awayTimers.set(code, setTimeout(() => {
    try { checkAway(code); } catch (err) { console.error('checkAway error', err); }
  }, Math.max(wait, 50)));
}

// → ms until the next check, or null when nothing is pending
function runAway(room, now) {
  if (!room.players.some(p => p.connected)) {
    const due = Math.max(...room.players.map(p => p.awaySince)) + EMPTY_ROOM_MS;
    // Someone who left for good can't come back
    if (now >= due || room.players.every(p => p.left)) { deleteRoom(room.code); return null; }
    return due - now;
  }

  const inLobby = room.phase === 'lobby';
  const dueAt = p => (p.left ? p.awaySince : p.awaySince + (inLobby ? LOBBY_GRACE_MS : AWAY_GRACE_MS));
  let next = Infinity;
  let changed = false;
  for (const p of room.players.filter(p => !p.connected)) {
    if (now < dueAt(p)) next = Math.min(next, dueAt(p));
    else if (inLobby) { removePlayer(room, p.id); changed = true; }
    else if (room.hostId === p.id) changed = passHost(room) || changed;
  }
  if (changed) broadcast(room, 'lobby:updated');

  const { game } = room;
  const current = game && !game.roundOver && room.players.find(p => p.id === game.currentPlayerId);
  if (current && !current.connected) {
    const due = Math.max(dueAt(current), game.turnAt + (game.chain.length ? AUTO_MOVE_MS : OPENING_MOVE_MS));
    if (now >= due) {
      const move = pickAutoMove(game.hands[current.id], game.chain);
      const ref = { code: room.code, playerId: current.id };
      finishMove(room.code, move ? playTile({ ...ref, ...move }) : passTurn(ref));
      return null; // finishMove has already set the next check
    }
    next = Math.min(next, due);
  }
  return next === Infinity ? null : next - now;
}

// ── START ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`\n🁣  Dominó server running on port ${PORT}`);
  console.log(`   Accepting origins: *.vercel.app + ${process.env.CLIENT_URL || 'localhost'}\n`);
});
