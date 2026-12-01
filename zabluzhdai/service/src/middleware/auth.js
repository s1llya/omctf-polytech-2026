import { verifyJwt } from '../auth/jwt.js';

function bearerFrom(req) {
  const header = req.get('authorization') || '';
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  if (req.cookies && req.cookies.session) return req.cookies.session;
  return null;
}

function looksLikeJwt(value) {
  return typeof value === 'string' && value.split('.').length === 3;
}

export function createAuthenticate({ config, store }) {
  return async function authenticate(req, _res, next) {
    try {
      const credential = bearerFrom(req);
      if (!credential) return next();

      if (looksLikeJwt(credential)) {
        const claims = verifyJwt(config, credential);
        if (!claims) return next();
        const user = await store.findUserById(claims.sub);
        if (user) req.user = { id: user.id, username: user.username, role: user.role };
        return next();
      }

      const record = await store.findToken(credential);
      if (record) {
        const user = await store.findUserById(record.user_id);
        if (user) req.user = { id: user.id, username: user.username, role: user.role };
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export function requireAuth() {
  return function (req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'unauthorized' });
    return next();
  };
}
