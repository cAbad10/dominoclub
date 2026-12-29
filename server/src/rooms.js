const { v4: uuidv4 } = require('uuid');
const {
  deal,
  findFirstPlayer,
  getChainEnds,
  canPlayTile,
  buildChainEntry,
  isCapicu,
  calcRoundScore,
} = require('./engine');

// In-memory store: roomCode -> room object
const rooms = new Map();

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

// A seat belongs to a player, not to a connection: `id` is public and stays the
// same across reconnects, `token` is the secret that lets them take it back.
function newPlayer({ socketId, name, team }) {
  return {
    id: uuidv4(), token: uuidv4(), socketId, name, team,
    ready: false, connected: true, left: false, awaySince: null, accountId: null,
  };
}

function createRoom({ socketId, hostName, mode, target }) {
  const host = newPlayer({ socketId, name: hostName, team: 1 });
  let code;
  do { code = generateCode(); } while (rooms.has(code));

  const room = {
    code,
    mode,         // 'teams' | 'ffa' (singles)
    target,       // points to win
    hostId: host.id,
    phase: 'lobby', // 'lobby' | 'playing'
    players: [host],
    game: null,
    chat: [{ system: true, text: `Room ${code} created` }],
    createdAt: Date.now(),
  };

  rooms.set(code, room);
  return { room, player: host };
}

function joinRoom({ code, socketId, playerName }) {
  const room = rooms.get(code);
  if (!room) return { error: 'Room not found' };
  if (room.phase === 'playing') return { error: 'Game already in progress' };
  if (room.players.length >= 4) return { error: 'Room is full' };

  // Auto-assign team for balance
  const t1 = room.players.filter(p => p.team === 1).length;
  const t2 = room.players.filter(p => p.team === 2).length;
  const team = t1 <= t2 ? 1 : 2;

  const player = newPlayer({ socketId, name: playerName, team });
  room.players.push(player);

  room.chat.push({ system: true, text: room.mode === 'ffa' ? `${playerName} joined` : `${playerName} joined Team ${team}` });
  return { room, player };
}

function setReady({ code, playerId, ready }) {
  const room = rooms.get(code);
  if (!room) return { error: 'Room not found' };
  const player = room.players.find(p => p.id === playerId);
  if (!player) return { error: 'Player not in room' };
  player.ready = ready;
  return { room };
}

function setTeam({ code, playerId, team }) {
  const room = rooms.get(code);
  if (!room) return { error: 'Room not found' };
  const player = room.players.find(p => p.id === playerId);
  if (!player) return { error: 'Player not in room' };
  player.team = team;
  return { room };
}

function setMode({ code, playerId, mode }) {
  const room = rooms.get(code);
  if (!room) return { error: 'Room not found' };
  if (room.hostId !== playerId) return { error: 'Only the host can change the mode' };
  if (room.phase !== 'lobby') return { error: 'Game already in progress' };
  if (mode !== 'teams' && mode !== 'ffa') return { error: 'Unknown mode' };
  room.mode = mode;
  if (mode === 'teams') room.players.forEach((p, i) => { p.team = (i % 2) + 1; });
  return { room };
}

function addChat({ code, playerId, message }) {
  const room = rooms.get(code);
  if (!room) return { error: 'Room not found' };
  const player = room.players.find(p => p.id === playerId);
  if (!player) return { error: 'Not in room' };
  const text = typeof message === 'string' ? message.trim().slice(0, 200) : '';
  if (!text) return { error: 'Message is empty' };
  // Later than the last message, so clients can tell which ones are new
  const ts = Math.max(Date.now(), (room.lastChatAt || 0) + 1);
  room.lastChatAt = ts;
  const msg = { playerId, from: player.name, text, ts };
  room.chat.push(msg);
  if (room.chat.length > 100) room.chat.shift();
  return { room, msg };
}

function startGame(code, playerId) {
  const room = rooms.get(code);
  if (!room) return { error: 'Room not found' };
  if (room.hostId !== playerId) return { error: 'Only host can start' };
  if (room.players.length < 2) return { error: 'Need at least 2 players' };

  if (room.mode === 'ffa') {
    // Singles: everyone is their own side
    room.players.forEach((p, i) => { p.team = i + 1; });
  } else {
    if (room.players.length !== 4) return { error: 'Teams needs 4 players' };
    const t1 = room.players.filter(p => p.team === 1);
    const t2 = room.players.filter(p => p.team === 2);
    if (t1.length !== 2) return { error: 'Teams must be 2 vs 2' };
    // Partners sit across from each other, so turns alternate between teams
    room.players = [t1[0], t2[0], t1[1], t2[1]];
  }

  const { hands, boneyard } = deal(room.players, 10);
  const firstPlayerId = findFirstPlayer(hands);

  room.phase = 'playing';
  room.gameId = uuidv4();
  room.game = {
    hands,
    boneyard,
    chain: [],
    log: [], // every play and pass this round, in order
    currentPlayerId: firstPlayerId,
    starterId: firstPlayerId,
    turnAt: Date.now(),
    scores: Object.fromEntries(room.players.map(p => [`t${p.team}`, 0])),
    consecutivePasses: 0,
    roundNum: 1,
  };

  return { room };
}

function playTile({ code, playerId, tile, side }) {
  const room = rooms.get(code);
  if (!room || !room.game) return { error: 'No active game' };
  const game = room.game;

  if (game.roundOver) return { error: 'Round is over' };
  if (game.currentPlayerId !== playerId) return { error: 'Not your turn' };

  const hand = game.hands[playerId];
  if (!hand) return { error: 'No hand found' };

  const tileIdx = hand.findIndex(t => t[0] === tile[0] && t[1] === tile[1]);
  if (tileIdx === -1) return { error: 'Tile not in hand' };

  if (!canPlayTile(tile, game.chain)) return { error: 'Tile cannot be played' };

  // Validate side fits
  if (game.chain.length > 0) {
    const { L, R } = getChainEnds(game.chain);
    const fitsLeft = tile[0] === L || tile[1] === L;
    const fitsRight = tile[0] === R || tile[1] === R;
    if (side === 'left' && !fitsLeft) return { error: 'Tile does not fit left end' };
    if (side === 'right' && !fitsRight) return { error: 'Tile does not fit right end' };
  }

  const cap = isCapicu(tile, game.chain);
  const entry = buildChainEntry(tile, side, game.chain);
  if (side === 'left') game.chain.unshift(entry);
  else game.chain.push(entry);

  hand.splice(tileIdx, 1);
  game.consecutivePasses = 0;
  game.lastMove = { type: 'play', playerId, tile: entry.tile, side };
  game.log.push(game.lastMove);

  // Check win
  if (hand.length === 0) {
    game.roundOver = true;
    const result = calcRoundScore({
      winnerId: playerId, players: room.players, hands: game.hands, capicu: cap, starterId: game.starterId,
    });
    return { room, roundOver: true, result, capicu: cap };
  }

  // Next turn
  advanceTurn(room);
  return { room };
}

function passTurn({ code, playerId }) {
  const room = rooms.get(code);
  if (!room || !room.game) return { error: 'No active game' };
  const game = room.game;

  if (game.roundOver) return { error: 'Round is over' };
  if (game.currentPlayerId !== playerId) return { error: 'Not your turn' };

  const hand = game.hands[playerId] || [];
  const hasPlay = hand.some(t => canPlayTile(t, game.chain));
  if (hasPlay) return { error: 'You have playable tiles — cannot pass' };

  game.consecutivePasses++;
  game.lastMove = { type: 'pass', playerId };
  game.log.push(game.lastMove);

  if (game.consecutivePasses >= room.players.length) {
    game.roundOver = true;
    const result = calcRoundScore({
      winnerId: null, players: room.players, hands: game.hands, starterId: game.starterId,
    });
    return { room, roundOver: true, result, blocked: true };
  }

  advanceTurn(room);
  return { room };
}

function applyRoundScore(code, result) {
  const room = rooms.get(code);
  if (!room || !room.game) return { error: 'No game' };

  room.game.nextStarterId = result.nextStarterId;
  if (result.winTeam) room.game.scores[`t${result.winTeam}`] += result.points;

  const gameWon = Object.values(room.game.scores).some(score => score >= room.target);
  return { room, gameWon };
}

function startNextRound(code) {
  const room = rooms.get(code);
  if (!room || !room.game) return { error: 'No game' };

  const { hands, boneyard } = deal(room.players, 10);
  // The winner of the last round starts this one
  const firstPlayerId = room.game.nextStarterId || findFirstPlayer(hands);
  const prevScores = { ...room.game.scores };

  room.game = {
    hands,
    boneyard,
    chain: [],
    log: [], // every play and pass this round, in order
    currentPlayerId: firstPlayerId,
    starterId: firstPlayerId,
    turnAt: Date.now(),
    scores: prevScores,
    consecutivePasses: 0,
    roundNum: (room.game.roundNum || 1) + 1,
  };

  return { room };
}

function advanceTurn(room) {
  const game = room.game;
  const players = room.players;
  const idx = players.findIndex(p => p.id === game.currentPlayerId);
  game.currentPlayerId = players[(idx + 1) % players.length].id;
  game.turnAt = Date.now();
}

// Give a returning player their seat back on a new connection
function rejoinRoom({ code, token, socketId }) {
  const room = rooms.get(code);
  const player = room && token && room.players.find(p => p.token === token && !p.left);
  if (!player) return { error: 'That game is no longer available' };
  const wasAway = !player.connected;
  const oldSocketId = player.socketId;
  Object.assign(player, { socketId, connected: true, awaySince: null });
  return { room, player, wasAway, oldSocketId };
}

// The player's connection dropped (left = false) or they chose to leave
function markAway({ code, playerId, left }) {
  const room = rooms.get(code);
  const player = room?.players.find(p => p.id === playerId);
  if (!player) return null;
  Object.assign(player, { connected: false, left, awaySince: Date.now() });
  return { room, player };
}

// Hand the room to someone who is here. Returns whether the host changed.
function passHost(room) {
  const next = room.players.find(p => p.connected);
  if (!next || next.id === room.hostId) return false;
  room.hostId = next.id;
  return true;
}

function removePlayer(room, playerId) {
  room.players = room.players.filter(p => p.id !== playerId);
  if (room.hostId === playerId) passHost(room);
  if (!room.players.length) rooms.delete(room.code);
}

function deleteRoom(code) {
  rooms.delete(code);
}

function getRoom(code) {
  return rooms.get(code) || null;
}

// What a client may see: no rejoin tokens, undealt tiles or other players' hands
function sanitizeForPlayer(room, playerId) {
  if (!room) return null;
  const safe = {
    ...room,
    players: room.players.map(({ id, name, team, ready, connected, left }) => (
      { id, name, team, ready, connected, left }
    )),
  };
  if (room.game) {
    const { hands, boneyard, turnAt, ...game } = room.game;
    safe.game = {
      ...game,
      // Everyone shows their tiles once the round is over
      hands: game.roundOver ? hands : hands[playerId] ? { [playerId]: hands[playerId] } : {},
      handCounts: Object.fromEntries(Object.entries(hands).map(([pid, hand]) => [pid, hand.length])),
    };
  }
  return safe;
}

module.exports = {
  createRoom,
  joinRoom,
  setReady,
  setTeam,
  setMode,
  addChat,
  startGame,
  playTile,
  passTurn,
  applyRoundScore,
  startNextRound,
  rejoinRoom,
  markAway,
  passHost,
  removePlayer,
  deleteRoom,
  getRoom,
  sanitizeForPlayer,
};
