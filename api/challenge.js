const { readToken, redis, pipeline, finished, cors, send } = require('./_lib');

// A challenge result counts for nobody until the opponent confirms it.
const OFFER = `
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
if redis.call('HLEN', KEYS[3]) >= 30 then return 0 end
local today = redis.call('INCR', KEYS[2])
if today == 1 then redis.call('EXPIRE', KEYS[2], 86400) end
if today > 100 then return 0 end
redis.call('SET', KEYS[1], '1')
redis.call('HSET', KEYS[3], ARGV[1], ARGV[2])
return 1`;
const ACCEPT = `
if redis.call('HDEL', KEYS[1], ARGV[1]) == 0 then return 0 end
redis.call('HINCRBY', KEYS[2], ARGV[2], 1)
redis.call('HINCRBY', KEYS[3], ARGV[3], 1)
redis.call('HSET', KEYS[3], 'name', ARGV[4])
redis.call('SADD', KEYS[4], ARGV[5], ARGV[6])
return 1`;
const flip = { w: 'l', l: 'w', d: 'd' };

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  try {
    const user = readToken(req.headers.authorization);
    if (!user) return send(res, 401, { error: 'Sign in again' });
    const inbox = 'pending:' + user.id;

    if (req.method === 'GET') {
      // Being signed in is enough to be found in Search.
      await pipeline([['HSET', 'stats:' + user.id, 'name', user.name], ['SADD', 'players', user.id]]);
      const list = await redis('HGETALL', inbox);
      const out = [];
      for (let i = 0; i < list.length; i += 2) out.push({ id: list[i], ...JSON.parse(list[i + 1]) });
      return send(res, 200, out);
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Use GET or POST' });

    const { id, to, outcome, tc, answer } = req.body || {};
    if (!/^[0-9a-f-]{36}$/.test(id)) return send(res, 400, { error: 'Bad game' });

    if (answer) {
      const saved = await redis('HGET', inbox, id);
      if (!saved) return send(res, 200, { ok: true });
      if (answer === 'accept') {
        const game = JSON.parse(saved);
        const added = await redis('EVAL', ACCEPT, '4', inbox, 'stats:' + game.from, 'stats:' + user.id, 'players',
          id, game.outcome, flip[game.outcome], user.name, game.from, user.id);
        // Only confirmed challenges are shown publicly.
        if (added) await finished([game.name, user.name], game.outcome === 'd' ? null : game.outcome === 'w' ? 0 : 1, game.tc).catch(e => console.error(e.message));
      } else {
        await redis('HDEL', inbox, id);
      }
      return send(res, 200, { ok: true });
    }

    if (!/^\d{1,20}$/.test(to) || to === user.id || !flip[outcome]) return send(res, 400, { error: 'Bad challenge' });
    if (!(await redis('SISMEMBER', 'players', to))) return send(res, 400, { error: 'No such player' });
    const game = JSON.stringify({ from: user.id, name: user.name, outcome, tc: String(tc).slice(0, 10), at: Date.now() });
    await redis('EVAL', OFFER, '3', `game:${user.id}:${id}`, 'today:' + user.id, 'pending:' + to, id, game);
    send(res, 200, { ok: true });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
