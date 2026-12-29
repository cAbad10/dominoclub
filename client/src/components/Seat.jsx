import React from 'react'
import { EMOTES } from '../game/emotes'
import { sideColor } from '../game/scoring'

// A player at their edge of the table.
export default function Seat({ seat, player, face, isTurn, tiles, emote, speech }) {
  const away = player.connected === false
  const shown = emote && EMOTES.find(e => e.id === emote.id)
  const left = `${tiles} ${tiles === 1 ? 'tile' : 'tiles'} left`

  return (
    <div className={`seat ${seat} ${isTurn ? 'turn' : ''} ${away ? 'away' : ''}`} style={{ '--side': sideColor(player.team) }}>
      <div className="seat-face"><img src={face.src} alt="" draggable={false} /></div>
      <div className="seat-name">
        <span>{player.name}</span>
        {tiles != null && (
          <b className={`seat-count ${tiles === 1 ? 'last' : ''}`} role="img" aria-label={left} title={left}>
            <span className="mini-tile" />{tiles}
          </b>
        )}
        {away && <small>away</small>}
      </div>
      {speech && !shown && (
        <div key={speech.ts} className="speech" style={{ '--show': `${speech.ms}ms` }} aria-hidden="true"><span>{speech.text}</span></div>
      )}
      {shown && <div key={emote.key} className="emote-bubble" role="status" aria-label={`${player.name}: ${shown.label}`}>{shown.icon}</div>}
    </div>
  )
}
