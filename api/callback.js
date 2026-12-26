const { ready, makeToken } = require('./_lib');

module.exports = async (req, res) => {
  const web = /(?:^|;\s*)web=1(?:;|$)/.test(req.headers.cookie || '');
  const back = fragment => {
    res.writeHead(302, { Location: (web ? '/#' : 'chessclock://login#') + fragment });
    res.end();
  };
  try {
    const url = new URL(req.url, 'https://' + req.headers.host);
    const code = url.searchParams.get('code'), state = url.searchParams.get('state');
    const saved = /(?:^|;\s*)state=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
    if (!ready() || !code || !state || state !== saved) return back('');
    const exchange = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: process.env.GITHUB_CLIENT_ID, client_secret: process.env.GITHUB_CLIENT_SECRET, code }),
    });
    const { access_token } = await exchange.json();
    if (!access_token) return back('');
    const who = await fetch('https://api.github.com/user', {
      headers: { Authorization: 'Bearer ' + access_token, 'User-Agent': 'chessclock' },
    });
    const user = await who.json();
    if (!user.id || !user.login) return back('');
    const seconds = 60 * 60 * 24 * 90;
    const token = makeToken({ id: String(user.id), name: user.login, exp: Date.now() + seconds * 1000 });
    back(new URLSearchParams({ access_token: token, id: String(user.id), name: user.login, expires_in: seconds }));
  } catch (e) {
    back('');
  }
};
