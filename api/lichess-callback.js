const { cors } = require('./_lib');

// Lichess OAuth callback for the web (non-native) flow.
// Lichess redirects the popup here with ?code=...&state=... (or ?error=...).
// This page posts the params back to the opener via postMessage, then closes.
module.exports = (req, res) => {
  if (cors(req, res)) return;
  const html = `<!doctype html><html><body><script>
    (function(){
      const params = new URLSearchParams(location.search);
      const data = {};
      if (params.get('code')) data.lichessCode = params.get('code');
      if (params.get('state')) data.lichessState = params.get('state');
      if (params.get('error')) data.lichessError = params.get('error');
      if (window.opener) window.opener.postMessage(data, '*');
      window.close();
    })();
  </script></body></html>`;
  res.setHeader('Content-Type', 'text/html');
  res.end(html);
};
