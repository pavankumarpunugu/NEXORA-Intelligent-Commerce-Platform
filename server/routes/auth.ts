import express from 'express';
import { db, nowIso } from '../db.ts';
import { ADMIN_PERMISSIONS, createNotification, logAudit, newId, serializeUser } from '../helpers.ts';
import {
  generateToken,
  hashPassword,
  hashToken,
  isValidEmail,
  validatePasswordStrength,
  verifyPassword,
} from '../security.ts';

export type AuthUser = ReturnType<typeof serializeUser>;

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
      sessionTokenHash?: string;
    }
  }
}

export function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const t = header.slice(7).trim();
    if (t.length >= 20) return t;
  }
  return null;
}

export function attachAuth(req: express.Request, _res: express.Response, next: express.NextFunction) {
  const raw = extractBearerToken(req);
  if (!raw) return next();
  const th = hashToken(raw);
  const row = db
    .prepare(
      `SELECT u.*, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(th) as Record<string, unknown> | undefined;
  if (!row) return next();
  if (new Date(String(row.expires_at)).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(th);
    return next();
  }
  if (!row.is_active) return next();
  req.authUser = serializeUser(row);
  req.sessionTokenHash = th;
  return next();
}

export function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  return next();
}

export function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.authUser.role !== 'ADMIN' && req.authUser.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  return next();
}

export function requireSuperAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.authUser.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Super Administrator privileges required.' });
  }
  return next();
}

function createSession(userId: string, rememberMe: boolean, userAgent: string) {
  const rawToken = generateToken(32);
  const tokenHash = hashToken(rawToken);
  const ttlMs = (rememberMe ? 30 : 1) * 86400000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, remember_me, user_agent, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(tokenHash, userId, rememberMe ? 1 : 0, userAgent.slice(0, 200), expiresAt, nowIso());
  return { token: rawToken, expiresAt };
}

export const authRouter = express.Router();

// First-run Super Admin setup status
authRouter.get('/setup-status', (_req, res) => {
  const envConfigured = Boolean(
    process.env.ADMIN_BOOTSTRAP_EMAIL && process.env.ADMIN_BOOTSTRAP_PASSWORD,
  );
  const superAdminCount = (
    db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'SUPER_ADMIN'`).get() as { c: number }
  ).c;
  res.json({
    needsAdminSetup: superAdminCount === 0 && !envConfigured,
    hasSuperAdmin: superAdminCount > 0,
    emailConfigured: false, // SMTP not configured in preview sandbox
  });
});

// One-time atomic first-run Super Admin claim (locks itself immediately once claimed)
authRouter.post('/setup-admin', (req, res) => {
  const envConfigured = Boolean(
    process.env.ADMIN_BOOTSTRAP_EMAIL && process.env.ADMIN_BOOTSTRAP_PASSWORD,
  );
  if (envConfigured) {
    return res.status(403).json({ error: 'Admin account is already managed via environment configuration.' });
  }
  const superAdminCount = (
    db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'SUPER_ADMIN'`).get() as { c: number }
  ).c;
  if (superAdminCount > 0) {
    return res.status(403).json({ error: 'Initial Super Administrator has already been configured.' });
  }

  const fullName = String(req.body?.fullName || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!fullName) return res.status(400).json({ error: 'Full name is required.' });
  if (!isValidEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  const pwErr = validatePasswordStrength(password);
  if (pwErr) return res.status(400).json({ error: pwErr });

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return res.status(409).json({ error: 'An account with this email already exists.' });

  const id = newId('usr');
  const now = nowIso();
  db.prepare(
    `INSERT INTO users (id, email, full_name, phone, password_hash, role, is_active, is_email_verified, permissions_json, created_at, updated_at)
     VALUES (?, ?, ?, '', ?, 'SUPER_ADMIN', 1, 1, ?, ?, ?)`,
  ).run(id, email, fullName, hashPassword(password), JSON.stringify([...ADMIN_PERMISSIONS]), now, now);

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown>;
  const user = serializeUser(userRow);
  const session = createSession(id, true, String(req.headers['user-agent'] || ''));
  logAudit({ id, email, role: 'SUPER_ADMIN' }, 'SUPER_ADMIN_CLAIMED', email, `First-run Super Admin initialized for ${email}`);
  return res.status(201).json({ user, token: session.token, expiresAt: session.expiresAt });
});

// Customer registration (always forces role = CUSTOMER server-side)
authRouter.post('/register', (req, res) => {
  const fullName = String(req.body?.fullName || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const phone = String(req.body?.phone || '').trim();
  const password = String(req.body?.password || '');
  const confirmPassword = String(req.body?.confirmPassword || '');
  const acceptTerms = Boolean(req.body?.acceptTerms);

  if (fullName.length < 2) return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
  if (!isValidEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (phone && phone.replace(/\D/g, '').length < 8) {
    return res.status(400).json({ error: 'Enter a valid phone number.' });
  }
  const pwErr = validatePasswordStrength(password);
  if (pwErr) return res.status(400).json({ error: pwErr });
  if (password !== confirmPassword) return res.status(400).json({ error: 'Passwords do not match.' });
  if (!acceptTerms) return res.status(400).json({ error: 'You must accept the terms and conditions.' });

  const dup = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (dup) return res.status(409).json({ error: 'An account with this email already exists.' });

  const id = newId('usr');
  const now = nowIso();
  db.prepare(
    `INSERT INTO users (id, email, full_name, phone, password_hash, role, is_active, is_email_verified, loyalty_points, permissions_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'CUSTOMER', 1, 0, 100, '[]', ?, ?)`,
  ).run(id, email, fullName, phone, hashPassword(password), now, now);

  createNotification(
    id,
    'Welcome to NEXORA',
    'Your account is active with 100 welcome loyalty points. Note: email verification is skipped because SMTP is not configured in preview.',
    'WELCOME',
  );

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown>;
  const user = serializeUser(userRow);
  const session = createSession(id, false, String(req.headers['user-agent'] || ''));
  return res.status(201).json({ user, token: session.token, expiresAt: session.expiresAt });
});

// Login (Customer, Admin, Super Admin)
authRouter.post('/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const rememberMe = Boolean(req.body?.rememberMe);

  if (!email || !password) {
    return res.status(400).json({ error: 'Email/username and password are required.' });
  }

  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as Record<string, unknown> | undefined;
  if (!row || !verifyPassword(password, String(row.password_hash))) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  if (!row.is_active) {
    return res.status(403).json({ error: 'Your account has been deactivated. Contact support.' });
  }

  const user = serializeUser(row);
  const session = createSession(user.id, rememberMe, String(req.headers['user-agent'] || ''));
  if (user.role !== 'CUSTOMER') {
    logAudit({ id: user.id, email: user.email, role: user.role }, 'ADMIN_LOGIN', user.email, `Signed into console (${user.role})`);
  }
  return res.json({ user, token: session.token, expiresAt: session.expiresAt });
});

// Logout (invalidates server session token)
authRouter.post('/logout', requireAuth, (req, res) => {
  if (req.sessionTokenHash) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionTokenHash);
  }
  res.json({ ok: true });
});

// Current authenticated user
authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.authUser });
});

// Update profile
authRouter.patch('/profile', requireAuth, (req, res) => {
  const user = req.authUser!;
  const fullName = req.body?.fullName !== undefined ? String(req.body.fullName).trim() : user.fullName;
  const phone = req.body?.phone !== undefined ? String(req.body.phone).trim() : user.phone;
  const preferredCategory =
    req.body?.preferredCategory !== undefined ? String(req.body.preferredCategory).trim() : user.preferredCategory;
  const newsletterOptIn =
    req.body?.newsletterOptIn !== undefined ? (req.body.newsletterOptIn ? 1 : 0) : user.newsletterOptIn ? 1 : 0;

  if (fullName.length < 2) return res.status(400).json({ error: 'Full name must be at least 2 characters.' });

  db.prepare(
    `UPDATE users SET full_name = ?, phone = ?, preferred_category = ?, newsletter_opt_in = ?, updated_at = ? WHERE id = ?`,
  ).run(fullName, phone, preferredCategory, newsletterOptIn, nowIso(), user.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as Record<string, unknown>;
  res.json({ user: serializeUser(updated) });
});

// Change password (requires current password)
authRouter.post('/change-password', requireAuth, (req, res) => {
  const user = req.authUser!;
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  const confirmPassword = String(req.body?.confirmPassword || '');

  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as { password_hash: string };
  if (!verifyPassword(currentPassword, row.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }
  const pwErr = validatePasswordStrength(newPassword);
  if (pwErr) return res.status(400).json({ error: pwErr });
  if (newPassword !== confirmPassword) return res.status(400).json({ error: 'New passwords do not match.' });

  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    hashPassword(newPassword),
    nowIso(),
    user.id,
  );
  // Revoke all other sessions for security
  if (req.sessionTokenHash) {
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(user.id, req.sessionTokenHash);
  }
  createNotification(user.id, 'Password Updated', 'Your account password was changed and other sessions were signed out.', 'SECURITY');
  res.json({ ok: true, message: 'Password updated successfully.' });
});

// Forgot password (returns honest preview note; SMTP is not configured in sandbox)
authRouter.post('/forgot-password', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!isValidEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });

  const row = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(email) as
    | { id: string; password_hash: string }
    | undefined;
  if (!row || row.password_hash === 'DISABLED_DEMO_SEED') {
    return res.json({
      ok: true,
      emailConfigured: false,
      message: 'If an eligible account exists for that email, a reset link has been prepared.',
    });
  }

  const rawResetToken = generateToken(16);
  const th = hashToken(rawResetToken);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO password_resets (id, user_id, token_hash, expires_at, used_at, created_at)
     VALUES (?, ?, ?, ?, NULL, ?)`,
  ).run(newId('rst'), row.id, th, expiresAt, nowIso());

  return res.json({
    ok: true,
    emailConfigured: false,
    message:
      'SMTP email is not configured in this preview environment. Use the one-time reset token below within 30 minutes.',
    previewResetToken: rawResetToken,
  });
});

// Reset password using one-time token
authRouter.post('/reset-password', (req, res) => {
  const token = String(req.body?.token || '').trim();
  const newPassword = String(req.body?.newPassword || '');
  const confirmPassword = String(req.body?.confirmPassword || '');

  if (!token) return res.status(400).json({ error: 'Reset token is required.' });
  const pwErr = validatePasswordStrength(newPassword);
  if (pwErr) return res.status(400).json({ error: pwErr });
  if (newPassword !== confirmPassword) return res.status(400).json({ error: 'Passwords do not match.' });

  const th = hashToken(token);
  const resetRow = db
    .prepare('SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL')
    .get(th) as Record<string, unknown> | undefined;
  if (!resetRow || new Date(String(resetRow.expires_at)).getTime() < Date.now()) {
    return res.status(400).json({ error: 'Invalid or expired reset token.' });
  }

  const now = nowIso();
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    hashPassword(newPassword),
    now,
    String(resetRow.user_id),
  );
  db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(now, String(resetRow.id));
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(String(resetRow.user_id));
  return res.json({ ok: true, message: 'Password reset successfully. Please sign in.' });
});

// Active sessions for current user
authRouter.get('/sessions', requireAuth, (req, res) => {
  const rows = db
    .prepare('SELECT token_hash, remember_me, user_agent, expires_at, created_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.authUser!.id) as Record<string, unknown>[];
  res.json({
    sessions: rows.map((r) => ({
      id: String(r.token_hash).slice(0, 12),
      rememberMe: Boolean(r.remember_me),
      userAgent: String(r.user_agent || 'Browser session'),
      expiresAt: String(r.expires_at),
      createdAt: String(r.created_at),
      isCurrent: r.token_hash === req.sessionTokenHash,
    })),
  });
});

authRouter.post('/sessions/revoke-others', requireAuth, (req, res) => {
  if (req.sessionTokenHash) {
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(
      req.authUser!.id,
      req.sessionTokenHash,
    );
  }
  res.json({ ok: true });
});
