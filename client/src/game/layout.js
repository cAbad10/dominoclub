// Board layout: turns the chain into fixed positions on a square table.
//
// The opening tile sits at (0, 0). The right arm runs right, turns down at the
// edge and starts a new line heading back; the left arm mirrors it, turning up.
// Each arm therefore owns its own half of the table and they never collide.
//
// A tile's position depends only on the tiles played before it, so pieces
// already on the table never move when a new one is played.

export const TILE_SHORT = 34 // matches Domino size="normal"
export const TILE_LONG = 63
const GAP = 3
const ROW_HALF = 230 // how far from centre a line may run before it turns
const BOARD_SPAN = 560 // table side, in layout units
const VIEW_PAD = 10
const SIDE_LIMIT = BOARD_SPAN / 2 - VIEW_PAD

const isDouble = e => e.tile[0] === e.tile[1]

function box(cx, cy, horizontal) {
  const w = horizontal ? TILE_LONG : TILE_SHORT
  const h = horizontal ? TILE_SHORT : TILE_LONG
  return { x: cx - w / 2, y: cy - h / 2, w, h, horizontal }
}

// Work in "outward" coordinates: `out` is +1 for the right arm (right, then
// down) and -1 for the left arm (left, then up). Everything is computed for the
// right arm and multiplied by `out` at the end.
function placeNext(arm, double) {
  const { edge, dir, rowY, lastHalfH, corner } = arm

  // A double straight after a corner goes across the end of the corner tile.
  // The new line then starts from the double.
  if (double && corner) {
    const cx = Math.max(TILE_LONG / 2 - SIDE_LIMIT, Math.min(SIDE_LIMIT - TILE_LONG / 2, corner.cx))
    const cy = corner.end + GAP + TILE_SHORT / 2
    return {
      cx, cy, horizontal: true, back: dir < 0,
      arm: { edge: cx + dir * (TILE_LONG / 2), dir, rowY: cy, lastHalfH: TILE_SHORT / 2 },
    }
  }

  const len = double ? TILE_SHORT : TILE_LONG
  // Doubles are narrow and may overhang the limit, so the turn itself is always
  // made with a regular tile (two doubles can never be adjacent).
  const limit = ROW_HALF + (double ? TILE_SHORT + GAP : 0)
  const far = edge + dir * (GAP + len)

  if (far * dir <= limit) {
    return {
      cx: edge + dir * (GAP + len / 2), cy: rowY, horizontal: !double, back: dir < 0,
      arm: { edge: far, dir, rowY, lastHalfH: (double ? TILE_LONG : TILE_SHORT) / 2 },
    }
  }

  // Corner: stand the tile under the outer end of the last one. The next line
  // starts beside its far half, heading back the other way.
  const top = rowY + lastHalfH + GAP
  return {
    cx: edge - dir * (TILE_SHORT / 2), cy: top + TILE_LONG / 2, horizontal: false, back: false,
    arm: {
      edge: edge - dir * TILE_SHORT, dir: -dir,
      rowY: top + TILE_LONG - TILE_SHORT / 2, lastHalfH: TILE_LONG / 2,
      corner: { cx: edge - dir * (TILE_SHORT / 2), end: top + TILE_LONG },
    },
  }
}

function layArm(entries, out, startEdge, startHalfH) {
  let arm = { edge: startEdge, dir: 1, rowY: 0, lastHalfH: startHalfH }
  const items = entries.map(entry => {
    const p = placeNext(arm, isDouble(entry))
    arm = p.arm
    return {
      entry,
      ...box(p.cx * out, p.cy * out, p.horizontal),
      // Lines heading back read in reverse, so matching pips still touch
      pips: p.back ? [entry.eR, entry.eL] : [entry.eL, entry.eR],
    }
  })
  const next = placeNext(arm, false)
  return { items, slot: box(next.cx * out, next.cy * out, next.horizontal) }
}

// → { items, slots: { left, right }, view: { cx, cy, span } }
// slots are where the next tile lands on each end; view is the square to show.
export function layoutChain(chain) {
  if (!chain.length) return { items: [], slots: null, view: { cx: 0, cy: 0, span: BOARD_SPAN } }

  // The opening tile is the only entry without a `side`
  const pivotIdx = Math.max(0, chain.findIndex(e => !e.side))
  const pivot = chain[pivotIdx]
  const pivotBox = box(0, 0, !isDouble(pivot))

  const right = layArm(chain.slice(pivotIdx + 1), 1, pivotBox.w / 2, pivotBox.h / 2)
  const left = layArm(chain.slice(0, pivotIdx).reverse(), -1, pivotBox.w / 2, pivotBox.h / 2)
  const items = [
    ...left.items.reverse(),
    { entry: pivot, ...pivotBox, pips: [pivot.eL, pivot.eR] },
    ...right.items,
  ]
  const slots = { left: left.slot, right: right.slot }

  // The table stays put until a very long chain needs more room
  const all = [...items, slots.left, slots.right]
  const minY = Math.min(...all.map(b => b.y)) - VIEW_PAD
  const maxY = Math.max(...all.map(b => b.y + b.h)) + VIEW_PAD
  const span = Math.max(BOARD_SPAN, maxY - minY)
  const cy = Math.max(maxY - span / 2, Math.min(minY + span / 2, 0))
  return { items, slots, view: { cx: 0, cy, span } }
}
