// Characters shown at the table. Each player gets a different one, worked out from
// their id so that everyone at the table sees the same faces.
const IDS = ['abuelo', 'yari', 'don', 'marisol', 'compay', 'abuela', 'nico', 'celia']
const AVATARS = IDS.map(id => ({ id, src: `/avatars/${id}.webp` }))

const hash = text => [...String(text)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

export function assignAvatars(players) {
  const taken = new Set()
  const faces = {}
  for (const { id } of players) {
    let i = hash(id) % AVATARS.length
    while (taken.has(i)) i = (i + 1) % AVATARS.length
    taken.add(i)
    faces[id] = AVATARS[i]
  }
  return faces
}
