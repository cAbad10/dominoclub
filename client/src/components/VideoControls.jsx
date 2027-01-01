import React, { useState } from 'react'
import LiveVideo from './LiveVideo'

// The camera button, and the notice everyone accepts before their first video
export function VideoButton({ video, account }) {
  const [open, setOpen] = useState(false)
  if (!video.enabled) return null
  const label = video.cameraOn ? 'Turn off my camera' : 'Video'

  return (
    <>
      <button
        className={`table-btn video-btn ${video.cameraOn ? 'on' : ''}`} aria-label={label} title={label}
        aria-pressed={video.cameraOn} disabled={video.busy}
        onClick={() => (video.cameraOn ? video.cameraOff() : setOpen(true))}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
          <rect x="2.5" y="6" width="12.5" height="12" rx="2.5" /><path d="M15 10.5l6-3.2v9.4l-6-3.2z" />
          {!video.cameraOn && <path d="M3.5 3.5l17 17" />}
        </svg>
      </button>
      {open && <VideoNotice video={video} account={account} onClose={() => setOpen(false)} />}
    </>
  )
}

function VideoNotice({ video, account, onClose }) {
  const [adult, setAdult] = useState(false)
  const [rules, setRules] = useState(false)
  const [saving, setSaving] = useState(false)
  const agreed = account.profile?.videoAgreed

  async function go(withCamera) {
    setSaving(true)
    const ok = agreed || await video.agree()
    setSaving(false)
    if (!ok) return
    onClose()
    video.join(withCamera)
  }

  return (
    <div className="mw open" role="dialog" aria-modal="true" aria-labelledby="video-title">
      <div className="modal video-notice">
        <div className="mt" id="video-title">Video at the table</div>
        {!account.profile ? (
          <>
            <p>Sign in to use video. It's only for players 18 or older, and you can keep playing without it.</p>
            <button className="btn bp" onClick={account.signIn}>Sign in with Google</button>
          </>
        ) : agreed ? (
          <p>Your camera shows in place of your avatar. Only players in this room who also use video can see it. There is no sound, and nothing is recorded by Dominó.</p>
        ) : (
          <>
            <ul>
              <li>Video is optional and only for players <b>18 or older</b>.</li>
              <li>Your camera is off until you turn it on, and you can turn it off at any time.</li>
              <li>Only players in this room who also accepted these rules can see you. There is no sound.</li>
              <li>We don't record or keep any video, but another player could take a screenshot.</li>
              <li>No nudity, harassment or anything illegal, and nobody under 18 on camera.</li>
              <li>You can hide anyone's video by tapping it.</li>
            </ul>
            <label><input type="checkbox" checked={adult} onChange={e => setAdult(e.target.checked)} /> I am 18 or older</label>
            <label><input type="checkbox" checked={rules} onChange={e => setRules(e.target.checked)} /> I accept these video rules</label>
          </>
        )}
        {account.profile && (
          <>
            <button className="btn bp" disabled={saving || !(agreed || (adult && rules))} onClick={() => go(true)}>Turn on my camera</button>
            {!video.joined && <button className="btn bs" disabled={saving || !(agreed || (adult && rules))} onClick={() => go(false)}>Just watch</button>}
            {video.joined && <button className="btn bs" onClick={() => { video.leave(); onClose() }}>Stop watching</button>}
          </>
        )}
        <button className="btn bs" onClick={onClose}>Not now</button>
      </div>
    </div>
  )
}

// A bigger look at one player, from tapping their circle
export function VideoCard({ player, video, onClose }) {
  const at = video.at(player.id)
  if (!at || (!at.stream && !at.hidden)) return null
  return (
    <div className="video-card" role="dialog" aria-label={`${player.name}'s video`}>
      <div className="video-big">{at.stream ? <LiveVideo stream={at.stream} mirror={at.mine} /> : <span>Video hidden</span>}</div>
      <strong>{at.mine ? 'You' : player.name}</strong>
      <div>
        {at.mine
          ? <button className="btn bs bsm" onClick={() => { video.cameraOff(); onClose() }}>Turn off</button>
          : <button className="btn bs bsm" onClick={() => video.toggleHidden(player.id)}>{at.hidden ? 'Show video' : 'Hide video'}</button>}
        <button className="btn bs bsm" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}
