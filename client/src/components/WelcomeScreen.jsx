import React from 'react'

// First screen for anyone who isn't signed in and hasn't chosen to be a guest
export default function WelcomeScreen({ account, inviteCode, onGuest }) {
  return (
    <div className="screen">
      <div style={{ textAlign: 'center' }}>
        <div className="logo">DOMI<em>NÓ</em></div>
        <div className="sub">Cuban Rules · Real-time Multiplayer</div>
      </div>
      <div className="acct">
        {inviteCode && <div className="welcome-invite">You're invited to room <b>{inviteCode}</b></div>}
        <button className="btn bp" disabled={account.loading} onClick={account.signIn}>
          {account.loading ? 'Signing you in...' : 'Continue with Google'}
        </button>
        <div className="acct-note">Save your wins and earn coins in online games</div>
        <button className="btn bs" style={{ marginTop: '1.4rem' }} onClick={onGuest}>Continue as guest</button>
        <div className="acct-note">You can play everything, but nothing is saved or earned</div>
      </div>
    </div>
  )
}
