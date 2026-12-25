const { redis, pipeline, cors, send } = require('./_lib');

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  try {
    const ids = await redis('SMEMBERS', 'players');
    const stats = ids.length ? await pipeline(ids.map(id => ['HGETALL', 'stats:' + id])) : [];
    const rows = stats.map(list => {
      const s = {};
      for (let i = 0; i < list.length; i += 2) s[list[i]] = list[i + 1];
      const w = Number(s.w || 0), d = Number(s.d || 0), l = Number(s.l || 0);
      return { name: s.name, w, d, l, points: w + d / 2 };
    });
    rows.sort((a, b) => b.points - a.points || a.l - b.l);
    send(res, 200, rows.slice(0, 100));
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
