import React, { useEffect, useState } from 'react';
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
  Mail,
  Shield,
  User,
  UserPlus,
} from 'lucide-react';
import { AdminBootstrapStatusResponse, VyonexApiError } from '@vyonex/api-client';
import { adminRegisterSchema } from '@vyonex/validation';
import { AdminAuthShell } from '../components/auth/AdminAuthShell';
import { useAuth } from '../context/AuthContext';
import { adminApi } from '../lib/api';

function computePasswordStrength(pw: string): { score: number; label: string; color: string } {
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) score += 1;

  if (score <= 1) return { score: 1, label: 'Weak', color: '#DC2626' };
  if (score === 2) return { score: 2, label: 'Fair', color: '#F59E0B' };
  if (score === 3) return { score: 3, label: 'Good', color: '#356DF3' };
  return { score: 4, label: 'Strong', color: '#16A34A' };
}

export const SignupPage: React.FC = () => {
  const { registerAdmin } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [bootstrapStatus, setBootstrapStatus] = useState<AdminBootstrapStatusResponse | null>(null);
  const [phase, setPhase] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    adminApi.admin
      .getBootstrapStatus()
      .then((res) => {
        if (active) setBootstrapStatus(res.data);
      })
      .catch(() => {
        // Offline check handled gracefully during submission
      });
    return () => {
      active = false;
    };
  }, []);

  const strength = computePasswordStrength(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (password !== confirmPassword) {
      setPhase('error');
      setFeedback('Password and confirmation password do not match.');
      return;
    }

    const parsed = adminRegisterSchema.safeParse({
      fullName,
      email,
      password,
      inviteCode,
    });
    if (!parsed.success) {
      setPhase('error');
      setFeedback(parsed.error.issues[0]?.message ?? 'Please review the highlighted admin details.');
      return;
    }

    if (bootstrapStatus?.inviteRequired && !parsed.data.inviteCode) {
      setPhase('error');
      setFeedback('An administrator invite code is required to provision a new Super Admin.');
      return;
    }

    setPhase('loading');
    setFeedback('Provisioning Super Admin Control Centre credentials...');
    try {
      await registerAdmin(parsed.data);
      setPhase('success');
      setFeedback('Super Admin account created! Entering Control Centre...');
      setTimeout(() => navigate('/', { replace: true }), 600);
    } catch (err) {
      setPhase('error');
      if (err instanceof VyonexApiError) {
        setFeedback(err.message);
      } else {
        setFeedback('Failed to fetch — verify backend API server is running on port 5000.');
      }
    }
  };

  return (
    <AdminAuthShell>
      <div className="text-center">
        <h2 className="font-heading text-[24px] font-extrabold tracking-tight text-[#111E3C]">
          Create Super Admin
        </h2>
        <p className="mt-1 text-sm font-medium text-[#64748B]">
          Register a Control Centre administrator
        </p>
      </div>

      {/* Warm Amber Provisioning Policy Banner */}
      <div className="mt-4 flex items-center gap-3 rounded-xl border border-[#F3D17A] bg-[#FEF6E2] px-3.5 py-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F5BA3D] text-[#081A4B]">
          <Shield className="h-3.5 w-3.5 fill-current" />
        </span>
        <p className="text-xs font-medium leading-snug text-[#47330A]">
          {bootstrapStatus?.inviteRequired
            ? 'Invite-protected SUPER_ADMIN provisioning. Valid administrator invite code required.'
            : bootstrapStatus && !bootstrapStatus.hasSuperAdmin
              ? 'First-time Control Centre setup: creating the initial SUPER_ADMIN account.'
              : 'Provisioning verified SUPER_ADMIN accounts with full administrative scope.'}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
        {/* Full Name */}
        <div>
          <label
            htmlFor="admin-signup-name"
            className="mb-1 flex items-center gap-2 text-[13px] font-bold text-[#14213D]"
          >
            <User className="h-3.5 w-3.5 text-[#14213D]" />
            <span>Full Name</span>
          </label>
          <div className="flex h-11 items-center gap-2.5 rounded-xl border border-[#DCE4F2] bg-[#F4F7FC] px-3.5 transition-all focus-within:border-[#356DF3] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#356DF3]/10">
            <User className="h-4 w-4 shrink-0 text-[#7B8AA8]" />
            <input
              id="admin-signup-name"
              type="text"
              placeholder="FIC VYONEX Super Admin"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              autoComplete="name"
              required
              className="w-full bg-transparent text-sm text-[#172033] placeholder-[#7B8AA8] focus:outline-none"
            />
          </div>
        </div>

        {/* Administrator Email */}
        <div>
          <label
            htmlFor="admin-signup-email"
            className="mb-1 flex items-center gap-2 text-[13px] font-bold text-[#14213D]"
          >
            <Mail className="h-3.5 w-3.5 text-[#14213D]" />
            <span>Administrator Email</span>
          </label>
          <div className="flex h-11 items-center gap-2.5 rounded-xl border border-[#DCE4F2] bg-[#F4F7FC] px-3.5 transition-all focus-within:border-[#356DF3] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#356DF3]/10">
            <Mail className="h-4 w-4 shrink-0 text-[#7B8AA8]" />
            <input
              id="admin-signup-email"
              type="email"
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
            htmlFor="admin-signup-password"
            className="mb-1 flex items-center gap-2 text-[13px] font-bold text-[#14213D]"
          >
            <Lock className="h-3.5 w-3.5 text-[#14213D]" />
            <span>Password</span>
          </label>
          <div className="flex h-11 items-center gap-2.5 rounded-xl border border-[#DCE4F2] bg-[#F4F7FC] px-3.5 transition-all focus-within:border-[#356DF3] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#356DF3]/10">
            <Lock className="h-4 w-4 shrink-0 text-[#7B8AA8]" />
            <input
              id="admin-signup-password"
              type={showPassword ? 'text' : 'password'}
              placeholder="8+ chars, upper, lower & number"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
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
          {password.length > 0 && (
            <div className="mt-1.5 flex items-center gap-2">
              <div className="flex flex-1 gap-1">
                {[1, 2, 3, 4].map((step) => (
                  <div
                    key={step}
                    className="h-1 flex-1 rounded-full transition-colors"
                    style={{
                      backgroundColor: step <= strength.score ? strength.color : '#E2E8F0',
                    }}
                  />
                ))}
              </div>
              <span className="text-[11px] font-bold" style={{ color: strength.color }}>
                {strength.label}
              </span>
            </div>
          )}
        </div>

        {/* Confirm Password */}
        <div>
          <label
            htmlFor="admin-signup-confirm"
            className="mb-1 flex items-center gap-2 text-[13px] font-bold text-[#14213D]"
          >
            <Lock className="h-3.5 w-3.5 text-[#14213D]" />
            <span>Confirm Password</span>
          </label>
          <div className="flex h-11 items-center gap-2.5 rounded-xl border border-[#DCE4F2] bg-[#F4F7FC] px-3.5 transition-all focus-within:border-[#356DF3] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#356DF3]/10">
            <Lock className="h-4 w-4 shrink-0 text-[#7B8AA8]" />
            <input
              id="admin-signup-confirm"
              type={showConfirm ? 'text' : 'password'}
              placeholder="Re-enter administrator password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              required
              className="w-full bg-transparent text-sm text-[#172033] placeholder-[#7B8AA8] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowConfirm((prev) => !prev)}
              aria-label={showConfirm ? 'Hide confirmation password' : 'Show confirmation password'}
              className="text-[#7B8AA8] transition-colors hover:text-[#14213D]"
            >
              {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Optional / Required Invite Key */}
        <div>
          <label
            htmlFor="admin-signup-invite"
            className="mb-1 flex items-center justify-between text-[13px] font-bold text-[#14213D]"
          >
            <span className="flex items-center gap-2">
              <KeyRound className="h-3.5 w-3.5 text-[#14213D]" />
              <span>Admin Invite Key</span>
            </span>
            <span className="text-[11px] font-semibold text-[#64748B]">
              {bootstrapStatus?.inviteRequired ? 'Required' : 'Optional in local dev'}
            </span>
          </label>
          <div className="flex h-11 items-center gap-2.5 rounded-xl border border-[#DCE4F2] bg-[#F4F7FC] px-3.5 transition-all focus-within:border-[#356DF3] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#356DF3]/10">
            <KeyRound className="h-4 w-4 shrink-0 text-[#7B8AA8]" />
            <input
              id="admin-signup-invite"
              type="password"
              placeholder={
                bootstrapStatus?.inviteRequired
                  ? 'Enter configured ADMIN_INVITE_CODE'
                  : 'Enter invite key if configured'
              }
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              required={Boolean(bootstrapStatus?.inviteRequired)}
              className="w-full bg-transparent text-sm text-[#172033] placeholder-[#7B8AA8] focus:outline-none"
            />
          </div>
        </div>

        {/* Status / Error Feedback */}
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
          className="flex w-full items-center justify-center gap-2.5 rounded-full bg-[linear-gradient(90deg,#081947_0%,#1E3E82_52%,#DFAA3E_100%)] px-6 py-3.5 text-sm font-bold text-white shadow-[0_12px_28px_rgba(12,33,90,0.28)] transition-all hover:brightness-105 active:scale-[0.99] disabled:opacity-65"
        >
          {phase === 'loading' ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <UserPlus className="h-4 w-4" />
          )}
          <span>
            {phase === 'loading'
              ? 'Creating Admin Account...'
              : phase === 'success'
                ? 'Account Created! Redirecting...'
                : 'Create Super Admin Account'}
          </span>
          <ArrowRight className="h-4 w-4" />
        </button>

        <div className="pt-1 text-center text-xs text-[#64748B]">
          Already have an admin account?{' '}
          <Link to="/login" className="font-bold text-[#1D3E82] hover:text-[#356DF3] hover:underline">
            Sign In to Control Centre →
          </Link>
        </div>
      </form>
    </AdminAuthShell>
  );
};
