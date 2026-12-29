import { useCallback, useEffect, useRef, useState } from 'react'
import { keepInviteForSignIn } from '../game/invite'

const URL = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const accountsEnabled = Boolean(URL && KEY)

// Loaded only when accounts are set up. Used for signing in and nothing else:
// profiles and coins always come from our own server.
let clientPromise = null
function getClient() {
  clientPromise ||= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(URL, KEY, { auth: { flowType: 'pkce' } }))
  return clientPromise
}

export function useAccount({ connected, emit, on, onError }) {
  const [token, setToken] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(accountsEnabled)
  const [earned, setEarned] = useState(null)
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError

  // Follow the sign-in session, including its hourly token refresh
  useEffect(() => {
    if (!accountsEnabled) return
    let stop = null, closed = false
    getClient().then(client => {
      if (closed) return
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        setToken(session?.access_token || null)
        if (!session) { setProfile(null); setLoading(false) }
      })
      stop = () => data.subscription.unsubscribe()
    }).catch(() => setLoading(false))
    return () => { closed = true; stop?.() }
  }, [])

  // Tell our server who this connection belongs to
  useEffect(() => {
    if (!connected || !token) return
    let stale = false
    emit('account:signIn', { accessToken: token }).then(res => {
      if (stale) return
      setLoading(false)
      if (res.ok) setProfile(res.profile)
      else onErrorRef.current(res.error)
    })
    return () => { stale = true }
  }, [connected, token, emit])

  useEffect(() => on('account:updated', ({ profile: p, earned: e }) => { setProfile(p); setEarned(e) }), [on])

  const signIn = useCallback(async () => {
    try {
      const client = await getClient()
      keepInviteForSignIn()
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      })
      if (error) onErrorRef.current(error.message)
    } catch (_) {
      onErrorRef.current("Couldn't open Google sign-in")
    }
  }, [])

  const signOut = useCallback(async () => {
    emit('account:signOut', {})
    setProfile(null)
    const client = await getClient()
    await client.auth.signOut({ scope: 'local' })
  }, [emit])

  const rename = useCallback(async name => {
    const res = await emit('account:rename', { name })
    if (res.ok) setProfile(res.profile)
    else onErrorRef.current(res.error)
    return res.ok
  }, [emit])

  const clearEarned = useCallback(() => setEarned(null), [])

  return { enabled: accountsEnabled, loading, profile, earned, clearEarned, signIn, signOut, rename }
}
