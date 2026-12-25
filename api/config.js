const { cors, send } = require('./_lib');

// Public config for the web app. Returns client IDs needed for OAuth flows.
module.exports = (req, res) => {
  if (cors(req, res)) return;
  send(res, 200, {
    chesscomClientId: process.env.CHESSCOM_CLIENT_ID || ''
  });
};
