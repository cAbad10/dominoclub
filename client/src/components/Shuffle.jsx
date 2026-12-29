import React, { useEffect, useRef } from 'react'
import { DEAL_MS, SHUFFLE_MS } from '../game/shuffle'
import { playShuffleSound } from '../game/sound'

const TILES = 55
const PER_PLAYER = 10
const STEPS = 16 // points along each tile's path; smooth enough at this speed

// Where a dealt tile slides off to, as a share of the table size from its centre
const OFF_TABLE = { bottom: [0, 0.68], top: [0, -0.68], left: [-0.68, 0], right: [0.68, 0] }

// Tiles are washed in circles, some each way, drifting between the left and
// right hand so the whole pile mixes
function washPath() {
  const start = Math.random() * Math.PI * 2
  const turns = (Math.random() < 0.5 ? 1 : -1) * (1.1 + Math.random() * 0.7) * Math.PI * 2
  const reach = 0.05 + Math.sqrt(Math.random()) * 0.2
  const drift = Math.random() * Math.PI * 2
  const spin = (Math.random() - 0.5) * 900
  const tilt = Math.random() * 360
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS
    const eased = t * t * (3 - 2 * t)
    const side = Math.sin(drift + eased * Math.PI * 1.5) // -1 left hand, 1 right hand
    const angle = start + eased * turns
    const r = reach * (1 + 0.25 * Math.sin(t * Math.PI * 4 + drift))
    return {
      x: side * 0.15 + Math.cos(angle) * r,
      y: Math.sin(angle) * r * 1.25,
      rot: tilt + spin * eased,
    }
  })
}

// In cqw (hundredths of the table's width), so it follows the table if it is resized
const place = (p, scale = 1) =>
  `translate(${(p.x * 100).toFixed(1)}cqw, ${(p.y * 100).toFixed(1)}cqw) rotate(${p.rot.toFixed(1)}deg) scale(${scale})`

// Face-down tiles shuffled on the table, then dealt to each seat in turn order.
// Only for show: the hands were already dealt when the round started.
export default function Shuffle({ seats }) {
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    const total = SHUFFLE_MS + DEAL_MS
    const dealt = seats.length * PER_PLAYER
    const slide = 280
    const gap = (DEAL_MS - slide) / dealt

    const moves = [...el.children].map((tile, i) => {
      const path = washPath()
      const last = path[STEPS]
      const frames = path.map((p, k) => ({ transform: place(p), offset: (k / STEPS) * SHUFFLE_MS / total }))
      if (i < dealt) {
        const [x, y] = OFF_TABLE[seats[i % seats.length]]
        const from = SHUFFLE_MS + i * gap
        frames.push({ transform: place(last), offset: from / total, easing: 'ease-in' })
        frames.push({ transform: place({ x, y, rot: last.rot + 90 }), offset: (from + slide) / total })
        frames.push({ transform: place({ x, y, rot: last.rot + 90 }), offset: 1 })
      } else {
        // The tiles nobody drew are put away
        frames.push({ transform: place(last), opacity: 1, offset: (total - slide) / total })
        frames.push({ transform: place(last, 0.8), opacity: 0, offset: 1 })
      }
      return tile.animate(frames, { duration: total, fill: 'both' })
    })
    const silence = playShuffleSound()
    return () => { moves.forEach(m => m.cancel()); silence() }
  }, [])

  return (
    <div className="shuffle" ref={ref} aria-hidden="true">
      {Array.from({ length: TILES }, (_, i) => <div key={i} className="shuffle-tile" style={{ zIndex: TILES - i }} />)}
    </div>
  )
}
