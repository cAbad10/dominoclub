import React, { useEffect, useRef } from 'react'
import { DEAL_MS, SHUFFLE_MS } from '../game/shuffle'
import { playShuffleSound } from '../game/sound'
import { TILE_L, TILE_W, washPaths } from '../game/wash'

const TILES = 55
const PER_PLAYER = 10
const SLIDE_MS = 480 // one tile's trip to its player

// Where a dealt tile slides off to, in table widths from the centre
const OFF_TABLE = { bottom: [0, 0.62], top: [0, -0.62], left: [-0.62, 0], right: [0.62, 0] }

// In cqw (hundredths of the table's width), so it follows the table if it is resized
const place = ({ x, y, a }, scale = 1) =>
  `translate(${(x * 100).toFixed(2)}cqw, ${(y * 100).toFixed(2)}cqw) rotate(${a.toFixed(3)}rad) scale(${scale})`

// Everyone draws in turn, each taking the tile nearest to them
function draw(resting, seats) {
  const left = new Set(resting.keys())
  return Array.from({ length: seats.length * PER_PLAYER }, (_, turn) => {
    const seat = seats[turn % seats.length]
    const [sx, sy] = OFF_TABLE[seat]
    let tile = -1, best = Infinity
    for (const i of left) {
      const d = Math.hypot(resting[i].x - sx, resting[i].y - sy)
      if (d < best) { best = d; tile = i }
    }
    left.delete(tile)
    return { tile, seat }
  })
}

// Face-down tiles shuffled on the table, then dealt to each seat in turn order.
// Only for show: the hands were already dealt when the round started.
export default function Shuffle({ seats }) {
  const ref = useRef(null)

  useEffect(() => {
    const total = SHUFFLE_MS + DEAL_MS
    const paths = washPaths(TILES, SHUFFLE_MS / 1000)
    const resting = paths.map(p => p[p.length - 1])
    const drawn = draw(resting, seats)
    const gap = (DEAL_MS - SLIDE_MS) / drawn.length

    const moves = [...ref.current.children].map((el, i) => {
      const end = resting[i]
      const frames = paths[i].map((p, k, all) => ({ transform: place(p), offset: (k / (all.length - 1)) * SHUFFLE_MS / total }))
      const turn = drawn.findIndex(d => d.tile === i)
      if (turn >= 0) {
        const [x, y] = OFF_TABLE[drawn[turn].seat]
        const from = SHUFFLE_MS + turn * gap
        // slides out keeping some of its line, straightening up on the way
        const goal = { x: x || end.x * 0.35, y: y || end.y * 0.35, a: Math.round(end.a / Math.PI) * Math.PI }
        frames.push({ transform: place(end), offset: from / total, easing: 'cubic-bezier(.45, 0, .7, .6)' })
        frames.push({ transform: place(goal), offset: (from + SLIDE_MS) / total })
        frames.push({ transform: place(goal), offset: 1 })
      } else {
        // The tiles nobody drew are put away
        frames.push({ transform: place(end), opacity: 1, offset: (total - 350) / total })
        frames.push({ transform: place(end, 0.85), opacity: 0, offset: 1 })
      }
      return el.animate(frames, { duration: total, fill: 'both' })
    })
    const silence = playShuffleSound()
    return () => { moves.forEach(m => m.cancel()); silence() }
  }, [])

  return (
    <div className="shuffle" ref={ref} aria-hidden="true" style={{ '--w': `${TILE_W * 100}cqw`, '--l': `${TILE_L * 100}cqw` }}>
      {Array.from({ length: TILES }, (_, i) => <div key={i} className="shuffle-tile" />)}
    </div>
  )
}
