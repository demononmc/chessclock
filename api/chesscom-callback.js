const { cors } = require('./_lib');

// Chess.com OAuth callback for the web (non-native) flow.
// Chess.com redirects the popup here with ?code=...&state=... (or ?error=...).
// Exchanges the code for an access token server-side, fetches the username,
// and posts the result back to the opener via postMessage, then closes.
// Needs CHESSCOM_CLIENT_ID and CHESSCOM_CLIENT_SECRET set in Vercel env vars.
module.exports = async (req, res) => {
  if (cors(req, res)) return;
  const url = new URL(req.url, 'https://' + req.headers.host);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');
  const server = 'https://' + req.headers.host;

  const cookieMatch = /(?:^|;\s*)cc_state=([^;]+)/.exec(req.headers.cookie || '');
  const savedState = cookieMatch ? decodeURIComponent(cookieMatch[1]) : null;

  const fail = (err) => {
    const html = `<!doctype html><html><body><script>
      (function(){
        const data = {chesscomError: ${JSON.stringify(err)}, chesscomState: ${JSON.stringify(state)}};
        if (window.opener) window.opener.postMessage(data, '*');
        window.close();
      })();
    </script></body></html>`;
    res.setHeader('Content-Type', 'text/html');
    res.end(html);
  };

  if (error || !code || !state || state !== savedState) {
    return fail(error || 'invalid_request');
  }

  try {
    const clientId = process.env.CHESSCOM_CLIENT_ID;
    const clientSecret = process.env.CHESSCOM_CLIENT_SECRET;
    if (!clientId || !clientSecret) return fail('not_configured');

    // Exchange code for access token
    const tokenRes = await fetch('https://api.chess.com/oauth', {
      method: 'POST',
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({grant_type: 'authorization_code', client_id: clientId, client_secret: clientSecret, code, redirect_uri: server + '/api/chesscom-callback'})
    });
    const tokenData = await tokenRes.json();
    if (!tokenData || !tokenData.access_token) return fail('token_failed');

    // Get the authenticated user's username from Chess.com
    let username = '';
    try {
      const meRes = await fetch('https://api.chess.com/user/me', {
        headers: {Authorization: 'Bearer ' + tokenData.access_token}
      });
      if (meRes.ok) {
        const me = await meRes.json();
        username = me.username || '';
      }
    } catch (e) {}

    const html = `<!doctype html><html><body><script>
      (function(){
        const data = {chesscomUsername: ${JSON.stringify(username)}, chesscomAccessToken: ${JSON.stringify(tokenData.access_token)}, chesscomState: ${JSON.stringify(state)}};
        if (window.opener) window.opener.postMessage(data, '*');
        window.close();
      })();
    </script></body></html>`;
    res.setHeader('Content-Type', 'text/html');
    res.end(html);
  } catch (e) {
    fail('server_error');
  }
};
