// Invite links look like https://<site>/?room=ABCD and open the join form

const KEY = 'domino-invite'

// Read once per page load. An invite put aside for sign-in is used up here.
let invite = (() => {
  let code = new URLSearchParams(window.location.search).get('room') || ''
  try {
    code ||= window.sessionStorage.getItem(KEY) || ''
    window.sessionStorage.removeItem(KEY)
  } catch (_) {}
  code = code.trim().toUpperCase()
  return /^[A-Z0-9]{4}$/.test(code) ? code : ''
})()

export const readInviteCode = () => invite

// Signing in leaves the site and comes back to the plain address
export function keepInviteForSignIn() {
  try { if (invite) window.sessionStorage.setItem(KEY, invite) } catch (_) {}
}

export function clearInviteCode() {
  invite = ''
  // Remove only our own parameter: Google sign-in returns with its own
  const url = new URL(window.location.href)
  if (!url.searchParams.has('room')) return
  url.searchParams.delete('room')
  window.history.replaceState(null, '', url)
}

// Opens the phone's share sheet where there is one, otherwise copies the link.
// → 'shared' | 'copied' | 'cancelled' | 'failed'
export async function shareInvite(code) {
  const url = `${window.location.origin}/?room=${code}`
  if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: 'Dominó', text: `Join my domino table! Room code: ${code}`, url })
      return 'shared'
    } catch (err) {
      if (err.name === 'AbortError') return 'cancelled'
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    return 'copied'
  } catch (_) {
    return 'failed'
  }
}
