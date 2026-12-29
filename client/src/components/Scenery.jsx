import React from 'react'

// Beach behind the menus in the tropical look. Hidden by CSS in other themes.

// One palm frond: a drooping spine with leaflets hanging off both sides
function frond(angle, length) {
  const a = (angle * Math.PI) / 180
  const end = [Math.cos(a) * length, Math.sin(a) * length + length * 0.45]
  const mid = [Math.cos(a) * length * 0.6, Math.sin(a) * length * 0.9 - length * 0.12]
  const at = t => [0, 1].map(i => 2 * t * (1 - t) * mid[i] + t * t * end[i])
  let d = `M0 0Q${mid.map(n => n.toFixed(1))} ${end.map(n => n.toFixed(1))}`
  for (let t = 0.12; t <= 1; t += 0.055) {
    const [x, y] = at(t)
    const [nx, ny] = at(Math.min(1, t + 0.03))
    const dir = Math.atan2(ny - y, nx - x)
    const leaf = length * 0.3 * Math.sin(Math.PI * Math.min(0.94, t * 0.8 + 0.16))
    for (const side of [-1, 1]) {
      const b = dir + side * 0.85
      d += `M${x.toFixed(1)} ${y.toFixed(1)}l${(Math.cos(b) * leaf).toFixed(1)} ${(Math.sin(b) * leaf + leaf * 0.25).toFixed(1)}`
    }
  }
  return d
}
const FRONDS = [-165, -135, -100, -70, -40, -12, 15, 168].map(a => frond(a, 120))

function Palm({ className }) {
  return (
    <svg className={className} viewBox="-150 -140 300 460" aria-hidden="true">
      <path d="M-4 0C14 90 6 200-34 320h34C24 210 26 90 8 0Z" fill="#9a6a3f" />
      <g fill="none" strokeLinecap="round" strokeWidth="5">
        {FRONDS.map((d, i) => <path key={i} d={d} stroke={i % 2 ? '#1f8f5b' : '#167a4d'} />)}
      </g>
      <circle cx="-7" cy="8" r="9" fill="#7a4a26" /><circle cx="10" cy="10" r="9" fill="#8a5730" />
    </svg>
  )
}

export default function Scenery() {
  return (
    <div className="scenery" aria-hidden="true">
      <div className="sun" />
      <svg className="sea" viewBox="0 0 1200 200" preserveAspectRatio="none">
        <path d="M0 30Q150 10 300 30T600 30T900 30T1200 30V200H0Z" fill="#35b9c4" />
        <path d="M0 75Q150 55 300 75T600 75T900 75T1200 75V200H0Z" fill="#1fa3b3" />
        <path d="M0 140Q300 100 600 132T1200 120V200H0Z" fill="#f6dfae" />
      </svg>
      <Palm className="palm palm-l" />
      <Palm className="palm palm-r" />
    </div>
  )
}
