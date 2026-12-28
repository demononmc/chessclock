const { redis, pipeline, cors, send } = require('./_lib');

// The account name stays on the server.
const publicElo = text => {
  if (!text) return null;
  let saved = JSON.parse(text);
  if (saved.site) saved = { [saved.site]: saved };
  const out = {};
  for (const [site, x] of Object.entries(saved)) out[site] = { rating: x.rating, kind: x.kind, verified: x.verified };
  return out;
};

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  try {
    const ids = await redis('SMEMBERS', 'players');
    const found = ids.length ? await pipeline(ids.flatMap(id => [['HGETALL', 'stats:' + id], ['GET', 'elo:' + id]])) : [];
    const rows = ids.map((id, n) => {
      const list = found[n * 2] || [], s = {};
      for (let i = 0; i < list.length; i += 2) s[list[i]] = list[i + 1];
      const w = Number(s.w || 0), d = Number(s.d || 0), l = Number(s.l || 0);
      return { id, name: s.name, w, d, l, points: w + d / 2, elo: publicElo(found[n * 2 + 1]) };
    });
    rows.sort((a, b) => b.points - a.points || a.l - b.l);
    const q = String(new URL(req.url || '/', 'https://x').searchParams.get('q') || '').toLowerCase().slice(0, 40);
    send(res, 200, rows.filter(r => String(r.name).toLowerCase().includes(q)).slice(0, 100));
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
