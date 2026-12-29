import React, { useState } from 'react'

export default function AccountPanel({ account }) {
  const [draft, setDraft] = useState(null) // the name being edited, or null
  if (!account.enabled) return null
  const { profile } = account

  if (!profile) {
    return (
      <div className="acct">
        <button className="btn bs" style={{ marginTop: 0 }} disabled={account.loading} onClick={account.signIn}>
          {account.loading ? 'Loading your account...' : 'Continue with Google'}
        </button>
        <div className="acct-note">Sign in to earn coins in online games. You can also play as a guest.</div>
      </div>
    )
  }

  async function save(e) {
    e.preventDefault()
    if (draft.trim() && await account.rename(draft)) setDraft(null)
  }

  return (
    <div className="acct">
      {draft === null ? (
        <div className="acct-row">
          <strong>{profile.name}</strong>
          <button className="acct-link" onClick={() => setDraft(profile.name)}>Edit name</button>
          <button className="acct-link" onClick={account.signOut}>Sign out</button>
        </div>
      ) : (
        <form className="acct-row" onSubmit={save}>
          <input className="fi" aria-label="Your name" autoFocus maxLength={16} value={draft} onChange={e => setDraft(e.target.value)} />
          <button type="submit" className="btn bp bsm">Save</button>
          <button type="button" className="acct-link" onClick={() => setDraft(null)}>Cancel</button>
        </form>
      )}
      <div className="acct-stats">
        <span><b>{profile.coins}</b> coins</span>
        <span><b>{profile.gamesWon}</b> won</span>
        <span><b>{profile.gamesPlayed}</b> played</span>
      </div>
    </div>
  )
}
