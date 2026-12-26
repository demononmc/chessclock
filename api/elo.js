const crypto = require('crypto');
const { readToken, redis, cors, send } = require('./_lib');

// The server reads the ratings itself, so a phone can't just make up a number.
async function get(url, headers = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': 'chessclock', ...headers } });
  if (!r.ok) throw new Error('Rating lookup failed');
  return r.json();
}

async function lookUp(site, { user: name, token }, userId, before) {
  const account = name.toLowerCase();
  const data = site === 'lichess'
    ? await get('https://lichess.org/api/user/' + account)
    : await get(`https://api.chess.com/pub/player/${account}/stats`);
  let rating = 0;
  for (const kind of ['rapid', 'blitz', 'bullet', 'classical', 'daily']) {
    const x = site === 'lichess' ? data.perfs?.[kind] : data['chess_' + kind];
    rating = Number(site === 'lichess' ? (x?.games ? x.rating : 0) : x?.last?.rating) || 0;
    if (rating) break;
  }
  // Proof the account is theirs: a Lichess sign-in, or their code on the Chess.com profile.
  let verified = Boolean(before?.verified && before.account === account);
  if (!verified && site === 'lichess' && token) {
    const me = await get('https://lichess.org/api/account', { Authorization: 'Bearer ' + token });
    verified = me.id === account;
  }
  if (!verified && site === 'chesscom') {
    const code = 'CC-' + crypto.createHash('sha256').update(userId + ':' + account).digest('hex').slice(0, 8).toUpperCase();
    const profile = await get('https://api.chess.com/pub/player/' + account);
    verified = String(profile.location || '').toUpperCase().includes(code);
  }
  return { rating, verified, account };
}

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  try {
    const user = readToken(req.headers.authorization);
    if (!user) return send(res, 401, { error: 'Sign in again' });
    const { accounts } = req.body || {};
    // An app that hasn't updated yet sends the old shape. Leave its data alone.
    if (!accounts) return send(res, 200, { ok: true });

    let old = JSON.parse(await redis('GET', 'elo:' + user.id) || '{}');
    if (old.site) old = { [old.site]: old };
    const next = {};
    let failed = false;
    for (const site of ['lichess', 'chesscom']) {
      const a = accounts[site];
      if (!a) continue;
      if (!/^[\w-]{1,30}$/.test(a.user)) return send(res, 400, { error: 'Bad account' });
      try {
        next[site] = await lookUp(site, a, user.id, old[site]);
      } catch (e) {
        // Keep what we had if that site is unreachable right now.
        if (old[site]?.account === a.user.toLowerCase()) next[site] = old[site];
        else failed = true;
      }
    }
    if (!Object.keys(next).length) {
      if (failed) return send(res, 502, { error: 'Rating sites unreachable' });
      await redis('DEL', 'elo:' + user.id);
      return send(res, 200, { ok: true });
    }
    await redis('SET', 'elo:' + user.id, JSON.stringify(next));
    await redis('HSET', 'stats:' + user.id, 'name', user.name);
    await redis('SADD', 'players', user.id);
    send(res, failed ? 502 : 200, failed ? { error: 'A rating site was unreachable' } : { ok: true });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
