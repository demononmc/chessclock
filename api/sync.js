const { readToken, redis, cors, send } = require('./_lib');

// One saved copy per GitHub account, readable only by that account.
module.exports = async (req, res) => {
  if (cors(req, res)) return;
  try {
    const user = readToken(req.headers.authorization);
    if (!user) return send(res, 401, { error: 'Sign in again' });
    if (req.method === 'GET') return send(res, 200, { data: JSON.parse(await redis('GET', 'sync:' + user.id) || 'null') });
    if (req.method !== 'POST') return send(res, 405, { error: 'Use GET or POST' });
    const data = req.body?.data;
    if (!data || !Array.isArray(data.profiles) || !Array.isArray(data.games)) return send(res, 400, { error: 'Nothing to save' });
    const text = JSON.stringify(data);
    if (text.length > 800000) return send(res, 413, { error: 'Too much to save. Remove some photos or old games' });
    await redis('SET', 'sync:' + user.id, text);
    send(res, 200, { ok: true });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
