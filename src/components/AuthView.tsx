import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { apiRequest, setAuthToken } from '../api/client';
import type { AuthUser } from '../types';
import { BrandMark } from './BrandMark';

interface Props {
  mode: 'login' | 'register' | 'forgot';
  needsAdminSetup: boolean;
  onModeChange: (mode: 'login' | 'register' | 'forgot') => void;
  onAuthSuccess: (user: AuthUser, token: string) => void;
  onAdminSetupComplete: (user: AuthUser, token: string) => void;
  redirectNotice?: string | null;
}

function getStrength(pw: string): { score: number; label: string; color: string } {
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw)) score += 1;
  if (/[a-z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 2) return { score, label: 'Weak', color: 'bg-[#FF7B72]' };
  if (score === 3) return { score, label: 'Fair', color: 'bg-amber-400' };
  if (score === 4) return { score, label: 'Good', color: 'bg-[#42D9E8]' };
  return { score, label: 'Strong', color: 'bg-[#20C997]' };
}

export function AuthView({
  mode,
  needsAdminSetup,
  onModeChange,
  onAuthSuccess,
  onAdminSetupComplete,
  redirectNotice,
}: Props) {
  const [showPw, setShowPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // Register state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);

  // Forgot / Reset state
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [previewToken, setPreviewToken] = useState<string | null>(null);
  const [resetNewPw, setResetNewPw] = useState('');
  const [resetConfirmPw, setResetConfirmPw] = useState('');
  const [resetStage, setResetStage] = useState<'request' | 'verify'>('request');

  // First-run Super Admin Setup
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupName, setSetupName] = useState('NEXORA Super Admin');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');

  const pwStrength = getStrength(regPassword);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const data = await apiRequest<{ user: AuthUser; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword, rememberMe }),
      });
      setAuthToken(data.token);
      setSuccess(`Welcome back, ${data.user.fullName}. Redirecting…`);
      setTimeout(() => onAuthSuccess(data.user, data.token), 250);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (regPassword !== regConfirm) {
      setError('Passwords do not match.');
      return;
    }
    if (!acceptTerms) {
      setError('Please accept the terms and conditions.');
      return;
    }
    setLoading(true);
    try {
      const data = await apiRequest<{ user: AuthUser; token: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: regName,
          email: regEmail,
          phone: regPhone,
          password: regPassword,
          confirmPassword: regConfirm,
          acceptTerms,
        }),
      });
      setAuthToken(data.token);
      setSuccess('Account created successfully. Redirecting to your account…');
      setTimeout(() => onAuthSuccess(data.user, data.token), 300);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const data = await apiRequest<{ message: string; previewResetToken?: string }>(
        '/api/auth/forgot-password',
        { method: 'POST', body: JSON.stringify({ email: forgotEmail }) },
      );
      setSuccess(data.message);
      if (data.previewResetToken) {
        setPreviewToken(data.previewResetToken);
        setResetToken(data.previewResetToken);
      }
      setResetStage('verify');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not request reset.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const data = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken, newPassword: resetNewPw, confirmPassword: resetConfirmPw }),
      });
      setSuccess(data.message);
      setResetStage('request');
      setPreviewToken(null);
      setTimeout(() => onModeChange('login'), 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSetupAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const data = await apiRequest<{ user: AuthUser; token: string }>('/api/auth/setup-admin', {
        method: 'POST',
        body: JSON.stringify({ fullName: setupName, email: setupEmail, password: setupPassword }),
      });
      setAuthToken(data.token);
      setSuccess('Super Administrator account claimed. Opening Admin Console…');
      setTimeout(() => onAdminSetupComplete(data.user, data.token), 300);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-12 grid gap-10 lg:grid-cols-12 items-start">
      {/* Left editorial panel */}
      <div className="lg:col-span-5 space-y-6">
        <div className="inline-flex items-center gap-2 text-sm font-bold text-[#101426]">
          <BrandMark /> NEXORA Identity
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-[#171A2B]">
          {mode === 'login' && 'Sign in to your account'}
          {mode === 'register' && 'Create your NEXORA account'}
          {mode === 'forgot' && 'Reset your password'}
        </h1>
        <p className="text-sm leading-relaxed text-[#777E93]">
          Authentication is validated directly by the backend server using salted <code className="font-mono text-xs text-[#536DFF]">scrypt</code> password hashes, revocable session tokens, and role-based access control (<span className="font-medium text-[#171A2B]">Customer</span>, <span className="font-medium text-[#171A2B]">Admin</span>, <span className="font-medium text-[#171A2B]">Super Admin</span>).
        </p>

        <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-5 text-xs text-[#777E93]">
          <div className="flex items-center gap-2 font-semibold text-[#171A2B]">
            <ShieldCheck className="h-4 w-4 text-[#20C997]" /> Verified Session Safeguards
          </div>
          <p>• Session tokens are stored strictly in memory — never in localStorage.</p>
          <p>• Customer accounts cannot access administrator pages or APIs (403 enforced server-side).</p>
          <p>• Changing or resetting your password revokes other active sessions.</p>
        </div>

        {/* One-time First-Run Admin Setup */}
        {needsAdminSetup && (
          <div className="rounded-2xl border border-[#7657FF]/30 bg-[#EAE7FF]/40 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#101426]">
                <Lock className="h-4 w-4 text-[#7657FF]" /> First-Run Admin Setup
              </div>
              <button
                type="button"
                onClick={() => setSetupOpen((v) => !v)}
                className="text-xs font-semibold text-[#536DFF] hover:underline"
              >
                {setupOpen ? 'Hide' : 'Claim Super Admin'}
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-[#525866]">
              No Super Administrator exists yet and <code className="font-mono">ADMIN_BOOTSTRAP_PASSWORD</code> is unset. Claim the initial admin account once — this route locks itself permanently afterward.
            </p>
            {setupOpen && (
              <form onSubmit={handleSetupAdmin} className="space-y-2.5 pt-1">
                <input
                  value={setupName}
                  onChange={(e) => setSetupName(e.target.value)}
                  placeholder="Admin full name"
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="email"
                  value={setupEmail}
                  onChange={(e) => setSetupEmail(e.target.value)}
                  placeholder="Admin email"
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="password"
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="Strong password (8+ chars, A-Z, a-z, 0-9)"
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-[#7657FF] py-2 text-xs font-semibold text-white hover:bg-[#536DFF] disabled:opacity-50"
                >
                  {loading ? 'Initializing…' : 'Create Super Admin Account'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Right form card */}
      <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-7 sm:p-8 shadow-sm space-y-5">
        {/* Mode Switcher */}
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => { setError(null); setSuccess(null); onModeChange('login'); }}
            className={`flex-1 rounded-lg py-2 transition-colors ${mode === 'login' ? 'bg-white text-[#101426] shadow-xs' : 'text-[#777E93] hover:text-[#171A2B]'}`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setError(null); setSuccess(null); onModeChange('register'); }}
            className={`flex-1 rounded-lg py-2 transition-colors ${mode === 'register' ? 'bg-white text-[#101426] shadow-xs' : 'text-[#777E93] hover:text-[#171A2B]'}`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => { setError(null); setSuccess(null); onModeChange('forgot'); }}
            className={`flex-1 rounded-lg py-2 transition-colors ${mode === 'forgot' ? 'bg-white text-[#101426] shadow-xs' : 'text-[#777E93] hover:text-[#171A2B]'}`}
          >
            Reset Password
          </button>
        </div>

        {redirectNotice && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            {redirectNotice}
          </div>
        )}
        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-[#FF7B72]/40 bg-[#FF7B72]/10 px-3.5 py-2.5 text-xs text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#FF7B72]" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div role="status" className="flex items-start gap-2 rounded-lg border border-[#20C997]/40 bg-[#20C997]/10 px-3.5 py-2.5 text-xs text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#20C997]" />
            <span>{success}</span>
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#171A2B]">Email or username</label>
              <input
                type="text"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                required
                autoComplete="username"
                placeholder="you@example.com"
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#7657FF]"
              />
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-medium text-[#171A2B]">Password</label>
                <button
                  type="button"
                  onClick={() => onModeChange('forgot')}
                  className="text-xs font-medium text-[#536DFF] hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 pr-10 text-sm outline-none focus:border-[#7657FF]"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#777E93] hover:text-[#171A2B]"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#777E93] cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded accent-[#7657FF]"
              />
              Remember this session for 30 days
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#101426] py-3 text-sm font-semibold text-white hover:bg-[#171B30] disabled:opacity-50"
            >
              {loading ? 'Signing in…' : 'Sign In Securely'}
            </button>

            <p className="text-center text-xs text-[#777E93]">
              New to NEXORA?{' '}
              <button type="button" onClick={() => onModeChange('register')} className="font-semibold text-[#536DFF] hover:underline">
                Create a customer account
              </button>
            </p>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#171A2B]">Full name</label>
                <input
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  required
                  placeholder="Aarav Mehta"
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#7657FF]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#171A2B]">Phone number</label>
                <input
                  type="tel"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="+91 98450 11223"
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#7657FF]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#171A2B]">Email address</label>
              <input
                type="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                required
                placeholder="you@example.com"
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#7657FF]"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#171A2B]">Password</label>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    required
                    placeholder="Min 8 chars, A-Z, a-z, 0-9"
                    className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 pr-10 text-sm outline-none focus:border-[#7657FF]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label="Toggle password"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#777E93]"
                  >
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#171A2B]">Confirm password</label>
                <div className="relative">
                  <input
                    type={showConfirmPw ? 'text' : 'password'}
                    value={regConfirm}
                    onChange={(e) => setRegConfirm(e.target.value)}
                    required
                    placeholder="Repeat password"
                    className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 pr-10 text-sm outline-none focus:border-[#7657FF]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPw((v) => !v)}
                    aria-label="Toggle confirm password"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#777E93]"
                  >
                    {showConfirmPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            {regPassword && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#777E93]">
                  <span>Password strength</span>
                  <span className="font-semibold text-[#171A2B]">{pwStrength.label}</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div
                      key={i}
                      className={`h-1.5 rounded-full ${i <= pwStrength.score ? pwStrength.color : 'bg-slate-200'}`}
                    />
                  ))}
                </div>
              </div>
            )}

            <label className="flex items-start gap-2 text-xs text-[#777E93] cursor-pointer">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="mt-0.5 rounded accent-[#7657FF]"
              />
              <span>I agree to the NEXORA Terms of Service and Privacy Policy (demo platform; no real payment credentials collected).</span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#101426] py-3 text-sm font-semibold text-white hover:bg-[#171B30] disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              {loading ? 'Creating account…' : 'Create Account'}
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <div className="space-y-4">
            {resetStage === 'request' ? (
              <form onSubmit={handleRequestReset} className="space-y-4">
                <p className="text-xs text-[#777E93]">
                  Enter your account email to generate a one-time password reset token (valid for 30 minutes).
                </p>
                <input
                  type="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  required
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#7657FF]"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#101426] py-3 text-sm font-semibold text-white hover:bg-[#171B30] disabled:opacity-50"
                >
                  <KeyRound className="h-4 w-4" />
                  {loading ? 'Preparing token…' : 'Send Reset Token'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleCompleteReset} className="space-y-3.5">
                {previewToken && (
                  <div className="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
                    <strong>SMTP Preview Token:</strong> <code className="font-mono select-all">{previewToken}</code>
                  </div>
                )}
                <input
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  required
                  placeholder="Paste one-time reset token"
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 font-mono text-xs"
                />
                <input
                  type="password"
                  value={resetNewPw}
                  onChange={(e) => setResetNewPw(e.target.value)}
                  required
                  placeholder="New password (8+ chars, A-Z, a-z, 0-9)"
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <input
                  type="password"
                  value={resetConfirmPw}
                  onChange={(e) => setResetConfirmPw(e.target.value)}
                  required
                  placeholder="Confirm new password"
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setResetStage('request')}
                    className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-medium text-[#171A2B]"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 rounded-lg bg-[#7657FF] py-2.5 text-sm font-semibold text-white hover:bg-[#536DFF]"
                  >
                    {loading ? 'Updating…' : 'Reset Password'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
