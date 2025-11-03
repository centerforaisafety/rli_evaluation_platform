const express = require('express');
const router = express.Router();
const { generateToken, verifyPassword, requireAuth, getValidTokens, revokeToken } = require('../middleware/auth');

// Login with password
router.post('/login', (req, res) => {
  const { password } = req.body;
  
  if (!password) {
    return res.status(400).json({ error: 'Password required' });
  }
  
  if (!verifyPassword(password)) {
    return res.status(401).json({ error: 'Invalid password' });
  }
  
  const token = generateToken();
  
  // Set cookie for browser sessions
  res.cookie('authToken', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
  });
  
  res.json({ 
    success: true, 
    token,
    message: 'Login successful'
  });
});

// Generate a new access token (requires auth)
router.post('/generate-token', requireAuth, (req, res) => {
  const { note } = req.body;
  const token = generateToken();
  
  res.json({ 
    token,
    note: note || 'Generated token',
    createdAt: new Date().toISOString(),
    expiresIn: '7 days'
  });
});

// List all valid tokens (requires auth)
router.get('/tokens', requireAuth, (req, res) => {
  const tokens = getValidTokens();
  res.json({ tokens });
});

// Revoke a token (requires auth)
router.delete('/tokens/:tokenId', requireAuth, (req, res) => {
  const { tokenId } = req.params;
  revokeToken(tokenId);
  res.json({ success: true, message: 'Token revoked' });
});

// Logout
router.post('/logout', (req, res) => {
  res.clearCookie('authToken');
  res.json({ success: true, message: 'Logged out' });
});

// Check auth status
router.get('/status', (req, res) => {
  const token = req.cookies?.authToken || 
                req.headers.authorization?.replace('Bearer ', '') ||
                req.query.token;
  
  if (!token) {
    return res.json({ authenticated: false });
  }
  
  try {
    const jwt = require('jsonwebtoken');
    const decoded = jwt.verify(token, require('../middleware/auth').JWT_SECRET);
    
    if (getValidTokens().includes(decoded.id)) {
      return res.json({ 
        authenticated: true,
        user: decoded
      });
    }
  } catch (error) {
    // Invalid token
  }
  
  res.json({ authenticated: false });
});

module.exports = router;