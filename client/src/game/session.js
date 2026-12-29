// Remembers the online seat so a player can get back into their game.
// This tab's own copy lets it rejoin by itself; the shared copy survives the tab
// being closed and is offered as "Rejoin" on the home screen.

const KEY = 'domino-seat'

function read(store) {
  try {
    const seat = JSON.parse(store().getItem(KEY))
    return seat?.code && seat?.token ? seat : null
  } catch (_) { return null }
}
const tab = () => window.sessionStorage
const shared = () => window.localStorage

export const tabSeat = () => read(tab)
export const savedSeat = () => read(shared)

export function saveSeat(seat) {
  for (const store of [tab, shared]) {
    try { store().setItem(KEY, JSON.stringify(seat)) } catch (_) {}
  }
}

// Forget the seat in this tab, and the shared copy too if it is the same seat
export function clearSeat(seat = tabSeat()) {
  try {
    if (seat && savedSeat()?.token === seat.token) shared().removeItem(KEY)
    tab().removeItem(KEY)
  } catch (_) {}
}

// Another tab took this seat over, so leave the shared copy for it
export function forgetTabSeat() {
  try { tab().removeItem(KEY) } catch (_) {}
}
