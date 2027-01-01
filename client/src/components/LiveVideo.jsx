import React, { useEffect, useRef, useState } from 'react'

// A player's live picture. Stays see-through until the first frame, so whatever
// is behind it (their avatar) shows while it connects.
export default function LiveVideo({ stream, mirror }) {
  const ref = useRef(null)
  const [showing, setShowing] = useState(false)
  useEffect(() => {
    const el = ref.current
    setShowing(false)
    el.srcObject = stream
    el.play().catch(() => {}) // the browser retries by itself once it may
    return () => { el.srcObject = null }
  }, [stream])
  return (
    <video
      ref={ref} className={`live ${showing ? 'on' : ''} ${mirror ? 'mirror' : ''}`}
      autoPlay playsInline muted disablePictureInPicture aria-hidden="true"
      onPlaying={() => setShowing(true)} onEmptied={() => setShowing(false)}
    />
  )
}
