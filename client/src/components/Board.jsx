import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Domino from './Domino'
import { layoutChain } from '../game/layout'
import { playTileSound } from '../game/sound'

// Direction a tile flies in from, by the seat of whoever played it
const SEAT_OFFSET = {
  bottom: [0, 320], left: [-320, 0], top: [0, -320], right: [320, 0],
}

// ── END DROP ZONE ─────────────────────────────────────────────────────────────
// Outlines the exact spot where the next tile on this end will land
function EndZone({ side, slot, value, active, onDrop, onClick }) {
  const [over, setOver] = useState(false)
  return (
    <div
      className={`end-zone ${active ? 'on' : ''} ${active && over ? 'over' : ''}`}
      onDragOver={e => { if (active) { e.preventDefault(); setOver(true) } }}
      onDragLeave={() => setOver(false)}
      onDrop={e => {
        e.preventDefault(); setOver(false); if (!active) return
        try { const d = JSON.parse(e.dataTransfer.getData('text/plain')); if (d?.tile) onDrop(d.tile, side) } catch (_) {}
      }}
      onClick={() => { if (active) onClick(side) }}
      style={{ left: slot.x, top: slot.y, width: slot.w, height: slot.h }}
    >
      {value}
    </div>
  )
}

// ── SQUARE TABLE ──────────────────────────────────────────────────────────────
export default function Board({ chain, roundOver, lastTile, lastSeat, ends, canL, canR, onDrop, onEndClick, background, seats, children }) {
  const wrapRef = useRef(null)
  const [size, setSize] = useState(0)

  useLayoutEffect(() => {
    const el = wrapRef.current
    const measure = () => setSize(Math.max(0, Math.min(el.clientWidth, el.clientHeight)))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Clack as each new tile lands. Catching up after a reconnect stays silent.
  const tilesHeard = useRef(chain.length)
  useEffect(() => {
    const isNewTile = chain.length === tilesHeard.current + 1
    tilesHeard.current = chain.length
    if (!isNewTile) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    playTileSound({ delay: still ? 0 : 0.2, slam: roundOver })
  }, [chain.length])

  const { items, slots, view } = layoutChain(chain)
  // Keep the tiles clear of the frame, and on phones of the players at each side
  const margin = window.innerWidth <= 520 ? 32 : 18
  const scale = Math.max(0, size - margin * 2) / view.span
  const [fx, fy] = SEAT_OFFSET[lastSeat] || [0, 0]

  return (
    <div className="board-wrap" ref={wrapRef}>
      <div className="board-box">
      <div className="board" style={{ width: size, height: size }}>
        {background}
        {children && <div className="board-center">{children}</div>}
        <div
          className="board-tiles"
          style={{ transform: `scale(${scale}) translate(${-view.cx}px, ${-view.cy}px)` }}
        >
          {slots && (
            <>
              <EndZone side="left" slot={slots.left} value={ends.L} active={canL} onDrop={onDrop} onClick={onEndClick} />
              <EndZone side="right" slot={slots.right} value={ends.R} active={canR} onDrop={onDrop} onClick={onEndClick} />
            </>
          )}
          {items.map(({ entry, x, y, horizontal, pips }) => {
            const [a, b] = entry.tile
            const isLast = !!lastTile && lastTile[0] === a && lastTile[1] === b
            return (
              <div
                key={`${a}-${b}`}
                className={`board-tile ${isLast ? 'last' : ''}`}
                style={{ left: x, top: y, '--fx': `${fx}px`, '--fy': `${fy}px` }}
              >
                <Domino tile={pips} horizontal={horizontal} onBoard />
              </div>
            )
          })}
        </div>
      </div>
      {seats}
      </div>
    </div>
  )
}
