// Dominoes on a wooden table: a tile landing, and the pile being shuffled.

import { DEAL_MS, SHUFFLE_MS } from './shuffle'
import tile1 from '../assets/sounds/tile-1.mp3'
import tile2 from '../assets/sounds/tile-2.mp3'
import tile3 from '../assets/sounds/tile-3.mp3'
import tile4 from '../assets/sounds/tile-4.mp3'
import slamUrl from '../assets/sounds/slam.mp3'
import shuffleUrl from '../assets/sounds/shuffle.mp3'

const TILE_URLS = [tile1, tile2, tile3, tile4]
const DEAL_TICKS = 10 // one for each tile in a hand

const KEY = 'domino-muted'
let ctx = null
let muted = (() => {
  try { return window.localStorage.getItem(KEY) === '1' } catch (_) { return false }
})()

export const isMuted = () => muted
export function setMuted(on) {
  muted = on
  if (on) silenceShuffle()
  try { window.localStorage.setItem(KEY, on ? '1' : '0') } catch (_) {}
}

// Browsers only allow sound after a tap, and phones pause it again when locked,
// so every tap makes sure it is running. On touch screens the permission comes
// when the finger lifts, not when it lands: pointerdown alone is only enough for a mouse.
const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']
export function enableSound() {
  const unlock = () => {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    if (!ctx) {
      ctx = new Ctx()
      loadSounds()
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {})
  }
  // capture: also runs for taps a component stops from bubbling
  UNLOCK_EVENTS.forEach(e => window.addEventListener(e, unlock, true))
  return () => UNLOCK_EVENTS.forEach(e => window.removeEventListener(e, unlock, true))
}

// ── RECORDINGS ──
// Fetched as the page opens, so the first tile isn't late, and decoded once sound is allowed
const fetchSound = url => fetch(url).then(r => r.arrayBuffer()).catch(() => null)
const files = { tiles: TILE_URLS.map(fetchSound), slam: fetchSound(slamUrl), shuffle: fetchSound(shuffleUrl) }
const sounds = { tiles: [], slam: null, shuffle: null }

async function decode(file) {
  const data = await file
  if (!data) return null
  // The callback form also works on older iPhones
  return new Promise(done => ctx.decodeAudioData(data, done, () => done(null)))
}

async function loadSounds() {
  sounds.tiles = (await Promise.all(files.tiles.map(decode))).filter(Boolean)
  sounds.slam = await decode(files.slam)
  sounds.shuffle = await decode(files.shuffle)
}

const ready = () => !muted && ctx?.state === 'running'

function play(buffer, { delay = 0, level = 1, pitch = 1, out = ctx.destination } = {}) {
  if (!buffer) return
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.playbackRate.value = pitch
  const gain = ctx.createGain()
  gain.gain.value = level
  source.connect(gain).connect(out)
  source.start(ctx.currentTime + delay)
}

// ── TILES ──
let lastTile = -1
function nextTile() {
  // never the same recording twice in a row
  const { length } = sounds.tiles
  lastTile = (lastTile + 1 + Math.floor(Math.random() * Math.max(1, length - 1))) % (length || 1)
  return sounds.tiles[lastTile]
}

export function playTileSound({ delay = 0, slam = false } = {}) {
  if (!ready()) return
  play(slam ? sounds.slam : nextTile(), { delay, level: slam ? 0.9 : 0.65, pitch: 0.96 + Math.random() * 0.08 })
}

// ── SHUFFLE ──
// Tiles washed around the table, then a tick for each round of the deal
let shuffleOut = null
function silenceShuffle() {
  shuffleOut?.disconnect()
  shuffleOut = null
}

// Returns a function that stops it
export function playShuffleSound() {
  silenceShuffle()
  if (!ready()) return () => {}
  const out = shuffleOut = ctx.createGain()
  out.connect(ctx.destination)
  play(sounds.shuffle, { level: 0.7, out })
  for (let i = 0; i < DEAL_TICKS; i++) {
    const delay = (SHUFFLE_MS + 100 + i * (DEAL_MS - 250) / DEAL_TICKS) / 1000
    play(nextTile(), { delay, level: 0.16, pitch: 1.1 + Math.random() * 0.1, out })
  }
  return silenceShuffle
}
