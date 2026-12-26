const crypto = require('crypto');
const { readToken, redis, cors, send } = require('./_lib');

// The server reads the rating itself, so a phone can't just make up a number.
async function get(url, headers = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': 'chessclock', ...headers } });
  if (!r.ok) throw new Error('Rating lookup failed');
  return r.json();
}

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  try {
    const user = readToken(req.headers.authorization);
    if (!user) return send(res, 401, { error: 'Sign in again' });
    const { site, user: name, token } = req.body || {};
    if (!site) {
      await redis('DEL', 'elo:' + user.id);
      return send(res, 200, { ok: true });
    }
    if (!['lichess', 'chesscom'].includes(site) || !/^[\w-]{1,30}$/.test(name)) return send(res, 400, { error: 'Bad account' });
    const data = site === 'lichess'
      ? await get('https://lichess.org/api/user/' + name.toLowerCase())
      : await get(`https://api.chess.com/pub/player/${name.toLowerCase()}/stats`);
    let rating = 0;
    for (const kind of ['rapid', 'blitz', 'bullet', 'classical', 'daily']) {
      const x = site === 'lichess' ? data.perfs?.[kind] : data['chess_' + kind];
      rating = Number(site === 'lichess' ? (x?.games ? x.rating : 0) : x?.last?.rating) || 0;
      if (rating) break;
    }
    // Proof the account is theirs: a Lichess sign-in, or their code on the Chess.com profile.
    const before = JSON.parse(await redis('GET', 'elo:' + user.id) || 'null');
    const account = name.toLowerCase();
    let verified = Boolean(before && before.verified && before.site === site && before.account === account);
    if (site === 'chesscom' && !verified) {
      const code = 'CC-' + crypto.createHash('sha256').update(user.id + ':' + account).digest('hex').slice(0, 8).toUpperCase();
      const profile = await get('https://api.chess.com/pub/player/' + account);
      verified = String(profile.location || '').toUpperCase().includes(code);
    }
    if (site === 'lichess' && token) {
      const me = await get('https://lichess.org/api/account', { Authorization: 'Bearer ' + token });
      verified = me.id === account;
    }
    await redis('SET', 'elo:' + user.id, JSON.stringify({ site, rating, verified, account }));
    await redis('HSET', 'stats:' + user.id, 'name', user.name);
    await redis('SADD', 'players', user.id);
    send(res, 200, { ok: true });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
