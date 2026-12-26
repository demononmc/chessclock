const crypto = require('crypto');

const env = (...names) => names.map(n => process.env[n]).find(Boolean);
const secret = () => crypto.createHash('sha256').update('session:' + env('GITHUB_CLIENT_SECRET')).digest();
const sign = body => crypto.createHmac('sha256', secret()).update(body).digest('base64url');

exports.ready = () => Boolean(env('GITHUB_CLIENT_ID') && env('GITHUB_CLIENT_SECRET'));

exports.makeToken = user => {
  const body = Buffer.from(JSON.stringify(user)).toString('base64url');
  return body + '.' + sign(body);
};

exports.readToken = header => {
  const [body, mac] = String(header || '').replace(/^Bearer /, '').split('.');
  if (!body || !mac || !env('GITHUB_CLIENT_SECRET')) return null;
  const good = Buffer.from(sign(body)), got = Buffer.from(mac);
  if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return null;
  const user = JSON.parse(Buffer.from(body, 'base64url'));
  return user.exp > Date.now() ? user : null;
};

async function call(path, payload) {
  const url = env('KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL');
  const token = env('KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_TOKEN');
  if (!url || !token) throw new Error('Database is not connected');
  const r = await fetch(url + path, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify(payload) });
  if (!r.ok) throw new Error('Database error ' + r.status);
  return r.json();
}
exports.redis = async (...command) => (await call('', command)).result;
exports.pipeline = async commands => (await call('/pipeline', commands)).map(x => x.result);

// Keeps the 30 most recent finished games for the Live tab. `winner` is 0, 1 or null for a draw.
exports.finished = (names, winner, tc) => exports.pipeline([
  ['LPUSH', 'done', JSON.stringify({ names, winner, tc: String(tc).slice(0, 10), at: Date.now() })],
  ['LTRIM', 'done', '0', '29'],
]);

// The app's page lives on its own address, so it needs permission to call us.
exports.cors = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'OPTIONS') return false;
  res.statusCode = 204;
  res.end();
  return true;
};
exports.send = (res, status, data) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
};
