// The shuffle shown before every round. The server waits for it too: see
// OPENING_MOVE_MS in server/src/index.js.
export const SHUFFLE_MS = 2500
export const DEAL_MS = 1100

// People who ask their device for less motion go straight to the game
export const shuffleTime = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : SHUFFLE_MS + DEAL_MS
