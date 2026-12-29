import React, { useEffect, useRef, useState } from 'react'
import Domino from './Domino'
import { sideColor } from '../game/scoring'

const SWIPE_CLOSE_PX = 40

function PlayRow({ player, isMe, move, number }) {
  return (
    <div className="play-row">
      {number && <span className="play-num">{number}</span>}
      <span className="play-who" style={{ color: sideColor(player?.team) }}>{isMe ? 'You' : player?.name || 'Player'}</span>
      {!move ? <span className="play-none">Not yet</span>
        : move.type === 'pass' ? <span className="play-none">Passed</span>
        : <Domino tile={move.tile} size="mini" horizontal onBoard />}
    </div>
  )
}

// Everyone's latest play, then the whole round, newest first
function Plays({ players, myId, log }) {
  const lastOf = id => log.findLast(m => m.playerId === id)
  return (
    <div className="chat-body">
      <div className="chat-head">Last play</div>
      {players.map(p => <PlayRow key={p.id} player={p} isMe={p.id === myId} move={lastOf(p.id)} />)}
      <div className="chat-head">This round</div>
      {!log.length && <div className="chat-empty">No tiles played yet</div>}
      {log.map((move, i) => (
        <PlayRow key={i} number={i + 1} move={move} isMe={move.playerId === myId} player={players.find(p => p.id === move.playerId)} />
      )).reverse()}
    </div>
  )
}

// Bot games: say where chatting works instead of leaving it out
function NobodyToChat() {
  return (
    <div className="chat-body chat-empty">
      You're playing bots, so there's nobody to chat with here. Create a room and invite friends to chat at the table.
    </div>
  )
}

function Messages({ chat, players, myId, onSend }) {
  const [text, setText] = useState('')
  const bodyRef = useRef(null)
  useEffect(() => { bodyRef.current.scrollTop = bodyRef.current.scrollHeight }, [chat.length])

  async function submit(e) {
    e.preventDefault()
    const message = text.trim()
    if (message && await onSend(message)) setText(t => (t.trim() === message ? '' : t))
  }

  return (
    <>
      <div className="chat-body" ref={bodyRef} role="log">
        {!chat.some(m => !m.system) && <div className="chat-empty">Say hello to the table</div>}
        {chat.filter(m => !m.system).map((m, i) => (
          <div key={i} className="chat-msg">
            <b style={{ color: sideColor(players.find(p => p.id === m.playerId)?.team) }}>{m.playerId === myId ? 'You' : m.from}</b> {m.text}
          </div>
        ))}
      </div>
      <form className="chat-form" onSubmit={submit}>
        <input className="fi" aria-label="Message" placeholder="Message the table" maxLength={200} value={text} onChange={e => setText(e.target.value)} />
        <button className="btn bp bsm" type="submit" disabled={!text.trim()}>Send</button>
      </form>
    </>
  )
}

// Bubble in the corner of the table. Opens the chat and the list of plays.
// Bot games have nobody to talk to (no onSend), so they open on the plays.
export default function ChatPanel({ chat = [], log = [], players, myId, onSend, open, setOpen }) {
  const [tab, setTab] = useState(onSend ? 'chat' : 'plays')
  const newest = chat.findLast(m => m.ts) // notices like "Ana joined" have no time
  const reading = open && tab === 'chat'

  // Messages newer than this are unread
  const [readTs, setReadTs] = useState(newest?.ts || 0)
  const unread = chat.filter(m => m.ts > readTs && m.playerId !== myId).length
  useEffect(() => { if (reading && newest?.ts) setReadTs(newest.ts) }, [reading, newest?.ts])

  // Swipe the top of the panel down to put it away. Listens on the window,
  // since the finger soon leaves the header.
  const stopSwipe = useRef(null)
  useEffect(() => () => stopSwipe.current?.(), [])
  function startSwipe(e) {
    const from = e.clientY
    const move = m => {
      if (m.clientY - from < SWIPE_CLOSE_PX) return
      stop()
      setOpen(false)
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
    }
    stopSwipe.current?.()
    stopSwipe.current = stop
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  const label = 'Chat and plays'
  return (
    <>
      {open && (
        <section className="chat-panel" aria-label={label}>
          <div className="chat-tabs" onPointerDown={startSwipe}>
            <button className={`pill ${tab === 'chat' ? 'on' : ''}`} aria-pressed={tab === 'chat'} onClick={() => setTab('chat')}>Chat{unread > 0 && ` (${unread})`}</button>
            <button className={`pill ${tab === 'plays' ? 'on' : ''}`} aria-pressed={tab === 'plays'} onClick={() => setTab('plays')}>Plays</button>
            <button className="chat-close" aria-label="Close" onClick={() => setOpen(false)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 9l7 7 7-7" /></svg>
            </button>
          </div>
          {tab === 'plays' ? <Plays players={players} myId={myId} log={log} />
            : onSend ? <Messages chat={chat} players={players} myId={myId} onSend={onSend} />
            : <NobodyToChat />}
        </section>
      )}
      {!open && (
        <button className="table-btn chat-btn" aria-label={unread ? `${label}, ${unread} new` : label} onClick={() => { if (unread) setTab('chat'); setOpen(true) }}>
          💬{unread > 0 && <span className="chat-unread">{unread > 9 ? '9+' : unread}</span>}
        </button>
      )}
    </>
  )
}
