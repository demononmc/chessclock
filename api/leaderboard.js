const { redis, pipeline, cors, send } = require('./_lib');

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  try {
    const ids = await redis('SMEMBERS', 'players');
    const found = ids.length ? await pipeline(ids.flatMap(id => [['HGETALL', 'stats:' + id], ['GET', 'elo:' + id]])) : [];
    const rows = ids.map((id, n) => {
      const list = found[n * 2] || [], s = {};
      for (let i = 0; i < list.length; i += 2) s[list[i]] = list[i + 1];
      const w = Number(s.w || 0), d = Number(s.d || 0), l = Number(s.l || 0);
      return { id, name: s.name, w, d, l, points: w + d / 2, elo: found[n * 2 + 1] ? JSON.parse(found[n * 2 + 1]) : null };
    });
    rows.sort((a, b) => b.points - a.points || a.l - b.l);
    send(res, 200, rows.slice(0, 100));
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
