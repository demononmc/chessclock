const crypto = require('crypto');
const { ready, send } = require('./_lib');

module.exports = (req, res) => {
  if (!ready()) return send(res, 500, { error: 'Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Vercel, then redeploy.' });
  const state = crypto.randomBytes(16).toString('hex');
  const query = new URLSearchParams({
    client_id: process.env.GITHUB_CLIENT_ID,
    redirect_uri: `https://${req.headers.host}/api/callback`,
    state,
  });
  // web=1 means sign-in started in a browser, so return to the website, not the app.
  const web = new URL(req.url || '/', 'https://x').searchParams.get('web') === '1' ? 1 : 0;
  const flags = 'Path=/api; Max-Age=600; HttpOnly; Secure; SameSite=Lax';
  res.setHeader('Set-Cookie', [`state=${state}; ${flags}`, `web=${web}; ${flags}`]);
  res.writeHead(302, { Location: 'https://github.com/login/oauth/authorize?' + query });
  res.end();
};
