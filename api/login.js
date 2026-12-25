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
  res.setHeader('Set-Cookie', `state=${state}; Path=/api; Max-Age=600; HttpOnly; Secure; SameSite=Lax`);
  res.writeHead(302, { Location: 'https://github.com/login/oauth/authorize?' + query });
  res.end();
};
