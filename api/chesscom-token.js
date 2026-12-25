const { cors, send } = require('./_lib');

// Exchanges a Chess.com OAuth authorization code for an access token.
// Needs CHESSCOM_CLIENT_ID and CHESSCOM_CLIENT_SECRET set in Vercel env vars.
module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  try {
    const { code, redirect_uri } = req.body || {};
    if (!code) return send(res, 400, { error: 'Missing code' });
    const clientId = process.env.CHESSCOM_CLIENT_ID;
    const clientSecret = process.env.CHESSCOM_CLIENT_SECRET;
    if (!clientId || !clientSecret) return send(res, 500, { error: 'Chess.com OAuth not configured' });
    const r = await fetch('https://api.chess.com/oauth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, client_secret: clientSecret, code, redirect_uri })
    });
    const data = await r.json();
    if (!r.ok || !data.access_token) return send(res, 400, { error: data.error_description || 'Token exchange failed' });
    send(res, 200, { access_token: data.access_token });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
