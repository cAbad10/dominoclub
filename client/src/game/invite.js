// Invite links look like https://<site>/?room=ABCD and open the join form

export function readInviteCode() {
  const code = (new URLSearchParams(window.location.search).get('room') || '').trim().toUpperCase()
  return /^[A-Z0-9]{4}$/.test(code) ? code : ''
}

export function clearInviteCode() {
  window.history.replaceState(null, '', window.location.pathname)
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
