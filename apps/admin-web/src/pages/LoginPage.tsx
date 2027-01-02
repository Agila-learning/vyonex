import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  Mail,
  Shield,
  User,
} from 'lucide-react';
import { VyonexApiError } from '@vyonex/api-client';
import { loginSchema } from '@vyonex/validation';
import { AdminAuthShell } from '../components/auth/AdminAuthShell';
import { useAuth } from '../context/AuthContext';

const ADMIN_REMEMBER_KEY = 'vyonex_admin_web_remember_email';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState(() => localStorage.getItem(ADMIN_REMEMBER_KEY) ?? '');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaPromptVisible, setMfaPromptVisible] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => Boolean(localStorage.getItem(ADMIN_REMEMBER_KEY)));
  const [phase, setPhase] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const parsed = loginSchema.safeParse({
      email,
      password,
      ...(mfaCode.trim() ? { mfaCode: mfaCode.trim() } : {}),
    });
    if (!parsed.success) {
      setPhase('error');
      setFeedback(parsed.error.issues[0]?.message ?? 'Enter a valid email and password');
      return;
    }

    if (rememberMe) {
      localStorage.setItem(ADMIN_REMEMBER_KEY, parsed.data.email);
    } else {
      localStorage.removeItem(ADMIN_REMEMBER_KEY);
    }

    setPhase('loading');
    setFeedback('Verifying administrator credentials & RBAC scope...');
    try {
      await login(parsed.data.email, parsed.data.password, parsed.data.mfaCode);
      setPhase('success');
      setFeedback('Super Admin verified! Opening Control Centre...');
      setTimeout(() => navigate('/', { replace: true }), 550);
    } catch (err) {
      setPhase('error');
      if (err instanceof VyonexApiError) {
        if (err.code === 'ADMIN_MFA_REQUIRED' || err.code === 'INVALID_MFA_CODE') {
          setMfaPromptVisible(true);
        }
        setFeedback(err.message);
      } else {
        setFeedback('Unable to connect right now. Check your internet connection and try again.');
      }
    }
  };

  return (
    <AdminAuthShell>
      <div className="text-center">
        <h2 className="font-heading text-[21px] font-extrabold tracking-tight text-[#111E3C] xl:text-[23px]">
          FIC VYONEX Super Admin
        </h2>
        <p className="mt-0.5 text-[13px] font-medium text-[#64748B] xl:text-sm">
          Access your admin dashboard
        </p>
      </div>

      {/* Warm Amber Access Notice */}
      <div className="mt-3.5 flex items-center gap-2.5 rounded-xl border border-[#F3D17A] bg-[#FEF6E2] px-3 py-2 xl:mt-4 xl:gap-3 xl:px-3.5 xl:py-2.5">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F5BA3D] text-[#081A4B] xl:h-7 xl:w-7">
          <Shield className="h-3.5 w-3.5 fill-current" />
        </span>
        <p className="text-[11.5px] font-medium leading-snug text-[#47330A] xl:text-xs">
          Restricted to verified <strong className="font-extrabold">SUPER_ADMIN</strong> accounts with admin session scope.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-3.5 space-y-3 xl:mt-4 xl:space-y-3.5">
        {/* Administrator Email */}
        <div>
          <label
            htmlFor="admin-login-email"
            className="mb-1.5 flex items-center gap-2 text-[13px] font-bold text-[#14213D]"
          >
            <Mail className="h-3.5 w-3.5 text-[#14213D]" />
            <span>Administrator Email</span>
          </label>
          <div className="flex h-11 items-center gap-2.5 rounded-xl border border-[#DCE4F2] bg-[#F4F7FC] px-3.5 transition-all focus-within:border-[#356DF3] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#356DF3]/10">
            <User className="h-4 w-4 shrink-0 text-[#7B8AA8]" />
            <input
              id="admin-login-email"
              type="email"
              name="email"
              placeholder="superadmin@vyonex.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
              className="w-full bg-transparent text-sm text-[#172033] placeholder-[#7B8AA8] focus:outline-none"
            />
          </div>
        </div>

        {/* Password */}
        <div>
          <label
            htmlFor="admin-login-password"
            className="mb-1.5 flex items-center gap-2 text-[13px] font-bold text-[#14213D]"
          >
            <Lock className="h-3.5 w-3.5 text-[#14213D]" />
            <span>Password</span>
          </label>
          <div className="flex h-11 items-center gap-2.5 rounded-xl border border-[#DCE4F2] bg-[#F4F7FC] px-3.5 transition-all focus-within:border-[#356DF3] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#356DF3]/10">
            <Lock className="h-4 w-4 shrink-0 text-[#7B8AA8]" />
            <input
              id="admin-login-password"
              type={showPassword ? 'text' : 'password'}
              name="password"
              placeholder="Enter administrator password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              className="w-full bg-transparent text-sm text-[#172033] placeholder-[#7B8AA8] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="text-[#7B8AA8] transition-colors hover:text-[#14213D]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Optional / Required MFA Code */}
        {(mfaPromptVisible || mfaCode.length > 0) && (
          <div>
            <label
              htmlFor="admin-login-mfa"
              className="mb-1.5 flex items-center gap-2 text-[13px] font-bold text-[#14213D]"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#14213D]" />
              <span>6-Digit Authenticator Code (MFA)</span>
            </label>
            <div className="flex h-11 items-center gap-2.5 rounded-xl border border-[#DCE4F2] bg-[#F4F7FC] px-3.5 transition-all focus-within:border-[#356DF3] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#356DF3]/10">
              <KeyRound className="h-4 w-4 shrink-0 text-[#7B8AA8]" />
              <input
                id="admin-login-mfa"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-full bg-transparent text-sm tracking-widest text-[#172033] placeholder-[#7B8AA8] focus:outline-none"
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-xs">
          <label className="flex cursor-pointer items-center gap-2 font-medium text-[#64748B]">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#CBD5E1] text-[#1D3E83] focus:ring-[#356DF3]"
            />
            Remember email
          </label>
          {!mfaPromptVisible && (
            <button
              type="button"
              onClick={() => setMfaPromptVisible(true)}
              className="font-semibold text-[#274685] hover:underline"
            >
              Have MFA code?
            </button>
          )}
        </div>

        {/* Status / Error Feedback Banners */}
        {phase === 'loading' && feedback && (
          <div className="flex items-center gap-2.5 rounded-xl border border-[#C7DAFF] bg-[#EEF4FF] px-3.5 py-2.5 text-xs font-semibold text-[#1D4ED8]">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
            <span>{feedback}</span>
          </div>
        )}

        {phase === 'success' && feedback && (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF3] px-3.5 py-2.5 text-xs font-semibold text-[#15803D]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {phase === 'error' && feedback && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-xl border border-[#F5C2C2] bg-[#FEECEC] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C]"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-[#DC2626]" />
            <span>{feedback}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={phase === 'loading' || phase === 'success'}
          className="flex w-full items-center justify-center gap-2.5 rounded-full bg-[linear-gradient(90deg,#081947_0%,#1E3E82_52%,#DFAA3E_100%)] px-6 py-3 text-sm font-bold text-white shadow-[0_12px_28px_rgba(12,33,90,0.28)] transition-all hover:brightness-105 active:scale-[0.99] disabled:opacity-65 xl:py-3.5"
        >
          {phase === 'loading' ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <LogIn className="h-4 w-4" />
          )}
          <span>
            {phase === 'loading'
              ? 'Verifying Credentials...'
              : phase === 'success'
                ? 'Authenticated! Redirecting...'
                : 'Sign In to Control Centre'}
          </span>
          <ArrowRight className="h-4 w-4" />
        </button>

        <div className="pt-1 text-center text-xs text-[#64748B]">
          Need a Super Admin account?{' '}
          <Link to="/signup" className="font-bold text-[#1D3E82] hover:text-[#356DF3] hover:underline">
            Create Admin Account →
          </Link>
        </div>
      </form>
    </AdminAuthShell>
  );
};
