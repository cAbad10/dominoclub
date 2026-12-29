// A "side" is whoever scores together: two teams, or each player in singles.
// player.team holds the side number (1-4) and scores are keyed t1..t4.
// Scoring mirrors server/src/engine.js.

export const MODES = [
  { id: 'teams', label: 'Teams 2v2', hint: 'You and the player across from you are partners' },
  { id: 'ffa', label: 'Singles', hint: 'Everyone plays for themselves' },
]
export const modeLabel = mode => MODES.find(m => m.id === mode)?.label || MODES[0].label

export const sideColor = side => `var(--t${side})`

export function getSides({ mode, players }) {
  if (mode === 'ffa') return players.map(p => ({ id: p.team, name: p.name, short: p.name }))
  return [{ id: 1, name: 'Team 1', short: 'T1' }, { id: 2, name: 'Team 2', short: 'T2' }]
}

// Give each player a side in turn order: partners across, or one side each
export function assignSides(players, mode) {
  return players.map((p, i) => ({ ...p, team: mode === 'ffa' ? i + 1 : (i % 2) + 1 }))
}

export function newScores(players) {
  return Object.fromEntries(players.map(p => [`t${p.team}`, 0]))
}

const pipSum = hand => (hand || []).reduce((s, t) => s + t[0] + t[1], 0)
const roundUp5 = n => Math.ceil(n / 5) * 5

// → { winTeam, points }. winnerId is null when the game is blocked.
export function scoreRound({ winnerId, players, hands, mode, capicu }) {
  if (winnerId) {
    const pips = players.filter(p => p.id !== winnerId).reduce((s, p) => s + pipSum(hands[p.id]), 0)
    return { winTeam: players.find(p => p.id === winnerId).team, points: roundUp5(pips) + (capicu ? 10 : 0) }
  }

  // Blocked: the lowest side wins, and a tie for lowest scores nothing
  const totals = {}
  players.forEach(p => { totals[p.team] = (totals[p.team] || 0) + pipSum(hands[p.id]) })
  const [low, ...rest] = Object.entries(totals).sort((a, b) => a[1] - b[1])
  if (low[1] === rest[0][1]) return { winTeam: null, points: 0 }
  // Teams score the difference; in singles you collect everyone else's pips
  const points = mode === 'ffa' ? rest.reduce((s, [, n]) => s + n, 0) : rest[0][1] - low[1]
  return { winTeam: Number(low[0]), points: roundUp5(points) }
}
