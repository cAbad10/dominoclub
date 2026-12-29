import React, { useEffect, useRef, useState } from 'react'
import { EMOTES, EMOTE_COOLDOWN_MS } from '../game/emotes'
import { sideColor } from '../game/scoring'

// A player at their edge of the table. Your own avatar (the one given onEmote) opens the reactions.
export default function Seat({ seat, player, face, isTurn, showTeam, tiles, emote, speech, onEmote }) {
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

  const away = player.connected === false
  const shown = emote && EMOTES.find(e => e.id === emote.id)
  const img = <img src={face.src} alt="" draggable={false} />
  const left = `${tiles} ${tiles === 1 ? 'tile' : 'tiles'} left`

  return (
    <div ref={rootRef} className={`seat ${seat} ${isTurn ? 'turn' : ''} ${away ? 'away' : ''}`} style={{ '--side': sideColor(player.team) }}>
      {onEmote ? (
        <button className="seat-face" aria-label="Send a reaction" title="Send a reaction" aria-expanded={open} onClick={() => setOpen(o => !o)}>
          {img}<span className="seat-smile" aria-hidden="true">🙂<b>+</b></span>
        </button>
      ) : (
        <div className="seat-face">{img}</div>
      )}
      <div className="seat-name">
        <span>{player.name}</span>
        {showTeam && <i>T{player.team}</i>}
        {tiles != null && (
          <b className={`seat-count ${tiles === 1 ? 'last' : ''}`} role="img" aria-label={left} title={left}>
            <span className="mini-tile" />{tiles}
          </b>
        )}
        {away && <small>away</small>}
      </div>
      {open && (
        <div className="emote-tray">
          {EMOTES.map(e => <button key={e.id} className="table-btn" aria-label={e.label} onClick={() => send(e.id)}>{e.icon}</button>)}
        </div>
      )}
      {speech && !shown && !open && (
        <div key={speech.ts} className="speech" style={{ '--show': `${speech.ms}ms` }} aria-hidden="true"><span>{speech.text}</span></div>
      )}
      {shown && !open && <div key={emote.key} className="emote-bubble" role="status" aria-label={`${player.name}: ${shown.label}`}>{shown.icon}</div>}
    </div>
  )
}
