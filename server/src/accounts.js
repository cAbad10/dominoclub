// ─── PLAYER ACCOUNTS ──────────────────────────────────────────────────────────
// Everything about saved players goes through here. Supabase is used for two
// things only: checking who is signed in, and hosting the Postgres database.
// Without the settings below, accounts are off and everyone plays as a guest.

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { v4: uuidv4 } = require('uuid');

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || '';
const DATABASE_URL = process.env.DATABASE_URL || '';
const enabled = Boolean(SUPABASE_URL && SUPABASE_KEY && DATABASE_URL);

const COINS_FOR_WIN = 50;
const COINS_FOR_PLAYING = 10;
// Raise this when the video rules change, and everyone is asked to accept them again
const VIDEO_RULES = 1;
const DAILY_COIN_LIMIT = 500; // per rolling 24 hours, so coins can't be farmed

let pool = null;
let ready = null;

if (enabled) {
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(DATABASE_URL);
  pool = new Pool({
    connectionString: DATABASE_URL,
    max: 5,
    connectionTimeoutMillis: 10_000,
    // Encrypted; set DATABASE_CA to the provider's certificate to verify it too
    ssl: local ? false : process.env.DATABASE_CA
      ? { ca: process.env.DATABASE_CA }
      : { rejectUnauthorized: false },
  });
  pool.on('error', err => console.error('[Accounts] Database error:', err.message));
  prepare().catch(err => console.error('[Accounts] Database setup failed:', err.message));
}

// Create the tables once. After a failure, the next call tries again.
function prepare() {
  if (!ready) {
    const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    ready = pool.query(schema).catch(err => { ready = null; throw err; });
  }
  return ready;
}

const cleanName = name => String(name || '').replace(/\s+/g, ' ').trim().slice(0, 16);

const toProfile = row => ({
  id: row.id, name: row.name, coins: row.coins,
  gamesPlayed: row.games_played, gamesWon: row.games_won,
  videoAgreed: row.video_rules >= VIDEO_RULES,
});

// Ask the sign-in provider who this access token belongs to
async function identify(accessToken) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new Error(`Sign-in check failed (${res.status})`);
  const user = await res.json();
  // Guests don't get accounts, however they were created
  if (!user?.id || user.is_anonymous) return null;
  return { provider: 'supabase', subject: user.id, name: user.user_metadata?.full_name || user.user_metadata?.name };
}

// → profile, creating it on first sign-in, or null if the token isn't valid
async function signIn(accessToken) {
  if (!enabled || typeof accessToken !== 'string' || !accessToken) return null;
  const who = await identify(accessToken);
  if (!who) return null;
  await prepare();
  // First name only: this is shown to strangers
  const name = cleanName(cleanName(who.name).split(' ')[0]) || 'Player';
  await pool.query(
    `insert into players (id, auth_provider, auth_subject, name) values ($1, $2, $3, $4)
     on conflict (auth_provider, auth_subject) do nothing`,
    [uuidv4(), who.provider, who.subject, name],
  );
  const { rows } = await pool.query(
    'select * from players where auth_provider = $1 and auth_subject = $2', [who.provider, who.subject],
  );
  return toProfile(rows[0]);
}

async function rename(playerId, newName) {
  const name = cleanName(newName);
  if (!name) return null;
  const { rows } = await pool.query('update players set name = $2 where id = $1 returning *', [playerId, name]);
  return rows[0] ? toProfile(rows[0]) : null;
}

// Remember that this person said they are 18 or older and accepted the video rules
async function agreeToVideo(playerId) {
  await prepare();
  const { rows } = await pool.query(
    'update players set video_rules = $2, video_agreed_at = now() where id = $1 returning *', [playerId, VIDEO_RULES],
  );
  return rows[0] ? toProfile(rows[0]) : null;
}

// Save one player's finished game. → { profile, earned }, or null if already saved
async function recordGame({ gameId, playerId, won, mode }) {
  await prepare();
  const db = await pool.connect();
  try {
    await db.query('begin');
    // Lock the player first, so two games ending together can't both pass the limit
    await db.query('select 1 from players where id = $1 for update', [playerId]);
    const { rows: [day] } = await db.query(
      `select coalesce(sum(coins), 0)::int as coins from game_results
       where player_id = $1 and created_at > now() - interval '24 hours'`, [playerId],
    );
    const earned = Math.max(0, Math.min(won ? COINS_FOR_WIN : COINS_FOR_PLAYING, DAILY_COIN_LIMIT - day.coins));
    const saved = await db.query(
      `insert into game_results (game_id, player_id, won, coins, mode) values ($1, $2, $3, $4, $5)
       on conflict do nothing`, [gameId, playerId, won, earned, mode],
    );
    if (!saved.rowCount) { await db.query('rollback'); return null; }
    const { rows } = await db.query(
      `update players set coins = coins + $2, games_played = games_played + 1,
         games_won = games_won + $3 where id = $1 returning *`, [playerId, earned, won ? 1 : 0],
    );
    await db.query('commit');
    return { profile: toProfile(rows[0]), earned };
  } catch (err) {
    await db.query('rollback').catch(() => {});
    throw err;
  } finally {
    db.release();
  }
}

module.exports = { enabled, signIn, rename, recordGame, agreeToVideo };
