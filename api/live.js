const { readToken, redis, cors, send } = require('./_lib');

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  try {
    if (req.method === 'POST') {
      const user = readToken(req.headers.authorization);
      if (!user) return send(res, 401, { error: 'Sign in again' });
      const { playing, to, white, tc } = req.body || {};
      if (!playing) {
        await redis('DEL', 'live:' + user.id);
        return send(res, 200, { ok: true });
      }
      // Only GitHub names are shared. A local opponent appears as Guest.
      const other = /^\d{1,20}$/.test(to) ? await redis('HGET', 'stats:' + to, 'name') : null;
      const names = white ? [user.name, other || 'Guest'] : [other || 'Guest', user.name];
      // Disappears by itself if the phone stops checking in.
      await redis('SET', 'live:' + user.id, JSON.stringify({ names, tc: String(tc).slice(0, 10) }), 'EX', '90');
      await redis('SADD', 'living', user.id);
      return send(res, 200, { ok: true });
    }
    if (new URL(req.url || '/', 'https://x').searchParams.get('done')) {
      return send(res, 200, (await redis('LRANGE', 'done', '0', '29')).map(x => JSON.parse(x)));
    }
    const ids = (await redis('SMEMBERS', 'living')).slice(0, 100);
    const found = ids.length ? await redis('MGET', ...ids.map(id => 'live:' + id)) : [];
    const gone = ids.filter((id, i) => !found[i]);
    if (gone.length) await redis('SREM', 'living', ...gone);
    send(res, 200, found.filter(Boolean).map(x => JSON.parse(x)));
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
