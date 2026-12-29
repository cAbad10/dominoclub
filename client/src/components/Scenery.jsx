import React from 'react'

// Havana at sunset, behind the menus in the tropical look. Hidden by CSS otherwise.

const n = x => x.toFixed(1)

// One palm frond as a single filled shape: an arching spine lined with thin leaflets
function frond(angle, length, droop) {
  const a = (angle * Math.PI) / 180
  const mid = [Math.cos(a) * length * 0.55, Math.sin(a) * length * 0.75 - length * 0.08]
  const end = [Math.cos(a) * length, Math.sin(a) * length * 0.7 + length * droop]
  const at = t => [0, 1].map(i => 2 * t * (1 - t) * mid[i] + t * t * end[i])
  let d = ''
  for (let t = 0.08; t < 1; t += 0.028) {
    const [x, y] = at(t)
    const [x2, y2] = at(Math.min(1, t + 0.035))
    const dir = Math.atan2(y2 - y, x2 - x)
    const leaf = length * 0.36 * Math.sin(Math.PI * (0.14 + t * 0.78))
    for (const side of [-1, 1]) {
      const b = dir + side * (0.95 - t * 0.5)
      d += `M${n(x)} ${n(y)}L${n(x + Math.cos(b) * leaf)} ${n(y + Math.sin(b) * leaf + leaf * 0.22)}L${n(x2)} ${n(y2)}Z`
    }
  }
  const [ex, ey] = end
  return `${d}M0-2Q${n(mid[0])} ${n(mid[1] - 1)} ${n(ex)} ${n(ey)}Q${n(mid[0])} ${n(mid[1] + 3)} 0 3Z`
}
const PALM = [
  [-172, 150, .34], [-150, 160, .3], [-122, 140, .24], [-96, 125, .2], [-68, 135, .22],
  [-38, 158, .3], [-12, 152, .36], [14, 118, .42], [166, 116, .42],
].map(f => frond(...f)).join('')

function Palm({ className }) {
  return (
    <svg className={`palm ${className}`} viewBox="-190 -160 380 620">
      <path d="M-5 0C20 130 12 290-30 460h30C30 300 32 130 7 0Z" />
      <path d={PALM} />
    </svg>
  )
}

// A row of arches or windows, as one path
const row = (x, y, count, gap, w, h) =>
  Array.from({ length: count }, (_, i) => `M${x + i * gap} ${y}h${w}v${h}h-${w}z`).join('')

export default function Scenery() {
  return (
    <div className="scenery" aria-hidden="true">
      <div className="sun" />
      {/* The Malecón: El Morro lighthouse, the Capitolio dome, and old Havana between */}
      <svg className="skyline" viewBox="0 0 1200 170" preserveAspectRatio="xMidYMax slice">
        <g className="far">
          <path d="M0 170V112h60V96h70v22h54V88h66v30h58v-22h74v26h70V98h52v24h330V94h60v28h62V86h72v32h64V100h60v18h48v52Z" />
        </g>
        <g className="near">
          <path d="M0 170v-26h92l10-14h64l10 14h30v26Z" /><path d="M126 130l5-72h14l5 72Z" /><path d="M129 58v-9h18v9ZM131 49q7-12 14 0Z" />
          <path d="M206 170V120h58v-14h52v20h62v-12h50v56Z" />
          <path d="M440 170v-48h320v48Z" /><path d="M452 122l8-8h280l8 8Z" />
          <path d="M540 116v-14h120v14Z" /><path d="M556 102V76h88v26Z" /><path d="M560 76C560 40 584 24 600 22 616 24 640 40 640 76Z" /><path d="M593 24v-14h14v14ZM598 10l2-10 2 10Z" />
          <path d="M772 170v-54h64v18h56v-30h58v24h70v-16h54v22h60v-14h66v50Z" />
        </g>
        <path className="lights" d={row(214, 132, 4, 11, 4, 7) + row(330, 138, 4, 11, 4, 7) + row(456, 134, 26, 11.6, 5, 16) + row(564, 84, 7, 11.4, 4, 12) + row(782, 126, 4, 12, 4, 7) + row(902, 114, 4, 12, 4, 7) + row(904, 132, 3, 12, 4, 7) + row(1030, 122, 3, 12, 4, 7) + row(134, 50, 1, 1, 8, 5)} />
      </svg>
      <div className="sea">
        <svg viewBox="0 0 400 200" preserveAspectRatio="none">
          {[[4, 150], [16, 112], [30, 130], [46, 84], [64, 104], [86, 60], [110, 78], [140, 40]].map(([y, w], i) => (
            <rect key={i} x={200 - w / 2 + (i % 2 ? 9 : -7)} y={y} width={w} height={3 + i * 0.5} rx="2" />
          ))}
        </svg>
      </div>
      <Palm className="palm-l" />
      <Palm className="palm-r" />
    </div>
  )
}
