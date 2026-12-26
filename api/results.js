const { readToken, redis, finished, cors, send } = require('./_lib');

// Counts each game once, even if the phone sends it again. At most 200 a day per player.
const ADD = `
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
local today = redis.call('INCR', KEYS[2])
if today == 1 then redis.call('EXPIRE', KEYS[2], 86400) end
if today > 200 then return 0 end
redis.call('SET', KEYS[1], '1')
redis.call('HINCRBY', KEYS[3], ARGV[1], 1)
redis.call('HSET', KEYS[3], 'name', ARGV[2])
redis.call('SADD', KEYS[4], ARGV[3])
return 1`;

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  try {
    const user = readToken(req.headers.authorization);
    if (!user) return send(res, 401, { error: 'Sign in again' });
    const rows = (Array.isArray(req.body) ? req.body : [])
      .filter(r => r && /^[0-9a-f-]{36}$/.test(r.id) && ['w', 'd', 'l'].includes(r.outcome))
      .slice(0, 50);
    for (const r of rows) {
      const added = await redis('EVAL', ADD, '4', `game:${user.id}:${r.id}`, `today:${user.id}`, `stats:${user.id}`, 'players', r.outcome, user.name, user.id);
      // The list is a nicety: a failure here must not make the phone resend the game.
      if (added) await finished([user.name, 'Guest'], r.outcome === 'd' ? null : r.outcome === 'w' ? 0 : 1, r.tc).catch(e => console.error(e.message));
    }
    send(res, 200, { ok: true });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
