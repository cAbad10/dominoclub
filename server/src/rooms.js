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

function createRoom({ hostSocketId, hostName, mode, target }) {
  let code;
  do { code = generateCode(); } while (rooms.has(code));

  const room = {
    code,
    mode,         // 'teams' | 'ffa' (singles)
    target,       // points to win
    hostId: hostSocketId,
    phase: 'lobby', // 'lobby' | 'playing'
    players: [{
      id: hostSocketId,
      name: hostName,
      team: 1,
      ready: false,
      connected: true,
    }],
    game: null,
    chat: [{ system: true, text: `Room ${code} created` }],
    createdAt: Date.now(),
  };

  rooms.set(code, room);
  return room;
}

function joinRoom({ code, socketId, playerName }) {
  const room = rooms.get(code);
  if (!room) return { error: 'Room not found' };
  if (room.phase === 'playing') return { error: 'Game already in progress' };
  if (room.players.length >= 4) return { error: 'Room is full' };
  if (room.players.find(p => p.id === socketId)) return { error: 'Already in room' };

  // Auto-assign team for balance
  const t1 = room.players.filter(p => p.team === 1).length;
  const t2 = room.players.filter(p => p.team === 2).length;
  const team = t1 <= t2 ? 1 : 2;

  room.players.push({
    id: socketId,
    name: playerName,
    team,
    ready: false,
    connected: true,
  });

  room.chat.push({ system: true, text: room.mode === 'ffa' ? `${playerName} joined` : `${playerName} joined Team ${team}` });
  return { room };
}

function setReady({ code, socketId, ready }) {
  const room = rooms.get(code);
  if (!room) return { error: 'Room not found' };
  const player = room.players.find(p => p.id === socketId);
  if (!player) return { error: 'Player not in room' };
  player.ready = ready;
  return { room };
}

function setTeam({ code, socketId, team }) {
  const room = rooms.get(code);
  if (!room) return { error: 'Room not found' };
  const player = room.players.find(p => p.id === socketId);
  if (!player) return { error: 'Player not in room' };
  player.team = team;
  return { room };
}

function setMode({ code, socketId, mode }) {
  const room = rooms.get(code);
  if (!room) return { error: 'Room not found' };
  if (room.hostId !== socketId) return { error: 'Only the host can change the mode' };
  if (room.phase !== 'lobby') return { error: 'Game already in progress' };
  if (mode !== 'teams' && mode !== 'ffa') return { error: 'Unknown mode' };
  room.mode = mode;
  if (mode === 'teams') room.players.forEach((p, i) => { p.team = (i % 2) + 1; });
  return { room };
}

function addChat({ code, socketId, message }) {
  const room = rooms.get(code);
  if (!room) return { error: 'Room not found' };
  const player = room.players.find(p => p.id === socketId);
  if (!player) return { error: 'Not in room' };
  const msg = { from: player.name, text: message, ts: Date.now() };
  room.chat.push(msg);
  return { room, msg };
}

function startGame(code, socketId) {
  const room = rooms.get(code);
  if (!room) return { error: 'Room not found' };
  if (room.hostId !== socketId) return { error: 'Only host can start' };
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
  room.game = {
    hands,
    boneyard,
    chain: [],
    currentPlayerId: firstPlayerId,
    starterId: firstPlayerId,
    scores: Object.fromEntries(room.players.map(p => [`t${p.team}`, 0])),
    consecutivePasses: 0,
    roundNum: 1,
  };

  return { room };
}

function playTile({ code, socketId, tile, side }) {
  const room = rooms.get(code);
  if (!room || !room.game) return { error: 'No active game' };
  const game = room.game;

  if (game.roundOver) return { error: 'Round is over' };
  if (game.currentPlayerId !== socketId) return { error: 'Not your turn' };

  const hand = game.hands[socketId];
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
  game.lastMove = { type: 'play', playerId: socketId, tile, side };

  // Check win
  if (hand.length === 0) {
    game.roundOver = true;
    const result = calcRoundScore({
      winnerId: socketId, players: room.players, hands: game.hands, capicu: cap, starterId: game.starterId,
    });
    return { room, roundOver: true, result, capicu: cap };
  }

  // Next turn
  advanceTurn(room);
  return { room };
}

function passTurn({ code, socketId }) {
  const room = rooms.get(code);
  if (!room || !room.game) return { error: 'No active game' };
  const game = room.game;

  if (game.roundOver) return { error: 'Round is over' };
  if (game.currentPlayerId !== socketId) return { error: 'Not your turn' };

  const hand = game.hands[socketId] || [];
  const hasPlay = hand.some(t => canPlayTile(t, game.chain));
  if (hasPlay) return { error: 'You have playable tiles — cannot pass' };

  game.consecutivePasses++;
  game.lastMove = { type: 'pass', playerId: socketId };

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
    currentPlayerId: firstPlayerId,
    starterId: firstPlayerId,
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
}

function playerDisconnect(socketId) {
  // Find any room with this player and mark them disconnected
  for (const [code, room] of rooms.entries()) {
    const player = room.players.find(p => p.id === socketId && p.connected);
    if (player) {
      player.connected = false;
      if (room.phase === 'lobby') {
        // Free the seat, and hand the room over if the host left
        room.players = room.players.filter(p => p.id !== socketId);
        if (room.hostId === socketId && room.players.length) room.hostId = room.players[0].id;
      }
      if (room.players.every(p => !p.connected)) rooms.delete(code);
      return { code, room, playerName: player.name };
    }
  }
  return null;
}

function getRoom(code) {
  return rooms.get(code) || null;
}

// Sanitize room for client: remove other players' hands
function sanitizeForPlayer(room, playerId) {
  if (!room) return null;
  const safe = { ...room };
  if (safe.game) {
    safe.game = { ...safe.game };
    safe.game.hands = {};
    // Only send this player's own hand
    if (room.game.hands[playerId]) {
      safe.game.hands[playerId] = room.game.hands[playerId];
    }
    // Send hand counts for others
    safe.game.handCounts = {};
    for (const [pid, hand] of Object.entries(room.game.hands)) {
      safe.game.handCounts[pid] = hand.length;
    }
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
  playerDisconnect,
  getRoom,
  sanitizeForPlayer,
};
