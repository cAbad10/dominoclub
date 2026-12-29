import React, { useEffect, useRef, useState } from 'react'
import { EMOTES, EMOTE_COOLDOWN_MS } from '../game/emotes'

// The button in the corner that rolls out the reactions
export default function Reactions({ onEmote }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const sentAt = useRef(0)

  useEffect(() => {
    if (!open) return
    const away = e => { if (!rootRef.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  function send(id) {
    setOpen(false)
    if (Date.now() - sentAt.current < EMOTE_COOLDOWN_MS) return
    sentAt.current = Date.now()
    onEmote(id)
  }

  return (
    <div ref={rootRef} className="reactions">
      <button className="table-btn react-btn" aria-label="Send a reaction" title="Send a reaction" aria-expanded={open} onClick={() => setOpen(o => !o)}>🙂</button>
      {open && (
        <div className="emote-tray">
          {EMOTES.map(e => <button key={e.id} className="table-btn" aria-label={e.label} onClick={() => send(e.id)}>{e.icon}</button>)}
        </div>
      )}
    </div>
  )
}
