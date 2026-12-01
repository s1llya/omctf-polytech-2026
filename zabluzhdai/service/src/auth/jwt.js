import jwt from 'jsonwebtoken';

export function signJwt(config, user) {
  return jwt.sign(
    { sub: user.id, username: user.username, role: user.role },
    config.jwtSecret,
    { algorithm: 'HS256', expiresIn: config.jwtTtlSeconds },
  );
}

export function verifyJwt(config, token) {
  try {
    return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
}
