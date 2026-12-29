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

// → { winTeam, points, nextStarterId }. winnerId is null when the game is blocked.
export function scoreRound({ winnerId, players, hands, capicu, starterId }) {
  let winner = players.find(p => p.id === winnerId)

  if (!winner) {
    // Blocked: the lowest single hand wins it for that player's side
    const low = Math.min(...players.map(p => pipSum(hands[p.id])))
    const lowest = players.filter(p => pipSum(hands[p.id]) === low)
    if (lowest.some(p => p.team !== lowest[0].team)) {
      // Tied between sides: no points, and the start moves on to the next player
      const idx = players.findIndex(p => p.id === starterId)
      return { winTeam: null, points: 0, nextStarterId: players[(idx + 1) % players.length].id }
    }
    winner = lowest[0]
  }

  // Only the other side's tiles count; in singles that is everyone else
  const pips = players.filter(p => p.team !== winner.team).reduce((s, p) => s + pipSum(hands[p.id]), 0)
  return { winTeam: winner.team, points: roundUp5(pips) + (capicu ? 10 : 0), nextStarterId: winner.id }
}
