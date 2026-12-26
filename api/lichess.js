// Lichess won't redirect to "chessclock://", so it comes here and we hand it to the app.
module.exports = (req, res) => {
  const from = new URL(req.url, 'https://' + req.headers.host).searchParams;
  const to = new URLSearchParams();
  for (const key of ['code', 'state', 'error']) if (from.get(key)) to.set(key, from.get(key));
  res.writeHead(302, { Location: 'chessclock://login?' + to });
  res.end();
};
