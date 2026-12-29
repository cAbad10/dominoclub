import React, { useState } from 'react'
import { isMuted, setMuted } from '../game/sound'

export default function SoundButton() {
  const [off, setOff] = useState(isMuted)
  return (
    <button className="table-btn sound-btn" aria-label="Sound" aria-pressed={!off} onClick={() => { setMuted(!off); setOff(!off) }}>
      {off ? '🔇' : '🔊'}
    </button>
  )
}
