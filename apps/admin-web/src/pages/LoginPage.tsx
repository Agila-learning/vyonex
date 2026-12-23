import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, Lock, ShieldCheck } from 'lucide-react';
import { VyonexApiError } from '@vyonex/api-client';
import { VYONEX_BRAND } from '@vyonex/design-tokens';
import { loginSchema } from '@vyonex/validation';
import { Button, Card, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setPhase('error');
      setFeedback(parsed.error.issues[0]?.message ?? 'Enter a valid email and password');
      return;
    }

    setPhase('loading');
    setFeedback('Verifying administrator credentials & RBAC scope...');
    try {
      await login(parsed.data.email, parsed.data.password);
      setPhase('success');
      setFeedback('Super Admin verified! Opening Control Centre...');
      setTimeout(() => navigate('/', { replace: true }), 650);
    } catch (err) {
      setPhase('error');
      if (err instanceof VyonexApiError) {
        setFeedback(err.message);
      } else {
        setFeedback('Unable to sign in. Verify the backend server is running.');
      }
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-[#0B1220] via-[#14213D] to-[#1D244D] px-4 py-10">
      <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#356DF3]/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-[#8055E8]/20 blur-3xl" />

      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="text-center text-white">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#356DF3] to-[#8055E8] text-2xl font-black shadow-xl ring-2 ring-[#35C9D0]/40">
            V
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">{VYONEX_BRAND.name} Super Admin</h1>
          <p className="mt-1 text-xs font-medium tracking-wide text-[#35C9D0]">
            {VYONEX_BRAND.tagline}
          </p>
        </div>

        <Card className="p-6 shadow-2xl">
          <div className="mb-5 flex items-center gap-2 rounded-xl bg-[#356DF3]/10 px-3.5 py-2.5 text-xs font-medium text-[#356DF3] dark:text-blue-300">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>Restricted to verified SUPER_ADMIN accounts with admin session scope.</span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Administrator Email"
              type="email"
              name="email"
              placeholder="superadmin@vyonex.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />

            <div className="space-y-1.5">
              <Input
                label="Password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                placeholder="Enter administrator password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-[#356DF3] hover:underline"
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showPassword ? 'Hide password' : 'Show password'}
              </button>
            </div>

            {phase === 'loading' && (
              <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-[#356DF3] dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-300">
                <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                <span>{feedback}</span>
              </div>
            )}

            {phase === 'success' && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{feedback}</span>
              </div>
            )}

            {phase === 'error' && feedback && (
              <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{feedback}</span>
              </div>
            )}

            <Button
              type="submit"
              className="w-full"
              size="lg"
              isLoading={phase === 'loading'}
              disabled={phase === 'loading' || phase === 'success'}
              leftIcon={<Lock className="h-4 w-4" />}
            >
              {phase === 'loading'
                ? 'Authenticating...'
                : phase === 'success'
                  ? 'Entering Control Centre...'
                  : 'Sign In to Control Centre'}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
};
