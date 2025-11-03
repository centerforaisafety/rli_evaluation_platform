const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

// Get secret from environment or generate a random one
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH || bcrypt.hashSync(process.env.ADMIN_PASSWORD || 'admin123', 10);

// Token expiry time (7 days)
const TOKEN_EXPIRY = '7d';

// Store valid tokens (in production, use Redis or database)
const validTokens = new Set();

// Generate a new access token
function generateToken() {
  const tokenId = crypto.randomBytes(16).toString('hex');
  const token = jwt.sign(
    { 
      id: tokenId,
      type: 'access',
      createdAt: new Date().toISOString()
    }, 
    JWT_SECRET, 
    { expiresIn: TOKEN_EXPIRY }
  );
  
  validTokens.add(tokenId);
  return token;
}

// Verify admin password
function verifyPassword(password) {
  return bcrypt.compareSync(password, ADMIN_PASSWORD_HASH);
}

// Middleware to check if user is authenticated
function requireAuth(req, res, next) {
  // Check for token in various places
  const token = req.cookies?.authToken || 
                req.headers.authorization?.replace('Bearer ', '') ||
                req.query.token;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    
    // Check if token is in valid tokens set
    if (!validTokens.has(decoded.id)) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    
    req.user = decoded;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired' });
    }
    return res.status(401).json({ error: 'Invalid token' });
  }
}

// Middleware to check auth for specific routes
function checkAuth(req, res, next) {
  // Allow comparison pages to be accessed with token in URL
  if (req.path.startsWith('/compare/') || req.path.startsWith('/api/comparisons/')) {
    // Check if there's a token anywhere
    const token = req.cookies?.authToken || 
                  req.headers.authorization?.replace('Bearer ', '') ||
                  req.query.token;
    
    if (token) {
      try {
        const decoded = jwt.verify(token, JWT_SECRET);
        if (validTokens.has(decoded.id)) {
          req.user = decoded;
        }
      } catch (error) {
        // Invalid token, but still allow access to comparison pages
      }
    }
    return next();
  }
  
  // For admin routes, require authentication
  if (req.path === '/' || req.path.startsWith('/api/generator') || req.path === '/admin') {
    return requireAuth(req, res, next);
  }
  
  // All other routes are public
  next();
}

// Revoke a token
function revokeToken(tokenId) {
  validTokens.delete(tokenId);
}

// Get all valid tokens (for admin interface)
function getValidTokens() {
  return Array.from(validTokens);
}

module.exports = {
  generateToken,
  verifyPassword,
  requireAuth,
  checkAuth,
  revokeToken,
  getValidTokens,
  JWT_SECRET
};