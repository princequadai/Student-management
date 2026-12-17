const jwt = require('jsonwebtoken');

/**
 * Resolve the JWT signing secret from environment variables.
 * @returns {string}
 */
function getJwtSecret() {
  return process.env.JWT_SECRET || 'dev-secret-change-in-production';
}

/**
 * Verify JWT Bearer token from the Authorization header and attach user info to req.user.
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Access denied. Authorization header with Bearer token is required.',
    });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({
      error: 'Access denied. Token is missing.',
    });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    req.user = {
      id: decoded.id,
      email: decoded.email,
      role: decoded.role,
    };
    return next();
  } catch (err) {
    return res.status(401).json({
      error: 'Invalid or expired token.',
    });
  }
}

/**
 * Restrict route access to users whose role is included in allowedRoles.
 * @param {...string} allowedRoles
 */
function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Forbidden. You do not have permission to perform this action.',
      });
    }
    return next();
  };
}

module.exports = {
  getJwtSecret,
  authenticate,
  authorizeRoles,
};
