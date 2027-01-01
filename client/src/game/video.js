// Camera video between the players at a table: one connection to each other person
// who has joined. The server passes the connection messages (server/src/video.js);
// the video goes through a relay, never straight from player to player.

const CAMERA = {
  audio: false, // video only, there is no microphone anywhere in the game
  video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 320 }, frameRate: { ideal: 15, max: 20 } },
}
const MAX_BITRATE = 200_000 // plenty for a small circle, and easy on mobile data

export const cameraSupported = () => Boolean(navigator.mediaDevices?.getUserMedia && window.RTCPeerConnection)

export function cameraError(err) {
  if (err?.name === 'NotAllowedError') return 'Your browser is blocking the camera. Allow it in the browser settings, then try again'
  if (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError') return "We couldn't find a camera"
  if (err?.name === 'NotReadableError') return 'Another app is using your camera'
  return "Couldn't start your camera"
}

export const openCamera = async () => (await navigator.mediaDevices.getUserMedia(CAMERA)).getVideoTracks()[0]

// One connection to one other player. The lower id always makes the offer, so the
// two sides never offer at the same time.
class Peer {
  constructor({ id, session, servers, offers, send, onStream }) {
    Object.assign(this, { id, session, offers, send, onStream })
    this.track = null
    this.paused = false // the other player has hidden this video
    this.queue = Promise.resolve()
    this.closed = false
    const pc = this.pc = new RTCPeerConnection({ iceServers: servers, iceTransportPolicy: 'relay' })
    pc.onicecandidate = e => { if (e.candidate) send({ candidate: e.candidate.toJSON() }) }
    pc.ontrack = e => onStream(new MediaStream([e.track]))
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') this.retry() }
    if (offers) {
      this.sender = pc.addTransceiver('video', { direction: 'sendrecv' }).sender
      this.offer()
    }
  }

  // Messages are handled one at a time, in the order they arrived
  run(job) {
    this.queue = this.queue.then(() => (this.closed ? null : job())).catch(err => {
      if (!this.closed) console.warn('[Video]', err.message)
    })
  }

  offer(options) {
    this.run(async () => {
      await this.pc.setLocalDescription(await this.pc.createOffer(options))
      this.send({ description: this.pc.localDescription.toJSON() })
    })
  }

  retry() {
    if (this.closed) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      if (this.offers) this.offer({ iceRestart: true })
      else this.send({ restart: true })
    }, 1500)
  }

  receive({ description, candidate, restart, paused }) {
    if (typeof paused === 'boolean') { this.paused = paused; this.apply(); return }
    this.run(async () => {
      if (description) {
        await this.pc.setRemoteDescription(description)
        if (description.type === 'offer') {
          const [line] = this.pc.getTransceivers()
          line.direction = 'sendrecv'
          this.sender = line.sender
          await this.pc.setLocalDescription(await this.pc.createAnswer())
          this.send({ description: this.pc.localDescription.toJSON() })
        }
        this.apply()
      } else if (candidate) await this.pc.addIceCandidate(candidate)
      else if (restart && this.offers) this.offer({ iceRestart: true })
    })
  }

  setTrack(track) {
    this.track = track
    this.apply()
  }

  // Turning the camera on or off swaps what is sent, without reconnecting
  apply() {
    this.run(async () => {
      if (!this.sender) return
      await this.sender.replaceTrack(this.paused ? null : this.track)
      const params = this.sender.getParameters()
      if (!params.encodings?.length) return
      params.encodings[0].maxBitrate = MAX_BITRATE
      await this.sender.setParameters(params)
    })
  }

  close() {
    this.closed = true
    clearTimeout(this.timer)
    this.pc.close()
  }
}

// Everyone this player is connected to
export class VideoTable {
  constructor({ me, servers, send, onStreams }) {
    Object.assign(this, { me, servers, send, onStreams })
    this.peers = new Map()
    this.streams = {}
    this.track = null
    this.hidden = new Set()
  }

  // `state` is { playerId: { session, camera } } for everyone who has joined
  update(state) {
    for (const [id, peer] of this.peers) if (state[id]?.session !== peer.session) this.drop(id)
    for (const [id, { session }] of Object.entries(state)) if (id !== this.me && !this.peers.has(id)) this.add(id, session)
  }

  add(id, session) {
    const peer = new Peer({
      id, session, servers: this.servers, offers: this.me < id,
      send: data => this.send({ to: id, session, data }),
      onStream: stream => { this.streams = { ...this.streams, [id]: stream }; this.onStreams(this.streams) },
    })
    this.peers.set(id, peer)
    peer.setTrack(this.track)
    if (this.hidden.has(id)) peer.send({ paused: true })
  }

  drop(id) {
    this.peers.get(id)?.close()
    this.peers.delete(id)
    const { [id]: _gone, ...rest } = this.streams
    this.streams = rest
    this.onStreams(rest)
  }

  receive({ from, session, data }) {
    const peer = this.peers.get(from)
    if (peer?.session === session) peer.receive(data)
  }

  setTrack(track) {
    this.track = track
    this.peers.forEach(p => p.setTrack(track))
  }

  // Hiding someone also stops their video from being sent here
  setHidden(hidden) {
    const was = this.hidden
    this.hidden = new Set(hidden)
    this.peers.forEach((p, id) => { if (was.has(id) !== this.hidden.has(id)) p.send({ paused: this.hidden.has(id) }) })
  }

  close() {
    this.peers.forEach(p => p.close())
    this.peers.clear()
    this.streams = {}
    this.onStreams({})
  }
}
