// The clack of a domino on a wooden table, made in code so there is no file to load.

const KEY = 'domino-muted'
let ctx = null
let muted = (() => {
  try { return window.localStorage.getItem(KEY) === '1' } catch (_) { return false }
})()

export const isMuted = () => muted
export function setMuted(on) {
  muted = on
  try { window.localStorage.setItem(KEY, on ? '1' : '0') } catch (_) {}
}

// Browsers only allow sound after a tap, and phones pause it again when locked,
// so every tap makes sure it is running
export function enableSound() {
  const unlock = () => {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    ctx ||= new Ctx()
    if (ctx.state !== 'running') ctx.resume().catch(() => {})
  }
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
  return () => {
    window.removeEventListener('pointerdown', unlock)
    window.removeEventListener('keydown', unlock)
  }
}

function ring(ac, out, at, freq, level, decay) {
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  osc.frequency.setValueAtTime(freq, at)
  osc.frequency.exponentialRampToValueAtTime(freq * 0.85, at + decay)
  gain.gain.setValueAtTime(level, at)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + decay)
  osc.connect(gain).connect(out)
  osc.start(at)
  osc.stop(at + decay)
}

function hit(ac, out, at, level, pitch) {
  // The sharp contact: a few milliseconds of bright noise
  const length = Math.ceil(ac.sampleRate * 0.03)
  const buffer = ac.createBuffer(1, length, ac.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 6
  const noise = ac.createBufferSource()
  noise.buffer = buffer
  const filter = ac.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 2600 * pitch
  filter.Q.value = 0.8
  const gain = ac.createGain()
  gain.gain.value = level * 1.6
  noise.connect(filter).connect(gain).connect(out)
  noise.start(at)
  // The tile ringing, then the table underneath it
  ring(ac, out, at, 2150 * pitch, level * 0.3, 0.045)
  ring(ac, out, at, 1240 * pitch, level * 0.28, 0.06)
  ring(ac, out, at, 185 * pitch, level * 0.75, 0.11)
}

// Schedule one tile landing. Separate from playTileSound so it can be rendered offline.
export function tileSound(ac, at, { slam = false } = {}) {
  const pitch = 0.94 + Math.random() * 0.12 // no two tiles sound quite the same
  const level = slam ? 0.4 : 0.28
  hit(ac, ac.destination, at, level, pitch)
  hit(ac, ac.destination, at + 0.055, level * 0.28, pitch * 1.08) // the other edge settling
}

export function playTileSound({ delay = 0, slam = false } = {}) {
  if (muted || !ctx || ctx.state !== 'running') return
  tileSound(ctx, ctx.currentTime + delay, { slam })
}
