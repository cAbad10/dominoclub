import React, { useEffect, useRef, useState } from 'react'
import Board from './Board'
import Domino from './Domino'
import { SoundButton, EmotePicker, EmoteBubble } from './TableControls'
import { canPlayTile, getChainEnds, tileMatchesEnd } from '../game/engine'
import { getSides, sideColor } from '../game/scoring'

// ── FELT CANVAS ───────────────────────────────────────────────────────────────
function FeltCanvas() {
  const ref = useRef(null)
  useEffect(() => {
    function draw() {
      const c = ref.current; if (!c) return
      const p = c.parentElement; if (!p) return
      c.width = p.offsetWidth; c.height = p.offsetHeight
      const ctx = c.getContext('2d'), W = c.width, H = c.height
      // Wood-like felt background
      ctx.fillStyle = getComputedStyle(c).getPropertyValue('--felt').trim(); ctx.fillRect(0, 0, W, H)
      if (document.documentElement.dataset.theme === 'tropical') return drawPatioTable(ctx, W, H)
      ctx.strokeStyle = 'rgba(255,255,255,0.022)'; ctx.lineWidth = 1
      for (let x = 0; x < W; x += 32) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,H); ctx.stroke() }
      for (let y = 0; y < H; y += 32) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke() }
      ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 2
      ctx.beginPath(); ctx.ellipse(W/2,H/2,W*.38,H*.4,0,0,Math.PI*2); ctx.stroke()
      ;[[18,18],[W-18,18],[18,H-18],[W-18,H-18]].forEach(([cx,cy])=>{
        ctx.strokeStyle='rgba(255,255,255,0.06)'; ctx.lineWidth=1.5
        ctx.beginPath(); ctx.arc(cx,cy,9,0,Math.PI*2); ctx.stroke()
        ctx.beginPath(); ctx.arc(cx,cy,3,0,Math.PI*2); ctx.stroke()
      })
    }
    draw()
    const ro = new ResizeObserver(draw)
    if (ref.current?.parentElement) ro.observe(ref.current.parentElement)
    return () => ro.disconnect()
  }, [])
  return <canvas ref={ref} style={{position:'absolute',inset:0,width:'100%',height:'100%'}} />
}

// Tropical look: lamp-lit cloth with a rosette taken from Cuban floor tiles
function drawPatioTable(ctx, W, H) {
  const light = ctx.createRadialGradient(W/2, H/2, 0, W/2, H/2, W*.72)
  light.addColorStop(0, 'rgba(120,235,205,0.20)'); light.addColorStop(1, 'rgba(0,14,22,0.42)')
  ctx.fillStyle = light; ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = 'rgba(255,196,110,0.30)'; ctx.lineWidth = 1.5
  ctx.strokeRect(12, 12, W-24, H-24)
  ctx.save(); ctx.translate(W/2, H/2)
  ctx.strokeStyle = 'rgba(255,214,150,0.13)'
  for (const [r, petals] of [[W*.40, 16], [W*.25, 8]]) {
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI*2); ctx.stroke()
    for (let i = 0; i < petals; i++) {
      ctx.save(); ctx.rotate(i*Math.PI*2/petals)
      const w = r*Math.PI/petals*.95
      ctx.beginPath(); ctx.moveTo(0, -r*.62)
      ctx.quadraticCurveTo(w, -r*.8, 0, -r); ctx.quadraticCurveTo(-w, -r*.8, 0, -r*.62); ctx.stroke()
      ctx.restore()
    }
  }
  ctx.restore()
}

// ── OPPONENT CARD ─────────────────────────────────────────────────────────────
function OppCard({ player, showTeam, isActive, handCount, vertical=false }) {
  if (!player) return null
  const tc = sideColor(player.team)
  const count = handCount||0
  const danger = count===1
  const away = player.connected===false
  const awayTag = away && <div style={{fontSize:'.54rem',fontFamily:'var(--mono)',color:'var(--red)'}}>away</div>
  const show = Math.min(count, vertical?6:9)

  if (vertical) {
    return (
      <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:4,padding:'4px 2px'}}>
        <div style={{width:7,height:7,borderRadius:'50%',background:isActive?'var(--green)':'var(--surf3)',boxShadow:isActive?'0 0 6px var(--green)':'none'}}/>
        <div style={{fontSize:'.6rem',fontWeight:700,fontFamily:'var(--mono)',color:tc,writingMode:'vertical-rl',textOrientation:'mixed',maxHeight:60,overflow:'hidden',whiteSpace:'nowrap'}}>
          {player.name}
        </div>
        {awayTag}
        <div style={{display:'flex',flexDirection:'column',gap:2,alignItems:'center'}}>
          {Array.from({length:show}).map((_,i)=>(
            <div key={i} style={{width:9,height:15,borderRadius:2,background:danger?'#5a1a1a':'var(--surf3)',border:`1px solid ${danger?'var(--red)':'var(--br2)'}`}}/>
          ))}
          {count>show && <div style={{fontSize:'.46rem',color:'var(--tx3)',fontFamily:'var(--mono)'}}>+{count-show}</div>}
        </div>
      </div>
    )
  }

  return (
    <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:4,padding:'4px 8px'}}>
      <div style={{display:'flex',alignItems:'center',gap:5}}>
        <div style={{width:7,height:7,borderRadius:'50%',background:isActive?'var(--green)':'var(--surf3)',boxShadow:isActive?'0 0 6px var(--green)':'none',flexShrink:0}}/>
        <div style={{fontSize:'.7rem',fontWeight:700,fontFamily:'var(--mono)',color:tc,whiteSpace:'nowrap'}}>{player.name}</div>
        {awayTag}
        {showTeam && <div style={{fontSize:'.6rem',fontFamily:'var(--mono)',color:tc,opacity:.6}}>T{player.team}</div>}
      </div>
      <div style={{display:'flex',gap:2,justifyContent:'center',width:'100%'}}>
        {Array.from({length:show}).map((_,i)=>(
          <div key={i} style={{flex:'0 1 15px',minWidth:4,height:9,borderRadius:2,background:danger?'#5a1a1a':'var(--surf3)',border:`1px solid ${danger?'var(--red)':'var(--br2)'}`}}/>
        ))}
        {count>show && <div style={{fontSize:'.48rem',color:'var(--tx3)',fontFamily:'var(--mono)'}}>+{count-show}</div>}
      </div>
    </div>
  )
}

// ── FIRST TILE DROP ZONE ──────────────────────────────────────────────────────
function FirstTileZone({ active, onDrop, onClick }) {
  const [over, setOver] = useState(false)
  return (
    <div
      onDragOver={e=>{e.preventDefault();if(active)setOver(true)}}
      onDragLeave={()=>setOver(false)}
      onDrop={e=>{
        e.preventDefault();setOver(false);if(!active)return
        try{const d=JSON.parse(e.dataTransfer.getData('text/plain'));if(d?.tile)onDrop(d.tile,'left')}catch(_){}
      }}
      onClick={()=>{if(active)onClick()}}
      style={{
        width:70,height:110,
        border:`2px dashed ${over?'var(--gold)':active?'var(--green)':'rgba(255,255,255,0.1)'}`,
        borderRadius:10,
        display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:8,
        cursor:active?'pointer':'default',
        background:over?'rgba(212,168,67,0.1)':active?'rgba(76,175,125,0.06)':'transparent',
        animation:active&&!over?'dp 1.2s infinite':'none',
        transition:'all .15s',
      }}
    >
      <div style={{fontSize:'1.3rem',opacity:active?.7:.2}}>🁣</div>
      <div style={{fontSize:'.58rem',fontFamily:'var(--mono)',color:active?'var(--green)':'rgba(255,255,255,.18)',textAlign:'center',lineHeight:1.5,whiteSpace:'pre-line'}}>
        {active?'Drop first\ntile here':'Waiting...'}
      </div>
    </div>
  )
}

// ── GAME SCREEN ───────────────────────────────────────────────────────────────
export default function GameScreen({ room, myId, myHand, onPlayTile, onPass, onLeave, scoreHistory, emotes, onEmote }) {
  const [selectedIdx, setSelectedIdx] = useState(null)
  const [ghostTile, setGhostTile] = useState(null)
  const [ghostPos, setGhostPos] = useState({x:0,y:0})
  const [showHistory, setShowHistory] = useState(false)

  if (!room?.game || !room?.players || !myId) {
    return (
      <div style={{position:'fixed',inset:0,display:'flex',alignItems:'center',justifyContent:'center',background:'var(--bg)'}}>
        <div style={{color:'var(--tx2)',fontFamily:'var(--mono)',fontSize:'.85rem'}}>Loading...</div>
      </div>
    )
  }

  const game = room.game
  const players = room.players || []
  const chain = game.chain || []
  const scores = game.scores || {}
  const isTeams = room.mode !== 'ffa'
  const sides = getSides(room)
  const sideName = id => sides.find(s=>s.id===id)?.short || ''
  const handCounts = game.handCounts || {}
  const myHandSafe = Array.isArray(myHand) ? myHand : []
  const myPlayer = players.find(p=>p.id===myId)
  const isMyTurn = !game.roundOver && game.currentPlayerId === myId
  const {L, R} = getChainEnds(chain)
  const hasPlayable = myHandSafe.some(t=>canPlayTile(t,chain))
  const isFirst = chain.length === 0

  const myIdx = players.findIndex(p=>p.id===myId)
  // Seats by turn order: 2 players sit across, 3 sit left and right
  const seats = {2:[null,1,null], 3:[1,null,2]}[players.length] || [1,2,3]
  const [leftP, topP, rightP] = seats.map(off => off ? players[(myIdx+off)%players.length]||null : null)

  // Light up the ends the held tile fits, or any playable end if none is held
  const heldTile = ghostTile || (selectedIdx!==null ? myHandSafe[selectedIdx] : null)
  const candidates = heldTile ? [heldTile] : myHandSafe
  const canL = !isFirst && isMyTurn && candidates.some(t=>tileMatchesEnd(t,L))
  const canR = !isFirst && isMyTurn && candidates.some(t=>tileMatchesEnd(t,R))

  // Last move, shown to everyone: who played (or passed) and what
  const lastMove = game.lastMove || null
  const lastPlayer = lastMove && players.find(p=>p.id===lastMove.playerId)
  const seatOf = id => id===myId ? 'bottom' : id===leftP?.id ? 'left' : id===topP?.id ? 'top' : 'right'
  const lastSeat = lastMove && seatOf(lastMove.playerId)
  const showEndBtns = isMyTurn && selectedIdx!==null && !isFirst
  const curName = players.find(p=>p.id===game.currentPlayerId)?.name||'—'
  const lastRound = scoreHistory?.length ? scoreHistory[scoreHistory.length-1] : null
  const isNeedPass = isMyTurn && !hasPlayable && !isFirst

  useEffect(()=>{
    const move = e=>{if(ghostTile) setGhostPos({x:e.clientX,y:e.clientY})}
    document.addEventListener('dragover',move)
    return()=>document.removeEventListener('dragover',move)
  },[ghostTile])

  function handleTileClick(idx) {
    if (!isMyTurn) return
    const tile = myHandSafe[idx]; if(!tile) return
    if (isFirst) { onPlayTile(tile,'left'); setSelectedIdx(null); return }
    if (!canPlayTile(tile,chain)) return
    setSelectedIdx(idx)
    const fL=tileMatchesEnd(tile,L), fR=tileMatchesEnd(tile,R)
    if (fL&&!fR) { onPlayTile(tile,'left'); setSelectedIdx(null) }
    else if (!fL&&fR) { onPlayTile(tile,'right'); setSelectedIdx(null) }
    // else needs end choice — buttons appear
  }

  function handleEndChoice(side) {
    if (selectedIdx===null||!myHandSafe[selectedIdx]) return
    onPlayTile(myHandSafe[selectedIdx],side); setSelectedIdx(null)
  }

  function handleDrop(tile,side) {
    setGhostTile(null); onPlayTile(tile,side); setSelectedIdx(null)
  }

  function startDrag(tile,idx,e) {
    e.dataTransfer.setData('text/plain',JSON.stringify({tile,idx}))
    e.dataTransfer.effectAllowed='move'
    const b=document.createElement('canvas');b.width=1;b.height=1
    e.dataTransfer.setDragImage(b,0,0)
    setGhostTile(tile); setGhostPos({x:e.clientX,y:e.clientY})
  }

  const hint = isMyTurn
    ? isFirst
      ? 'Play the opening tile — drag or tap'
      : hasPlayable
        ? selectedIdx!==null ? 'Choose ← Left or Right →' : 'Drag to ← or → · or tap a tile'
        : ''
    : game.roundOver ? 'Round over' : `Waiting for ${curName}...`

  return (
    <div className="game-wrap">

      {/* ── HEADER ── */}
      <div className="g-hdr">
        <div style={{flexShrink:0}}>
          <button className="btn bs bsm" onClick={onLeave} style={{padding:'.25rem .6rem',fontSize:'.7rem'}}>←</button>
        </div>

        <div style={{flex:1,display:'flex',flexDirection:'column',alignItems:'center',gap:0}}>
          <div className={`g-score-row ${isTeams?'':'singles'}`}>
            {sides.map(s=>(
              <div key={s.id} className="g-team" style={{borderLeft:`3px solid ${sideColor(s.id)}`,color:sideColor(s.id)}}>
                <div className="g-team-label">{s.short}</div>
                <div className="g-team-score">{scores[`t${s.id}`]||0}</div>
              </div>
            ))}
          </div>
          <div className="g-rnd">
            {lastRound
              ? <><em>{lastRound.winTeam?`+${lastRound.points}pts ${sideName(lastRound.winTeam)}`:'No points'}{lastRound.capicu?' ⚡':''}</em> · Rnd {game.roundNum||1} of {room.target||100}</>
              : <>Rnd {game.roundNum||1} · First to {room.target||100}</>
            }
          </div>
        </div>

        <div style={{flexShrink:0,display:'flex',flexDirection:'column',alignItems:'flex-end',gap:2}}>
          <div className={`g-turn ${isTeams?'':'singles'}`}>Turn: <strong>{curName}</strong></div>
          {scoreHistory?.length>0 && (
            <button
              onClick={()=>setShowHistory(h=>!h)}
              style={{background:showHistory?'var(--surf3)':'none',border:'1px solid var(--br)',borderRadius:5,padding:'1px 5px',cursor:'pointer',fontSize:'.52rem',fontFamily:'var(--mono)',color:'var(--tx2)'}}
            >
              {showHistory?'✕':'log'}
            </button>
          )}
        </div>
      </div>

      {/* History dropdown */}
      {showHistory && scoreHistory?.length>0 && (
        <div style={{position:'absolute',top:52,right:0,zIndex:50,background:'var(--surf)',border:'1px solid var(--br2)',borderRadius:'0 0 0 10px',minWidth:220,boxShadow:'0 4px 20px rgba(0,0,0,.5)'}}>
          <div style={{padding:'.35rem .6rem',borderBottom:'1px solid var(--br)'}}>
            <div style={{display:'grid',gridTemplateColumns:`26px repeat(${sides.length}, 1fr) 56px`,fontSize:'.56rem',fontFamily:'var(--mono)',color:'var(--tx3)',textTransform:'uppercase'}}>
              <span>#</span>{sides.map(s=><span key={s.id} style={{color:sideColor(s.id),overflow:'hidden',textOverflow:'ellipsis'}}>{s.short}</span>)}<span>+pts</span>
            </div>
          </div>
          {scoreHistory.map((r,i)=>(
            <div key={i} style={{display:'grid',gridTemplateColumns:`26px repeat(${sides.length}, 1fr) 56px`,padding:'.26rem .6rem',fontSize:'.68rem',fontFamily:'var(--mono)',borderBottom:i<scoreHistory.length-1?'1px solid var(--br)':'none'}}>
              <span style={{color:'var(--tx3)'}}>{r.round}</span>
              {sides.map(s=><span key={s.id} style={{color:r.winTeam===s.id?sideColor(s.id):'var(--tx2)',fontWeight:r.winTeam===s.id?700:400}}>{r.scores[`t${s.id}`]||0}</span>)}
              <span style={{color:'var(--tx3)',fontSize:'.56rem'}}>{r.winTeam?`+${r.points}${r.capicu?'⚡':''}`:r.blocked?'blk':'—'}</span>
            </div>
          ))}
        </div>
      )}

      {/* ── OPPONENT ACROSS (top strip) — all opponents on narrow screens ── */}
      <div className="g-opps">
        <div className="g-opp-narrow"><OppCard showTeam={isTeams} player={leftP} isActive={leftP?.id===game.currentPlayerId} handCount={handCounts[leftP?.id]??0}/></div>
        <OppCard showTeam={isTeams} player={topP} isActive={topP?.id===game.currentPlayerId} handCount={handCounts[topP?.id]??0} vertical={false}/>
        <div className="g-opp-narrow"><OppCard showTeam={isTeams} player={rightP} isActive={rightP?.id===game.currentPlayerId} handCount={handCounts[rightP?.id]??0}/></div>
      </div>

      {/* ── MIDDLE ROW ── */}
      <div className="g-mid">

        {/* Left player */}
        <div className="g-side g-side-l">
          <OppCard showTeam={isTeams} player={leftP} isActive={leftP?.id===game.currentPlayerId} handCount={handCounts[leftP?.id]??0} vertical/>
        </div>

        {/* Table */}
        <div className="g-table">
          <Board
            chain={chain} roundOver={!!game.roundOver}
            lastTile={lastMove?.tile} lastSeat={lastSeat}
            ends={{L,R}} canL={canL} canR={canR}
            onDrop={handleDrop} onEndClick={handleEndChoice}
            background={<FeltCanvas/>}
          >
            {isFirst && (
              <FirstTileZone
                active={isMyTurn}
                onDrop={tile=>handleDrop(tile,'left')}
                onClick={()=>{
                  if(selectedIdx!==null&&myHandSafe[selectedIdx]) {
                    onPlayTile(myHandSafe[selectedIdx],'left'); setSelectedIdx(null)
                  }
                }}
              />
            )}
          </Board>
          {players.map(p=>emotes?.[p.id] && (
            <EmoteBubble key={p.id} seat={seatOf(p.id)} name={p.id===myId?'You':p.name} emote={emotes[p.id]}/>
          ))}
          <SoundButton/>
          <EmotePicker onEmote={onEmote}/>
        </div>

        {/* Right player */}
        <div className="g-side g-side-r">
          <OppCard showTeam={isTeams} player={rightP} isActive={rightP?.id===game.currentPlayerId} handCount={handCounts[rightP?.id]??0} vertical/>
        </div>
      </div>

      {/* ── HAND TRAY ── */}
      <div className="g-hand">

        {/* Floating actions — Paso button sits above the hand, over the table */}
        {(isNeedPass || showEndBtns) && (
          <div className="g-float-actions">
            {isNeedPass && (
              <button className="btn-paso" onClick={onPass}>Pass</button>
            )}
            {showEndBtns && (
              <>
                <button className="btn-end" onClick={()=>handleEndChoice('left')}>← Left ({L})</button>
                <button className="btn-end" onClick={()=>handleEndChoice('right')}>Right ({R}) →</button>
              </>
            )}
          </div>
        )}

        {/* Player name bar */}
        <div className="g-hand-bar">
          <div className="g-hand-info">
            <div style={{display:'flex',alignItems:'center',gap:'.4rem'}}>
              <span className="hlbl">{myPlayer?.name||'Your Hand'}</span>
              <span className="tag" style={{fontSize:'.54rem',padding:'1px 5px',color:sideColor(myPlayer?.team||1)}}>
                {isTeams ? `T${myPlayer?.team||1}` : 'Singles'}
              </span>
            </div>
            <div className="hhin">{hint}</div>
          </div>
          {lastPlayer && (
            <div className="g-last" aria-live="polite">
              <span><strong style={{color:sideColor(lastPlayer.team)}}>{lastMove.playerId===myId?'You':lastPlayer.name}</strong> {lastMove.type==='pass'?'passed':'played'}</span>
              {lastMove.tile && <Domino tile={lastMove.tile} size="mini" horizontal onBoard/>}
            </div>
          )}
        </div>

        {/* Dark tile shelf */}
        <div className="g-tile-tray">
          <div className="g-tiles">
            {myHandSafe.map((tile,idx)=>{
              if(!tile||!Array.isArray(tile)) return null
              const playable = isMyTurn&&(isFirst||canPlayTile(tile,chain))
              const sel = selectedIdx===idx
              return (
                <Domino
                  key={`${tile[0]}-${tile[1]}-${idx}`}
                  tile={tile}
                  selected={sel}
                  playable={playable&&!sel}
                  disabled={!isMyTurn||(!isFirst&&!canPlayTile(tile,chain))}
                  onClick={()=>handleTileClick(idx)}
                  onDragStart={playable?e=>startDrag(tile,idx,e):null}
                  onDragEnd={()=>setGhostTile(null)}
                />
              )
            })}
          </div>
        </div>
      </div>

      {/* Drag ghost */}
      {ghostTile && (
        <div style={{position:'fixed',left:ghostPos.x,top:ghostPos.y,transform:'translate(-50%,-50%) scale(1.1)',pointerEvents:'none',zIndex:9999,opacity:.9}}>
          <Domino tile={ghostTile}/>
        </div>
      )}
    </div>
  )
}
