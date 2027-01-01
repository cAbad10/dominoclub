import { useCallback, useEffect, useRef, useState } from 'react'
import { VideoTable, cameraError, cameraSupported, openCamera } from '../game/video'

// Optional camera video for one seat at an online table. Always starts off: a
// reload, leaving the room or signing out all turn it off.
export function useVideo({ connected, emit, on, myId, signedIn, onAgreed, onError }) {
  const [enabled, setEnabled] = useState(false)
  const [state, setState] = useState({})     // who has joined, from the server
  const [streams, setStreams] = useState({}) // playerId -> their video
  const [mine, setMine] = useState(null)     // my own camera, as a stream
  const [joined, setJoined] = useState(false)
  const [busy, setBusy] = useState(false)
  const [hidden, setHidden] = useState([])

  const table = useRef(null)
  const track = useRef(null)
  const wanted = useRef(false) // I have joined and not left, even if the connection dropped
  const turn = useRef(0)       // changes on stop, so work started earlier gives up
  const hiddenRef = useRef([])
  const live = useRef({})
  live.current = { myId, onError, onAgreed }

  useEffect(() => {
    if (connected) emit('video:info', {}).then(res => setEnabled(Boolean(res.ok && res.enabled)))
  }, [connected, emit])

  useEffect(() => {
    const offs = [
      on('video:state', next => { setState(next); table.current?.update(next) }),
      on('video:signal', msg => table.current?.receive(msg)),
    ]
    return () => offs.forEach(f => f())
  }, [on])

  const closeCamera = useCallback(() => {
    if (track.current) { track.current.onended = null; track.current.stop() }
    track.current = null
    setMine(null)
    table.current?.setTrack(null)
  }, [])

  const stop = useCallback(() => {
    turn.current++
    wanted.current = false
    closeCamera()
    table.current?.close()
    table.current = null
    hiddenRef.current = []
    setHidden([]); setJoined(false); setBusy(false); setStreams({})
  }, [closeCamera])

  // Left the room, or signed out: nothing may keep running
  useEffect(() => { if (!myId) { stop(); setState({}) } }, [myId, stop])
  useEffect(() => { if (!signedIn) stop() }, [signedIn, stop])
  useEffect(() => stop, [stop])

  // Don't send a picture while the game is in the background
  useEffect(() => {
    const sync = () => { if (track.current) track.current.enabled = document.visibilityState === 'visible' }
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [])

  async function connect() {
    const mark = turn.current
    const res = await emit('video:join', { camera: !!track.current })
    if (mark !== turn.current) { if (res.ok) emit('video:leave', {}); return false }
    if (!res.ok) { stop(); live.current.onError(res.error); return false }
    table.current?.close()
    const t = table.current = new VideoTable({
      me: live.current.myId, servers: res.servers,
      send: msg => emit('video:signal', msg), onStreams: setStreams,
    })
    t.track = track.current
    t.hidden = new Set(hiddenRef.current)
    wanted.current = true
    setJoined(true)
    setState(res.state)
    t.update(res.state)
    return true
  }

  // With the camera, or only to watch
  async function join(withCamera) {
    if (busy) return
    setBusy(true)
    const mark = turn.current
    const ready = !withCamera || await startCamera()
    if (mark !== turn.current) return
    if (ready) await (table.current ? emit('video:camera', { on: !!track.current }) : connect())
    if (mark === turn.current) setBusy(false)
  }

  async function startCamera() {
    if (!cameraSupported()) { live.current.onError("This browser can't use the camera. Try Safari or Chrome"); return false }
    const mark = turn.current
    try {
      const t = await openCamera()
      // Left while the browser was asking: don't leave the camera running
      if (mark !== turn.current) { t.stop(); return false }
      t.onended = () => { cameraOff(); live.current.onError('Your camera stopped') }
      t.enabled = document.visibilityState === 'visible'
      track.current = t
      setMine(new MediaStream([t]))
      table.current?.setTrack(t)
      return true
    } catch (err) {
      if (mark === turn.current) live.current.onError(cameraError(err))
      return false
    }
  }

  function cameraOff() {
    closeCamera()
    if (wanted.current) emit('video:camera', { on: false })
  }

  function leave() {
    if (wanted.current) emit('video:leave', {})
    stop()
  }

  async function agree() {
    const res = await emit('video:agree', { adult: true, rules: true })
    if (res.ok) live.current.onAgreed(res.profile)
    else live.current.onError(res.error)
    return res.ok
  }

  function toggleHidden(id) {
    hiddenRef.current = hiddenRef.current.includes(id) ? hiddenRef.current.filter(x => x !== id) : [...hiddenRef.current, id]
    setHidden(hiddenRef.current)
    table.current?.setHidden(hiddenRef.current)
  }

  // The seat is ours again after a dropped connection: pick up where we were
  function resume() {
    if (wanted.current) connect()
  }

  // What to draw at a seat: a live video, a sign that they have one, or nothing
  function at(id) {
    const camera = Boolean(state[id]?.camera)
    const off = hidden.includes(id)
    const stream = id === myId ? mine : camera && joined && !off ? streams[id] : null
    return stream || camera ? { stream: stream || null, mine: id === myId, hidden: off } : null
  }

  return { enabled, joined, busy, cameraOn: !!mine, anyone: Object.values(state).some(p => p.camera), at, join, cameraOff, leave, agree, toggleHidden, resume }
}
