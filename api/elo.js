const crypto = require('crypto');
const { readToken, redis, cors, send } = require('./_lib');

// The server reads the ratings itself, so a phone can't just make up a number.
async function get(url, headers = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': 'chessclock', Accept: 'application/json', ...headers } });
  if (!r.ok) throw new Error('error ' + r.status);
  return r.json();
}

const KINDS = ['rapid', 'blitz', 'bullet', 'classical', 'daily'];
// Lichess calls daily chess "correspondence".

// Once the server has seen the code, it remembers, so the player can remove it.
const proofKey = (userId, account) => `ccv:${userId}:${account}`;
async function codeOnProfile(userId, account) {
  const code = 'CC-' + crypto.createHash('sha256').update(userId + ':' + account).digest('hex').slice(0, 8).toUpperCase();
  // Chess.com can serve an old cached copy, so ask with a unique address first,
  // then the plain one. Either showing the code is proof.
  const url = 'https://api.chess.com/pub/player/' + account;
  let found = false, problem;
  const seen = []; // the Location text each address returned, to explain a failed check
  for (const address of [`${url}?t=${Date.now()}`, url]) {
    try {
      const profile = await get(address, { 'Cache-Control': 'no-cache' });
      problem = null;
      const location = String(profile.location || '').slice(0, 40);
      if (!seen.includes(location)) seen.push(location);
      found = location.toUpperCase().includes(code);
      console.log('chess.com check', address === url ? 'plain' : 'fresh', found);
      if (found) break;
    } catch (e) {
      problem = problem === null ? null : e;
    }
  }
  if (problem) throw problem;
  if (found) await redis('SET', proofKey(userId, account), '1');
  return { found, seen, code };
}

async function lookUp(site, { user: name, token, mode }, userId, before) {
  const account = name.toLowerCase();
  let data, verified = Boolean(before?.verified && before.account === account);
  if (site === 'lichess') {
    // A signed-in request proves ownership and has its own rate limit, so try it first.
    if (token) {
      try {
        const me = await get('https://lichess.org/api/account', { Authorization: 'Bearer ' + token });
        if (me.id === account) { data = me; verified = true; }
      } catch (e) {
        console.error('lichess token', e.message);
      }
    }
    data = data || await get('https://lichess.org/api/user/' + account);
  } else {
    data = await get(`https://api.chess.com/pub/player/${account}/stats`);
  }
  // The player's chosen game mode, or else the first one they have a rating in.
  let rating = 0, kind = '';
  for (const k of [...KINDS.filter(k => k === mode), ...KINDS]) {
    const x = site === 'lichess' ? data.perfs?.[k === 'daily' ? 'correspondence' : k] : data['chess_' + k];
    rating = Number(site === 'lichess' ? (x?.games ? x.rating : 0) : x?.last?.rating) || 0;
    if (rating) { kind = k; break; }
  }
  // The other proof: their code on the Chess.com profile.
  if (!verified && site === 'chesscom') {
    verified = Boolean(await redis('GET', proofKey(userId, account))) || (await codeOnProfile(userId, account)).found;
  }
  return { rating, kind, verified, account };
}

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  try {
    const user = readToken(req.headers.authorization);
    if (!user) return send(res, 401, { error: 'Sign in again' });
    const { accounts, verify } = req.body || {};
    if (verify) {
      if (!/^[\w-]{1,30}$/.test(verify)) return send(res, 400, { error: 'Bad account' });
      const account = verify.toLowerCase();
      let ok = Boolean(await redis('GET', proofKey(user.id, account)));
      let check;
      try {
        if (!ok) ok = (check = await codeOnProfile(user.id, account)).found;
      } catch (e) {
        return send(res, 502, { error: 'Chess.com ' + e.message });
      }
      if (ok) {
        const saved = JSON.parse(await redis('GET', 'elo:' + user.id) || '{}');
        if (saved.chesscom?.account === account) {
          saved.chesscom.verified = true;
          await redis('SET', 'elo:' + user.id, JSON.stringify(saved));
        }
      }
      return send(res, 200, { verified: ok, seen: check?.seen, want: check?.code });
    }
    // An app that hasn't updated yet sends the old shape. Leave its data alone.
    if (!accounts) return send(res, 200, { ok: true });

    let old = JSON.parse(await redis('GET', 'elo:' + user.id) || '{}');
    if (old.site) old = { [old.site]: old };
    const next = {};
    let failed = '';
    for (const site of ['lichess', 'chesscom']) {
      const a = accounts[site];
      if (!a) continue;
      if (!/^[\w-]{1,30}$/.test(a.user)) return send(res, 400, { error: 'Bad account' });
      try {
        next[site] = await lookUp(site, a, user.id, old[site]);
      } catch (e) {
        console.error(site, e.message);
        // Use the number the phone read, marked unverified, or keep what we had.
        const account = a.user.toLowerCase(), sent = Math.round(Number(a.rating));
        const same = old[site]?.account === account ? old[site] : null;
        const proof = site === 'chesscom' && await redis('GET', proofKey(user.id, account));
        if (sent > 0 && sent < 4000) next[site] = { rating: sent, kind: KINDS.includes(a.kind) ? a.kind : '', verified: Boolean(same?.verified || proof), account };
        else if (same) next[site] = same;
        else failed = `${site === 'lichess' ? 'Lichess' : 'Chess.com'} ${e.message}`;
      }
    }
    if (!Object.keys(next).length) {
      if (failed) return send(res, 502, { error: failed });
      await redis('DEL', 'elo:' + user.id);
      return send(res, 200, { ok: true });
    }
    await redis('SET', 'elo:' + user.id, JSON.stringify(next));
    await redis('HSET', 'stats:' + user.id, 'name', user.name);
    await redis('SADD', 'players', user.id);
    send(res, failed ? 502 : 200, failed ? { error: failed } : { ok: true, chesscom: next.chesscom ? next.chesscom.verified : null });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
