import React, { useState, useEffect, useRef } from 'react'
import { useSocket } from './hooks/useSocket'
import { useAccount } from './hooks/useAccount'
import { useVideo } from './hooks/useVideo'
import HomeScreen from './components/HomeScreen'
import LobbyScreen from './components/LobbyScreen'
import GameScreen from './components/GameScreen'
import WelcomeScreen from './components/WelcomeScreen'
import { RoundModal, WinModal } from './components/Modals'
import { enableSound } from './game/sound'
import { EMOTE_SHOW_MS } from './game/emotes'
import { shuffleTime } from './game/shuffle'
import { canPlayTile, getChainEnds, isCapicu, tileMatchesEnd } from './game/engine'
import { BOT_LEVELS, pickBotMove } from './game/bots'
import { MODES, assignSides, newScores, scoreRound } from './game/scoring'
import { readInviteCode, clearInviteCode } from './game/invite'
import { tabSeat, savedSeat, saveSeat, clearSeat, forgetTabSeat } from './game/session'

// ── DOMINO HELPERS ────────────────────────────────────────────────────────────
const FULL_SET = []
for (let i = 0; i <= 9; i++)
  for (let j = i; j <= 9; j++)
    FULL_SET.push([i, j])

function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function dealHands(players, n = 10) {
  const s = shuffle(FULL_SET)
  const hands = {}
  players.forEach((p, i) => { hands[p.id] = s.slice(i * n, (i + 1) * n) })
  return hands
}

function findFirst(hands, players) {
  let best = -1, bp = null
  for (const p of players)
    for (const t of (hands[p.id] || []))
      if (t[0] === t[1] && t[0] > best) { best = t[0]; bp = p.id }
  if (!bp) {
    let mx = -1
    for (const p of players) {
      const s = (hands[p.id] || []).reduce((a, t) => a + t[0] + t[1], 0)
      if (s > mx) { mx = s; bp = p.id }
    }
  }
  return bp
}

// Mirrors buildChainEntry in server/src/engine.js
function buildEntry(tile, side, chain) {
  if (!chain.length) return { tile, eL: tile[0], eR: tile[1], flipped: false }
  const { L, R } = getChainEnds(chain)
  if (side === 'left') {
    const flipped = tile[0] === L
    return { tile, eL: flipped ? tile[1] : tile[0], eR: L, flipped, side: 'left' }
  }
  const flipped = tile[1] === R
  return { tile, eL: R, eR: flipped ? tile[0] : tile[1], flipped, side: 'right' }
}

function cloneGame(game) {
  return {
    ...game,
    chain: [...game.chain],
    hands: Object.fromEntries(Object.entries(game.hands).map(([k, v]) => [k, [...v]])),
    handCounts: { ...game.handCounts },
    scores: { ...game.scores },
  }
}

// ── PACING ────────────────────────────────────────────────────────────────────
// Long enough to see each piece land before the next one is played
const botDelay = () => 1300 + Math.random() * 500
// Leave the final piece on the table before the results cover it
const ROUND_END_DELAY = 1800

// ── PLAYERS ───────────────────────────────────────────────────────────────────
const DEMO_PLAYERS = [
  { id: 'you', name: 'You', ready: true },
  { id: 'bot2', name: 'Carlos', ready: true },
  { id: 'bot3', name: 'Ana', ready: true },
  { id: 'bot4', name: 'Roberto', ready: true },
]

// ── TOAST ─────────────────────────────────────────────────────────────────────
function useToast() {
  const [toast, setToast] = useState(null)
  const t = useRef(null)
  function show(msg, ms = 2600) {
    setToast(msg); clearTimeout(t.current)
    t.current = setTimeout(() => setToast(null), ms)
  }
  return { toast, show }
}

// ── APP ───────────────────────────────────────────────────────────────────────
export default function App() {
  const { emit, on, connected } = useSocket()
  const { toast, show: showToast } = useToast()
  const account = useAccount({ connected, emit, on, onError: showToast })

  const [screen, setScreen] = useState(() => readInviteCode() ? 'join' : 'home')
  const [room, setRoom] = useState(null)
  const [myId, setMyIdState] = useState(null)
  const [myHand, setMyHand] = useState([])
  const [roundResult, setRoundResult] = useState(null)
  const [gameResult, setGameResult] = useState(null)
  const [isDemo, setIsDemo] = useState(false)
  const [createForm, setCreateForm] = useState({ name: '', mode: 'teams', target: 100 })
  const [joinForm, setJoinForm] = useState(() => ({ name: '', code: readInviteCode() }))
  const [demoForm, setDemoForm] = useState({ mode: 'teams', target: 100, level: 'medium' })
  const [scoreHistory, setScoreHistory] = useState([])
  const [speech, setSpeech] = useState({}) // playerId -> { text, ts, ms }, while showing
  const [shuffling, setShuffling] = useState(0) // changes for each shuffle, 0 when there is none
  const video = useVideo({
    connected, emit, on, myId: isDemo ? null : myId,
    signedIn: !!account.profile, onAgreed: account.updateProfile, onError: msg => showToast(msg, 4500),
  })
  const [emotes, setEmotes] = useState({}) // playerId -> { id, key }, while showing

  // refs so bot callbacks always see latest state without stale closures
  const roomRef = useRef(null)
  const botTimer = useRef(null)
  const resultTimer = useRef(null)
  const shuffleTimer = useRef(null)
  const demoActive = useRef(false)
  const myIdRef = useRef(null)

  function setMyId(id) {
    myIdRef.current = id
    setMyIdState(id)
  }

  function syncRoom(r) {
    roomRef.current = r
    setRoom(r)
  }

  useEffect(enableSound, [])

  // ── SHUFFLE ──────────────────────────────────────────────────────────────────
  // Shown as a round starts, not when someone comes back to one
  function startShuffle() {
    clearTimeout(shuffleTimer.current)
    const ms = shuffleTime()
    if (!ms) return setShuffling(0)
    setShuffling(n => n + 1)
    shuffleTimer.current = setTimeout(() => setShuffling(0), ms)
  }
  function stopShuffle() {
    clearTimeout(shuffleTimer.current)
    setShuffling(0)
  }

  // ── EMOTES ───────────────────────────────────────────────────────────────────
  function showEmote(playerId, id) {
    const key = `${id}-${Date.now()}`
    setEmotes(all => ({ ...all, [playerId]: { id, key } }))
    setTimeout(() => setEmotes(all => {
      if (all[playerId]?.key !== key) return all
      const { [playerId]: _gone, ...rest } = all
      return rest
    }), EMOTE_SHOW_MS)
  }

  // What someone just typed, shown briefly above their avatar. The chat keeps it.
  function showSpeech({ playerId, text, ts }) {
    if (!playerId) return
    const ms = Math.min(5000, 2800 + text.length * 25) // longer messages take longer to read
    setSpeech(all => ({ ...all, [playerId]: { text, ts, ms } }))
    setTimeout(() => setSpeech(all => {
      if (all[playerId]?.ts !== ts) return all
      const { [playerId]: _gone, ...rest } = all
      return rest
    }), ms)
  }

  function handleEmote(id) {
    if (isDemo) showEmote('you', id)
    else emit('game:emote', { emote: id }) // shown when the server sends it to the table
  }

  // Resolves to whether it was sent, so the box can keep a message that wasn't
  async function handleChat(message) {
    const res = await emit('lobby:chat', { message })
    if (!res?.ok) showToast(res?.error || "Couldn't send that")
    return !!res?.ok
  }

  // ── SOCKET LISTENERS ────────────────────────────────────────────────────────
  useEffect(() => {
    const offs = [
      on('lobby:updated', r => setRoom(p => (p ? { ...p, ...r } : p))),
      on('chat:message', msg => {
        setRoom(r => r ? { ...r, chat: [...(r.chat || []), msg] } : r)
        showSpeech(msg)
      }),
      on('game:started', r => {
        setMyHand(r.game?.hands?.[myIdRef.current] || [])
        clearTimeout(resultTimer.current)
        syncRoom(r); setScreen('game'); startShuffle()
        setRoundResult(null); setGameResult(null)
        account.clearEarned()
      }),
      on('game:stateUpdate', r => {
        setMyHand(r.game?.hands?.[myIdRef.current] || [])
        syncRoom(r)
      }),
      on('game:roundOver', ({ scores, hands, result, capicu, blocked }) => {
        clearTimeout(resultTimer.current)
        resultTimer.current = setTimeout(() => {
          setRoom(r => r ? { ...r, game: { ...r.game, scores, hands: hands || r.game.hands } } : r)
          setRoundResult({ scores, result, capicu, blocked })
        }, ROUND_END_DELAY)
      }),
      on('game:over', ({ scores, hands, result }) => {
        clearTimeout(resultTimer.current)
        resultTimer.current = setTimeout(() => {
          setRoom(r => r ? { ...r, game: { ...r.game, scores, hands: hands || r.game.hands } } : r)
          setGameResult({ scores, winTeam: result?.winTeam }); setRoundResult(null)
        }, ROUND_END_DELAY)
      }),
      on('game:roundStarted', r => {
        setMyHand(r.game?.hands?.[myIdRef.current] || [])
        clearTimeout(resultTimer.current)
        syncRoom(r); setRoundResult(null); startShuffle()
      }),
      on('player:left', ({ playerName, away, room: r }) => {
        showToast(away ? `${playerName} lost connection` : `${playerName} left`)
        if (r) setRoom(p => (p ? { ...p, ...r } : p))
      }),
      on('game:emote', ({ playerId, emote }) => showEmote(playerId, emote)),
      on('player:rejoined', ({ playerId, playerName, room: r }) => {
        if (playerId !== myIdRef.current) showToast(`${playerName} is back`)
        if (r) setRoom(p => (p ? { ...p, ...r } : p))
      }),
      on('session:replaced', () => {
        forgetTabSeat()
        reset()
        showToast('Your game is open in another tab')
      }),
    ]
    return () => offs.forEach(f => f?.())
  }, [on])

  // Keep the name fields on the saved name, without replacing anything typed
  const prefilledName = useRef('')
  useEffect(() => {
    const name = account.profile?.name
    if (!name) return
    const old = prefilledName.current
    prefilledName.current = name
    const fill = f => (f.name && f.name !== old ? f : { ...f, name })
    setCreateForm(fill)
    setJoinForm(fill)
  }, [account.profile?.name])

  // ── RESET ────────────────────────────────────────────────────────────────────
  function reset() {
    clearTimeout(botTimer.current)
    clearTimeout(resultTimer.current)
    stopShuffle()
    demoActive.current = false
    roomRef.current = null
    setScreen('home'); setRoom(null); setMyId(null)
    setMyHand([]); setRoundResult(null); setGameResult(null)
    setIsDemo(false); setScoreHistory([]); setEmotes({}); setSpeech({})
  }

  // ── RECONNECT ────────────────────────────────────────────────────────────────
  async function rejoin(seat) {
    const res = await emit('room:rejoin', seat)
    if (!res.ok) {
      if (!res.gone) return showToast(res.error)
      clearSeat(seat)
      reset()
      return showToast(res.error)
    }
    saveSeat(seat)
    clearInviteCode()
    clearTimeout(resultTimer.current)
    stopShuffle()
    const { room: r, playerId } = res
    const summary = r.game?.summary
    setMyId(playerId)
    setMyHand(r.game?.hands?.[playerId] || [])
    syncRoom(r)
    setRoundResult(summary && !summary.gameWon ? summary : null)
    setGameResult(summary?.gameWon ? { scores: summary.scores, winTeam: summary.result?.winTeam } : null)
    setScreen(r.phase === 'lobby' ? 'lobby' : 'game')
    video.resume()
  }

  // Every new connection, first load included, takes this tab's seat back
  useEffect(() => {
    const seat = tabSeat()
    if (!connected || !seat) return
    // An invite to a different room beats an old seat
    const invite = readInviteCode()
    if (!room && invite && invite !== seat.code) return
    rejoin(seat)
  }, [connected])

  function leaveOnline() {
    emit('room:leave', {})
    clearSeat()
    reset()
  }

  // ── ONLINE ───────────────────────────────────────────────────────────────────
  async function handleCreate({ name, mode, target }) {
    const res = await emit('room:create', { name, mode, target })
    if (!res.ok) return showToast(res.error)
    if (res.token) saveSeat({ code: res.room.code, token: res.token })
    setMyId(res.playerId || res.room.players[0].id); syncRoom(res.room); setScreen('lobby')
  }

  async function handleJoin({ name, code }) {
    const res = await emit('room:join', { name, code })
    if (!res.ok) return showToast(res.error)
    clearInviteCode()
    if (res.token) saveSeat({ code: res.room.code, token: res.token })
    // The newest player is always last; names can repeat, so don't match on them
    setMyId(res.playerId || res.room.players[res.room.players.length - 1].id); syncRoom(res.room); setScreen('lobby')
  }

  async function handleStartGame() {
    const res = await emit('game:start', {})
    if (!res.ok) showToast(res.error)
  }

  // ── DEMO: INIT ───────────────────────────────────────────────────────────────
  function startDemo(settings) {
    clearTimeout(botTimer.current)
    demoActive.current = true
    const cfg = settings || demoForm

    const players = assignSides(DEMO_PLAYERS, cfg.mode)
    const hands = dealHands(players, 10)
    const firstId = findFirst(hands, players)
    const handCounts = {}
    players.forEach(p => { handCounts[p.id] = hands[p.id].length })

    const initialRoom = {
      code: 'DEMO', mode: cfg.mode, target: cfg.target, level: cfg.level,
      hostId: 'you', phase: 'playing',
      players, chat: [],
      game: {
        hands, chain: [], log: [],
        currentPlayerId: firstId,
        starterId: firstId,
        scores: newScores(players),
        consecutivePasses: 0,
        handCounts,
        roundNum: 1,
      },
    }

    setIsDemo(true)
    setMyId('you')
    setMyHand([...hands['you']])
    setRoundResult(null)
    setGameResult(null)
    setScoreHistory([])
    syncRoom(initialRoom)
    setScreen('game')
    startShuffle()

    if (firstId !== 'you') {
      botTimer.current = setTimeout(() => runBots(), shuffleTime() + 1200)
    }
  }

  // ── DEMO: APPLY MOVE (pure — returns new room or null) ───────────────────────
  function applyMove(currentRoom, pid, tile, side) {
    const game = cloneGame(currentRoom.game)
    const hand = game.hands[pid]
    if (!hand) return null

    const idx = hand.findIndex(t => t[0] === tile[0] && t[1] === tile[1])
    if (idx === -1) return null

    if (!canPlayTile(tile, game.chain)) return null
    if (game.chain.length) {
      const { L, R } = getChainEnds(game.chain)
      if (!tileMatchesEnd(tile, side === 'left' ? L : R)) return null
    }

    const entry = buildEntry(tile, side, game.chain)
    if (side === 'left') game.chain.unshift(entry)
    else game.chain.push(entry)
    hand.splice(idx, 1)
    game.consecutivePasses = 0
    game.handCounts[pid] = hand.length
    game.lastMove = { type: 'play', playerId: pid, tile, side }
    game.log = [...game.log, game.lastMove]
    game.roundOver = hand.length === 0

    return { ...currentRoom, game }
  }

  function applyPass(currentRoom, pid) {
    const game = cloneGame(currentRoom.game)
    game.consecutivePasses = (game.consecutivePasses || 0) + 1
    game.lastMove = { type: 'pass', playerId: pid }
    game.log = [...game.log, game.lastMove]
    // A pass tells the table this player has neither open number
    const { L, R } = getChainEnds(game.chain)
    game.voids = { ...game.voids, [pid]: [...new Set([...(game.voids?.[pid] || []), L, R])] }
    game.roundOver = game.consecutivePasses >= currentRoom.players.length
    return { ...currentRoom, game }
  }

  function advanceTurn(currentRoom) {
    const game = cloneGame(currentRoom.game)
    const players = currentRoom.players
    const idx = players.findIndex(p => p.id === game.currentPlayerId)
    game.currentPlayerId = players[(idx + 1) % players.length].id
    return { ...currentRoom, game }
  }

  // ── DEMO: HUMAN PLAYS ────────────────────────────────────────────────────────
  function handlePlayTile(tile, side) {
    if (!isDemo) {
      emit('game:playTile', { tile, side }).then(r => { if (!r?.ok) showToast(r?.error) })
      return
    }

    const current = roomRef.current
    if (!current || current.game.roundOver) return

    const after = applyMove(current, 'you', tile, side)
    if (!after) { showToast("Can't play that tile"); return }

    setMyHand([...after.game.hands['you']])

    if (after.game.hands['you'].length === 0) {
      syncRoom(after)
      clearTimeout(botTimer.current)
      botTimer.current = setTimeout(() => endRound(after, 'you', isCapicu(tile, current.game.chain)), ROUND_END_DELAY)
      return
    }

    const next = advanceTurn(after)
    syncRoom(next)

    if (next.game.currentPlayerId !== 'you') {
      clearTimeout(botTimer.current)
      botTimer.current = setTimeout(() => runBots(), botDelay())
    }
  }

  function handlePass() {
    if (!isDemo) {
      emit('game:pass', {}).then(r => { if (!r?.ok) showToast(r?.error) })
      return
    }

    const current = roomRef.current
    if (!current || current.game.roundOver) return

    const after = applyPass(current, 'you')

    if (after.game.consecutivePasses >= after.players.length) {
      syncRoom(after)
      clearTimeout(botTimer.current)
      botTimer.current = setTimeout(() => endRound(after, null, false), ROUND_END_DELAY)
      return
    }

    const next = advanceTurn(after)
    syncRoom(next)

    if (next.game.currentPlayerId !== 'you') {
      clearTimeout(botTimer.current)
      botTimer.current = setTimeout(() => runBots(), botDelay())
    }
  }

  // ── DEMO: BOTS ────────────────────────────────────────────────────────────────
  function runBots() {
    if (!demoActive.current) return
    const current = roomRef.current
    if (!current?.game) return
    if (current.game.currentPlayerId === 'you') return

    const curId = current.game.currentPlayerId
    const hand = current.game.hands[curId] || []
    const move = pickBotMove(current.level, {
      hand,
      chain: current.game.chain,
      playerId: curId,
      players: current.players,
      mode: current.mode,
      voids: current.game.voids,
    })

    let next

    if (!move) {
      // bot passes
      const after = applyPass(current, curId)
      if (after.game.consecutivePasses >= after.players.length) {
        syncRoom(after)
        clearTimeout(botTimer.current)
        botTimer.current = setTimeout(() => endRound(after, null, false), ROUND_END_DELAY)
        return
      }
      next = advanceTurn(after)
    } else {
      const after = applyMove(current, curId, move.tile, move.side)
      if (!after) { next = advanceTurn(current) }
      else if (after.game.hands[curId].length === 0) {
        syncRoom(after)
        clearTimeout(botTimer.current)
        botTimer.current = setTimeout(() => endRound(after, curId, isCapicu(move.tile, current.game.chain)), ROUND_END_DELAY)
        return
      } else {
        next = advanceTurn(after)
      }
    }

    syncRoom(next)

    if (next.game.currentPlayerId === 'you') return

    clearTimeout(botTimer.current)
    botTimer.current = setTimeout(() => runBots(), botDelay())
  }

  // ── DEMO: SCORING ────────────────────────────────────────────────────────────
  function endRound(currentRoom, winnerId, cap) {
    clearTimeout(botTimer.current)
    const { game, players, target } = currentRoom
    const { winTeam, points, nextStarterId } = scoreRound({
      winnerId, players, hands: game.hands, capicu: cap, starterId: game.starterId,
    })
    const scores = { ...game.scores }
    if (winTeam) scores[`t${winTeam}`] += points

    syncRoom({ ...currentRoom, game: { ...game, scores, nextStarterId } })

    // Record this round in history
    const roundNum = currentRoom.game.roundNum || 1
    setScoreHistory(h => [...h, {
      round: roundNum,
      scores,
      winTeam,
      points,
      capicu: cap,
      blocked: !winnerId,
    }])

    if (winTeam && scores[`t${winTeam}`] >= target) {
      setGameResult({ scores, winTeam })
    } else {
      setRoundResult({ scores, result: { winTeam, points, nextStarterId }, capicu: cap, blocked: !winnerId })
    }
  }

  function handleNextRound() {
    if (!isDemo) { emit('game:nextRound', {}).then(r => { if (!r?.ok) showToast(r?.error) }); return }

    clearTimeout(botTimer.current)
    setRoundResult(null)

    const prev = roomRef.current
    if (!prev) return

    const hands = dealHands(DEMO_PLAYERS, 10)
    // The winner of the last round starts this one
    const firstId = prev.game.nextStarterId || findFirst(hands, DEMO_PLAYERS)
    const handCounts = {}
    DEMO_PLAYERS.forEach(p => { handCounts[p.id] = hands[p.id].length })

    const newRoom = {
      ...prev,
      game: {
        hands, chain: [], log: [],
        currentPlayerId: firstId,
        starterId: firstId,
        scores: prev.game.scores,
        consecutivePasses: 0,
        handCounts,
        roundNum: (prev.game.roundNum || 1) + 1,
      },
    }

    setMyHand([...hands['you']])
    syncRoom(newRoom)
    startShuffle()

    if (firstId !== 'you') {
      botTimer.current = setTimeout(() => runBots(), shuffleTime() + 1200)
    }
  }

  // Never covers a lobby or game already under way
  const welcome = account.needsChoice && screen !== 'lobby' && screen !== 'game'

  // ── RENDER ────────────────────────────────────────────────────────────────────
  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden' }}>


      {!connected && !isDemo && (
        <div style={{
          position: 'fixed', top: '.5rem', right: '.5rem', zIndex: 300,
          background: '#e05252', color: '#fff', borderRadius: 6,
          padding: '3px 10px', fontSize: '.65rem', fontFamily: 'monospace',
        }}>{room ? 'Reconnecting...' : 'Connecting...'}</div>
      )}

      {toast && <div className="ntf show">{toast}</div>}

      {welcome && (
        <WelcomeScreen account={account} inviteCode={readInviteCode()} onGuest={account.continueAsGuest} />
      )}

      {!welcome && screen === 'home' && (
        <HomeScreen
          onCreate={() => setScreen('create')}
          onJoin={() => setScreen('join')}
          onDemo={() => setScreen('demoSetup')}
          savedCode={savedSeat()?.code}
          onRejoin={() => rejoin(savedSeat())}
          account={account}
        />
      )}

      {!welcome && screen === 'demoSetup' && (
        <div className="screen">
          <button className="bk" onClick={() => setScreen('home')}>← Back</button>
          <div className="fp">
            <div className="ftt">Play vs Bots</div>
            <div className="fg">
              <label className="fl">Difficulty</label>
              <div className="pills" style={{ marginBottom: '.35rem' }}>
                {BOT_LEVELS.map(l => (
                  <button key={l.id} className={'pill ' + (demoForm.level === l.id ? 'on' : '')} onClick={() => setDemoForm(f => ({ ...f, level: l.id }))}>{l.label}</button>
                ))}
              </div>
              <div style={{ fontSize: '.7rem', color: 'var(--tx2)' }}>{BOT_LEVELS.find(l => l.id === demoForm.level).hint}</div>
            </div>
            <div className="fg">
              <label className="fl">Game Mode</label>
              <div className="pills" style={{ marginBottom: '.35rem' }}>
                {MODES.map(m => (
                  <button key={m.id} className={'pill ' + (demoForm.mode === m.id ? 'on' : '')} onClick={() => setDemoForm(f => ({ ...f, mode: m.id }))}>{m.label}</button>
                ))}
              </div>
              <div style={{ fontSize: '.7rem', color: 'var(--tx2)' }}>{MODES.find(m => m.id === demoForm.mode).hint}</div>
            </div>
            {demoForm.mode === 'teams' && (
            <div style={{ display: 'flex', gap: '.5rem', marginBottom: '1rem', background: 'var(--surf2)', borderRadius: 10, padding: 4 }}>
              <div style={{ flex: 1, textAlign: 'center', padding: '.6rem', background: 'var(--surf3)', borderRadius: 8, fontSize: '.8rem' }}>
                <div style={{ fontSize: '.65rem', color: 'var(--tx3)', fontFamily: 'var(--mono)', marginBottom: 2 }}>You + Ana</div>
                <div style={{ color: 'var(--t1)', fontWeight: 700, fontSize: '.8rem' }}>Team 1</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', color: 'var(--tx3)', fontSize: '.8rem' }}>vs</div>
              <div style={{ flex: 1, textAlign: 'center', padding: '.6rem', background: 'var(--surf3)', borderRadius: 8, fontSize: '.8rem' }}>
                <div style={{ fontSize: '.65rem', color: 'var(--tx3)', fontFamily: 'var(--mono)', marginBottom: 2 }}>Carlos + Roberto</div>
                <div style={{ color: 'var(--t2)', fontWeight: 700, fontSize: '.8rem' }}>Team 2</div>
              </div>
            </div>
            )}
            <div className="fg">
              <label className="fl">Points to Win</label>
              <select className="fi" value={demoForm.target} onChange={e => setDemoForm(f => ({ ...f, target: parseInt(e.target.value) }))}>
                <option value={50}>50 pts (Quick)</option>
                <option value={100}>100 pts (Standard)</option>
                <option value={150}>150 pts</option>
                <option value={200}>200 pts</option>
              </select>
            </div>
            <button className="btn bp" onClick={() => startDemo(demoForm)}>Start Game →</button>
          </div>
        </div>
      )}

      {!welcome && screen === 'create' && (
        <div className="screen">
          <button className="bk" onClick={() => setScreen('home')}>← Back</button>
          <div className="fp">
            <div className="ftt">Create Room</div>
            <div className="fg">
              <label className="fl">Your Name</label>
              <input className="fi" placeholder="e.g. Miguel" maxLength={16}
                value={createForm.name} onChange={e => setCreateForm(f => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="fg">
              <label className="fl">Game Mode</label>
              <div className="pills" style={{ marginBottom: '.35rem' }}>
                {MODES.map(m => (
                  <button key={m.id} className={'pill ' + (createForm.mode === m.id ? 'on' : '')} onClick={() => setCreateForm(f => ({ ...f, mode: m.id }))}>{m.label}</button>
                ))}
              </div>
              <div style={{ fontSize: '.7rem', color: 'var(--tx2)' }}>{MODES.find(m => m.id === createForm.mode).hint}</div>
            </div>
            <div className="fg">
              <label className="fl">Points to Win</label>
              <select className="fi" value={createForm.target} onChange={e => setCreateForm(f => ({ ...f, target: parseInt(e.target.value) }))}>
                <option value={100}>100 pts (Standard)</option>
                <option value={150}>150 pts</option>
                <option value={200}>200 pts</option>
                <option value={50}>50 pts (Quick)</option>
              </select>
            </div>
            <button className="btn bp" onClick={() => createForm.name && handleCreate(createForm)}>Create Room →</button>
          </div>
        </div>
      )}

      {!welcome && screen === 'join' && (
        <div className="screen">
          <button className="bk" onClick={() => setScreen('home')}>← Back</button>
          <div className="fp">
            <div className="ftt">Join Room</div>
            <div className="fg">
              <label className="fl">Your Name</label>
              <input className="fi" placeholder="e.g. Carlos" maxLength={16}
                value={joinForm.name} onChange={e => setJoinForm(f => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="fg">
              <label className="fl">Room Code</label>
              <input className="fi" placeholder="ABCD" maxLength={4}
                style={{ textTransform: 'uppercase', fontFamily: 'var(--mono)', letterSpacing: '.2em', fontSize: '1.1rem' }}
                value={joinForm.code} onChange={e => setJoinForm(f => ({ ...f, code: e.target.value.toUpperCase() }))} />
            </div>
            <button className="btn bp" onClick={() => joinForm.name && joinForm.code && handleJoin(joinForm)}>Join Room →</button>
          </div>
        </div>
      )}

      {screen === 'lobby' && room && (
        <LobbyScreen
          room={room} myId={myId}
          onReady={r => emit('lobby:ready', { ready: r })}
          onSetMode={mode => emit('lobby:setMode', { mode }).then(r => { if (!r?.ok) showToast(r?.error) })}
          onSetTeam={t => emit('lobby:setTeam', { team: t })}
          onStartGame={handleStartGame}
          onChat={m => emit('lobby:chat', { message: m })}
          onLeave={leaveOnline}
          onToast={showToast}
        />
      )}

      {screen === 'game' && room && (
        <>
          <GameScreen
            room={room} myId={myId} myHand={myHand}
            onPlayTile={handlePlayTile}
            onPass={handlePass}
            onLeave={isDemo ? reset : leaveOnline}
            scoreHistory={scoreHistory} shuffling={shuffling}
            emotes={emotes} onEmote={handleEmote}
            speech={speech} onChat={isDemo ? null : handleChat}
            video={isDemo ? null : video} account={account}
          />
          {roundResult && (
            <RoundModal
              scores={roundResult.scores} result={roundResult.result}
              capicu={roundResult.capicu} blocked={roundResult.blocked}
              isHost={room.hostId === myId || isDemo}
              mode={room.mode}
              onNextRound={handleNextRound}
              players={room.players}
              hands={room.game?.hands}
              scoreHistory={scoreHistory}
              target={room.target}
            />
          )}
          {gameResult && (
            <WinModal
              scores={gameResult.scores} winTeam={gameResult.winTeam}
              coins={isDemo || !account.enabled ? null : { signedIn: !!account.profile, earned: account.earned }}
              mode={room.mode}
              onPlayAgain={isDemo ? () => startDemo(demoForm) : () => emit('game:start', {})}
              onHome={isDemo ? reset : leaveOnline}
              players={room.players}
              hands={room.game?.hands}
              scoreHistory={scoreHistory}
              target={room.target}
            />
          )}
        </>
      )}
    </div>
  )
}
