import React, { useEffect, useRef, useState } from 'react'
import { EMOTES, EMOTE_COOLDOWN_MS } from '../game/emotes'
import { isMuted, setMuted } from '../game/sound'

export function SoundButton() {
  const [off, setOff] = useState(isMuted)
  return (
    <button className="table-btn sound-btn" aria-label="Sound" aria-pressed={!off} onClick={() => { setMuted(!off); setOff(!off) }}>
      {off ? '🔇' : '🔊'}
    </button>
  )
}

export function EmotePicker({ onEmote }) {
  const [open, setOpen] = useState(false)
  const [resting, setResting] = useState(false)
  const rootRef = useRef(null)
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!open) return
    const away = e => { if (!rootRef.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  function send(id) {
    onEmote(id)
    setOpen(false)
    setResting(true)
    timer.current = setTimeout(() => setResting(false), EMOTE_COOLDOWN_MS)
  }

  return (
    <div className="emote-picker" ref={rootRef}>
      {open && (
        <div className="emote-tray">
          {EMOTES.map(e => <button key={e.id} className="table-btn" aria-label={e.label} onClick={() => send(e.id)}>{e.icon}</button>)}
        </div>
      )}
      <button className="table-btn" aria-label="Send a reaction" aria-expanded={open} disabled={resting} onClick={() => setOpen(o => !o)}>🙂</button>
    </div>
  )
}

// Shown at the edge of the table where that player sits
export function EmoteBubble({ seat, name, emote }) {
  const e = EMOTES.find(x => x.id === emote.id)
  if (!e) return null
  return (
    <div key={emote.key} className={`emote-bubble ${seat}`} role="status">
      <span className="emote-icon" aria-label={e.label}>{e.icon}</span>
      <span className="emote-name">{name}</span>
    </div>
  )
}
