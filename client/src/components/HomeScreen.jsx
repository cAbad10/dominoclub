import React, { useState } from 'react'
import { THEMES, applyTheme, readTheme } from '../theme'
import AccountPanel from './AccountPanel'

export default function HomeScreen({ onCreate, onJoin, onDemo, savedCode, onRejoin, account }) {
  const [theme, setTheme] = useState(readTheme)

  return (
    <div className="screen">
      <div style={{ textAlign: 'center' }}>
        <div className="logo">DOMI<em>NÓ</em></div>
        <div className="sub">Cuban Rules · Real-time Multiplayer</div>
      </div>
      <AccountPanel account={account} />
      {savedCode && (
        <button className="btn bp" style={{ maxWidth: 380, margin: '0 0 1rem' }} onClick={onRejoin}>
          Rejoin your game ({savedCode})
        </button>
      )}
      <div className="home-grid">
        <div className="hcard" onClick={onCreate}>
          <div className="hci">🎯</div>
          <div className="hct">Create Room</div>
          <div className="hcd">Host a new lobby</div>
        </div>
        <div className="hcard" onClick={onJoin}>
          <div className="hci">🚪</div>
          <div className="hct">Join Room</div>
          <div className="hcd">Enter a room code</div>
        </div>
      </div>
      <button className="btn bs" style={{ maxWidth: 190, marginTop: '1rem' }} onClick={onDemo}>
        ▶ Play vs Bots
      </button>
      <div className="look">
        Look
        <div className="pills">
          {THEMES.map(t => (
            <button key={t.id} className={'pill ' + (theme === t.id ? 'on' : '')} aria-pressed={theme === t.id} onClick={() => { applyTheme(t.id); setTheme(t.id) }}>{t.label}</button>
          ))}
        </div>
      </div>
    </div>
  )
}
