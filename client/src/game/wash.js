// How the tiles move while they are shuffled: a small physics simulation of two
// unseen hands sweeping flat tiles around, which push and turn one another.
// Lengths are shares of the table's width, measured from its centre.

export const TILE_W = 0.052
export const TILE_L = 0.097
const WALL = 0.47        // tiles stay inside this
const PALM = 0.17        // reach of a hand
const GATHER = 2.2       // how strongly hands pull tiles back towards the middle
const STEP = 1 / 60
const KEEP_EVERY = 2     // 30 positions a second; the browser smooths between them

// A tile collides as two circles, one per half
const HALF_R = TILE_W / 2 + 0.0015
const HALF_AT = TILE_L / 2 - TILE_W / 2
const REACH = 2 * (HALF_AT + HALF_R)
const TURN = 1 / (HALF_AT * HALF_AT + (TILE_W ** 2 + TILE_L ** 2) / 12) // how easily a push turns it

const smooth = (from, to, x) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

// Move the point at (rx, ry) from the tile's centre by (dx, dy), turning the tile with it
function nudge(t, rx, ry, dx, dy) {
  t.x += dx
  t.y += dy
  t.a += (rx * dy - ry * dx) * TURN * 0.5
}

function separate(tiles) {
  for (let i = 0; i < tiles.length; i++) {
    const p = tiles[i]
    for (let j = i + 1; j < tiles.length; j++) {
      const q = tiles[j]
      if (Math.abs(p.x - q.x) > REACH || Math.abs(p.y - q.y) > REACH) continue
      for (const s of [-1, 1]) for (const u of [-1, 1]) {
        const px = -Math.sin(p.a) * HALF_AT * s, py = Math.cos(p.a) * HALF_AT * s
        const qx = -Math.sin(q.a) * HALF_AT * u, qy = Math.cos(q.a) * HALF_AT * u
        const dx = q.x + qx - p.x - px, dy = q.y + qy - p.y - py
        const d = Math.hypot(dx, dy)
        if (d >= 2 * HALF_R || d < 1e-6) continue
        const push = (2 * HALF_R - d) * 0.45 / d
        nudge(p, px, py, -dx * push, -dy * push)
        nudge(q, qx, qy, dx * push, dy * push)
      }
    }
    for (const s of [-1, 1]) {
      const px = -Math.sin(p.a) * HALF_AT * s, py = Math.cos(p.a) * HALF_AT * s
      const lim = WALL - HALF_R
      const x = p.x + px, y = p.y + py
      const dx = Math.max(-lim, Math.min(lim, x)) - x, dy = Math.max(-lim, Math.min(lim, y)) - y
      if (dx || dy) nudge(p, px, py, dx, dy)
    }
  }
}

// Returns one path per tile: [{ x, y, a }] evenly spaced over `seconds`, a in radians
export function washPaths(count, seconds) {
  const tiles = Array.from({ length: count }, (_, i) => {
    // sunflower pattern: an even, loose pile
    const r = 0.4 * Math.sqrt((i + 0.5) / count), at = i * 2.39996
    return { x: Math.cos(at) * r, y: Math.sin(at) * r, a: Math.random() * Math.PI * 2, vx: 0, vy: 0, va: 0 }
  })
  for (let i = 0; i < 60; i++) separate(tiles)

  // The hands circle opposite ways, wandering a little so no two shuffles match
  const hands = [-1, 1].map(side => ({ side, at: Math.random() * 6.28, speed: 6 + Math.random(), wander: Math.random() * 6.28 }))
  const where = (h, t) => {
    const angle = h.at + h.side * h.speed * t
    const w = h.wander + t * 1.9
    return [h.side * 0.17 + Math.cos(angle) * 0.14 + Math.cos(w) * 0.05, Math.sin(angle) * 0.22 + Math.sin(w * 1.3) * 0.06]
  }

  const steps = Math.round(seconds / STEP)
  const paths = tiles.map(t => [{ x: t.x, y: t.y, a: t.a }])
  for (let n = 1; n <= steps; n++) {
    const time = n * STEP
    // hands press down at the start and lift off before the end
    const press = smooth(0, 0.35, time) * (1 - smooth(seconds - 0.7, seconds - 0.25, time))
    const palms = hands.map(h => {
      const [x, y] = where(h, time), [ox, oy] = where(h, time - STEP)
      return { x, y, vx: (x - ox) / STEP, vy: (y - oy) / STEP }
    })
    for (const t of tiles) {
      for (const h of palms) for (const s of [-1, 1]) {
        const rx = -Math.sin(t.a) * HALF_AT * s, ry = Math.cos(t.a) * HALF_AT * s
        const grip = press * 0.3 * (1 - smooth(PALM * 0.5, PALM, Math.hypot(t.x + rx - h.x, t.y + ry - h.y)))
        if (!grip) continue
        const dx = (h.vx - t.x * GATHER - (t.vx - t.va * ry)) * grip, dy = (h.vy - t.y * GATHER - (t.vy + t.va * rx)) * grip
        t.vx += dx
        t.vy += dy
        t.va += (rx * dy - ry * dx) * TURN * 0.5
      }
      t.ox = t.x; t.oy = t.y; t.oa = t.a
      t.x += t.vx * STEP
      t.y += t.vy * STEP
      t.a += t.va * STEP
    }
    for (let i = 0; i < 4; i++) separate(tiles)
    // A loose pull inwards, as arms sweep stray tiles back into the pile
    for (const t of tiles) {
      const r = Math.hypot(t.x, t.y)
      if (r > 0.34) { const back = press * (r - 0.34) * 0.06 / r; t.x -= t.x * back; t.y -= t.y * back }
    }
    // Friction with the table; stronger once the hands have gone, so all is still by the end
    const slide = 0.94 - 0.1 * smooth(seconds - 0.5, seconds, time)
    for (const t of tiles) {
      t.vx = (t.x - t.ox) / STEP * slide
      t.vy = (t.y - t.oy) / STEP * slide
      t.va = (t.a - t.oa) / STEP * slide * 0.96
    }
    if (n % KEEP_EVERY === 0) tiles.forEach((t, i) => paths[i].push({ x: t.x, y: t.y, a: t.a }))
  }
  return paths
}
