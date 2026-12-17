const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { getDb } = require('../config/db');
const { getJwtSecret } = require('../middleware/auth');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_ROLES = new Set(['admin', 'student']);
const SALT_ROUNDS = 10;

/**
 * Register a new user with hashed password using bcrypt.
 * POST /api/auth/register
 */
async function register(req, res, next) {
  try {
    const { name = '', email, password, role = 'student' } = req.body || {};

    if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({ error: 'A valid email address is required.' });
    }

    if (!password || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({
        error: 'Password is required and must be at least 6 characters long.',
      });
    }

    const normalizedRole = typeof role === 'string' ? role.trim().toLowerCase() : '';
    if (!VALID_ROLES.has(normalizedRole)) {
      return res.status(400).json({
        error: "Invalid role. Allowed roles are 'admin' and 'student'.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const trimmedName = typeof name === 'string' ? name.trim() : '';

    const db = getDb();
    const existing = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(normalizedEmail);

    if (existing) {
      return res.status(409).json({ error: 'Email is already registered.' });
    }

    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

    const result = db
      .prepare(
        'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)'
      )
      .run(trimmedName, normalizedEmail, hashedPassword, normalizedRole);

    const createdUser = db
      .prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?')
      .get(result.lastInsertRowid);

    return res.status(201).json({
      message: 'User registered successfully.',
      user: createdUser,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Authenticate a user by email and password and return a signed JWT.
 * POST /api/auth/login
 */
async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};

    if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const db = getDb();
    const user = db
      .prepare('SELECT id, name, email, password, role FROM users WHERE email = ?')
      .get(normalizedEmail);

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      getJwtSecret(),
      { expiresIn: process.env.JWT_EXPIRES_IN || '1d' }
    );

    return res.status(200).json({
      message: 'Login successful.',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  register,
  login,
};
