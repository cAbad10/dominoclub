import { getChainEnds, tileMatchesEnd } from './engine.js'

// Bots only use what a real player could know: their own hand, the table, and
// which numbers other players have passed on.

export const BOT_LEVELS = [
  { id: 'easy', label: 'Easy', hint: 'Plays any tile that fits' },
  { id: 'medium', label: 'Medium', hint: 'Gets rid of doubles and heavy tiles first' },
  { id: 'hard', label: 'Hard', hint: 'Reads passes, blocks you and helps its partner' },
]

const isDouble = t => t[0] === t[1]
const pips = t => t[0] + t[1]
const randomOf = list => list[Math.floor(Math.random() * list.length)]

// Every legal move, with the open ends it would leave behind
function legalMoves(hand, chain) {
  if (!chain.length) return hand.map(tile => ({ tile, side: 'left', ends: [tile[0], tile[1]] }))
  const { L, R } = getChainEnds(chain)
  const moves = []
  for (const tile of hand) {
    if (tileMatchesEnd(tile, L)) moves.push({ tile, side: 'left', ends: [tile[0] === L ? tile[1] : tile[0], R] })
    if (tileMatchesEnd(tile, R)) moves.push({ tile, side: 'right', ends: [L, tile[0] === R ? tile[1] : tile[0]] })
  }
  return moves
}

function pickMedium(moves) {
  const value = m => (isDouble(m.tile) ? 100 : 0) + pips(m.tile)
  const best = Math.max(...moves.map(value))
  return randomOf(moves.filter(m => value(m) === best))
}

function pickHard(moves, { hand, chain, playerId, players, mode, voids = {} }) {
  const myIdx = players.findIndex(p => p.id === playerId)
  const me = players[myIdx]
  const others = players.slice(1).map((_, i) => players[(myIdx + i + 1) % players.length])

  function value({ tile, ends }) {
    const rest = hand.filter(t => t !== tile)
    if (!rest.length) return Infinity
    const known = [...rest, tile, ...chain.map(e => e.tile)]

    let v = pips(tile) * 0.5 + (isDouble(tile) ? 5 : 0)
    // Keep our own next turn open
    const follow = rest.filter(t => ends.some(e => tileMatchesEnd(t, e))).length
    v += Math.min(follow, 4) * 2 - (follow ? 0 : 8)

    // How likely each opponent (bad for us) or partner (good) is to have a play.
    // The player right after us matters most.
    others.forEach((p, i) => {
      const open = [...new Set(ends)].filter(e => !(voids[p.id] || []).includes(e))
      const unseen = open.reduce((n, e) => n + 10 - known.filter(t => tileMatchesEnd(t, e)).length, 0)
      const canPlay = open.length ? Math.min(1, unseen / 8) : 0
      const partner = mode === 'teams' && p.team === me.team
      v += (partner ? 6 : -10) * canPlay / (i + 1)
    })
    return v
  }

  const scored = moves.map(m => [value(m), m])
  const best = Math.max(...scored.map(s => s[0]))
  return randomOf(scored.filter(s => s[0] === best))[1]
}

// → { tile, side }, or null when the bot has to pass
export function pickBotMove(level, ctx) {
  const moves = legalMoves(ctx.hand || [], ctx.chain)
  if (!moves.length) return null
  if (level === 'easy') return randomOf(moves)
  if (level === 'hard') return pickHard(moves, ctx)
  return pickMedium(moves)
}
