import React, {useEffect, useRef, useState} from 'react';
import {
  ArrowLeft,
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {CloudSyncStatus, CloudUser} from '../lib/cloudflareDb';
import {resetViewportView} from '../utils/viewport';
import {ViewportModalOverlay} from './ViewportModal';

interface AccountModalProps {
  user: CloudUser | null;
  cloudConnected: boolean;
  cloudStatus: CloudSyncStatus;
  lastSyncedAt: string | null;
  registrationOpen?: boolean;
  maxAccounts?: number;
  onLogin: (email: string, password: string) => Promise<{ok: true} | {ok: false; error: string}>;
  onRegister: (
    email: string,
    password: string
  ) => Promise<{ok: true; recoveryCode?: string} | {ok: false; error: string}>;
  onResetPassword: (
    email: string,
    recoveryCode: string,
    newPassword: string
  ) => Promise<{ok: true; recoveryCode?: string} | {ok: false; error: string}>;
  onRegenerateRecovery: () => Promise<
    {ok: true; recoveryCode: string} | {ok: false; error: string}
  >;
  onLogout: () => Promise<void>;
  onPushCloud: () => Promise<void>;
  onPullCloud: () => Promise<boolean>;
  onClose: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  user,
  cloudConnected,
  cloudStatus,
  lastSyncedAt,
  registrationOpen = true,
  maxAccounts = 3,
  onLogin,
  onRegister,
  onResetPassword,
  onRegenerateRecovery,
  onLogout,
  onPushCloud,
  onPullCloud,
  onClose,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [shownRecoveryCode, setShownRecoveryCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    resetViewportView({force: true});
    if (!user) {
      const timer = window.setTimeout(() => emailRef.current?.focus(), 60);
      return () => {
        window.clearTimeout(timer);
        resetViewportView({force: true});
      };
    }
    return () => resetViewportView({force: true});
  }, [user, mode]);

  const handleCopyRecovery = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setNotice(null);

    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'reset') {
      const normalized = recoveryInput.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (normalized.length !== 12) {
        setError('Enter your 12-character recovery code (XXXX-XXXX-XXXX).');
        return;
      }
      if (password.length < 8) {
        setError('New password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setBusy(true);
      try {
        const res = await onResetPassword(cleanedEmail, recoveryInput.trim(), password);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setPassword('');
        setConfirmPassword('');
        setRecoveryInput('');
        if (res.recoveryCode) setShownRecoveryCode(res.recoveryCode);
        setNotice('Password updated! Save your new one-time recovery code below.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (mode === 'register' && !registrationOpen) {
      setError(`Account limit reached (maximum ${maxAccounts} accounts allowed). Please sign in.`);
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'register') {
        const res = await onRegister(cleanedEmail, password);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setPassword('');
        setConfirmPassword('');
        if (res.recoveryCode) setShownRecoveryCode(res.recoveryCode);
        setNotice('Account created and data synced. Save your recovery code below!');
      } else {
        const res = await onLogin(cleanedEmail, password);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setPassword('');
        setConfirmPassword('');
        setNotice('Signed in and synced automatically.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateCode = async () => {
    if (busy || !cloudConnected) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await onRegenerateRecovery();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setShownRecoveryCode(res.recoveryCode);
      setNotice('New recovery code generated. Any previous code is now invalid.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    setShownRecoveryCode(null);
    try {
      await onLogout();
      setNotice('Signed out. App is now in local Demo mode.');
    } finally {
      setBusy(false);
    }
  };

  const handleManualPush = async () => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await onPushCloud();
      setNotice('Saved to your cloud account.');
    } finally {
      setBusy(false);
    }
  };

  const handleManualPull = async () => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const found = await onPullCloud();
      setNotice(
        found ? 'Loaded latest weeks from your cloud account.' : 'No cloud backup saved yet.'
      );
    } finally {
      setBusy(false);
    }
  };

  const formattedLastSync = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleString(undefined, {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <ViewportModalOverlay
      onClose={onClose}
      ariaLabelledBy="account-modal-title"
      className="bg-black/60 backdrop-blur-[2px] p-2.5 sm:p-5"
    >
      <div
        className="w-full max-w-md max-h-full flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2">
            {user ? (
              <UserCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            ) : mode === 'reset' ? (
              <KeyRound className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            ) : (
              <Cloud className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            )}
            <h2
              id="account-modal-title"
              className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate"
            >
              {!user && mode === 'reset' ? 'Reset Password' : 'Driver Account & Cloud Sync'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto sheet-scroll p-4 sm:p-5 space-y-4">
          {!cloudConnected && (
            <div className="rounded-xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900 dark:text-amber-200">
              Cloudflare D1 is not reachable in this preview or while offline. Open your deployed
              Cloudflare Pages link with internet access to sign in or register.
            </div>
          )}

          {user ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{user.email}</span>
                </div>
                <p className="text-[11px] text-emerald-800/90 dark:text-emerald-300/90 leading-snug">
                  Your timesheets, driver profile, signature, and templates sync automatically on
                  any device signed in with this account.
                </p>
                <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 pt-0.5">
                  Status:{' '}
                  {cloudStatus === 'syncing'
                    ? 'Syncing…'
                    : cloudStatus === 'synced'
                      ? 'Synced'
                      : cloudStatus === 'error'
                        ? 'Sync error'
                        : 'Connected'}
                  {formattedLastSync ? ` · Last: ${formattedLastSync}` : ''}
                </div>
              </div>

              {/* One-time Recovery Code display */}
              {shownRecoveryCode ? (
                <div className="rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-950 dark:text-amber-100">
                    <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Save your Recovery Code (shown once)</span>
                  </div>
                  <p className="text-[11px] text-amber-900/90 dark:text-amber-200/90 leading-snug">
                    Keep this code somewhere safe (e.g. phone Notes). You will need it if you ever
                    forget your password.
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 text-center font-mono text-sm font-bold tracking-wider px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-slate-900 dark:text-white select-all">
                      {shownRecoveryCode}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyRecovery(shownRecoveryCode)}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-500 text-white cursor-pointer shrink-0"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>Password Recovery Code</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                      Generate a fresh backup code to reset a forgotten password.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !cloudConnected}
                    onClick={() => void handleRegenerateCode()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>New Code</span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy || !cloudConnected}
                  onClick={() => void handleManualPush()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  <span>Save Now</span>
                </button>
                <button
                  type="button"
                  disabled={busy || !cloudConnected}
                  onClick={() => void handleManualPull()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  <CloudDownload className="w-3.5 h-3.5" />
                  <span>Load Latest</span>
                </button>
              </div>

              {error && (
                <p className="text-[11px] font-medium text-red-600 dark:text-red-400">{error}</p>
              )}
              {notice && (
                <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  {notice}
                </p>
              )}

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-emerald-700 text-white hover:opacity-90 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              {mode === 'reset' ? (
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                      setNotice(null);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Sign In</span>
                  </button>
                </div>
              ) : (
                <>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Currently in <strong>Demo mode</strong> (local only). Sign in or create an
                    account to sync your weeks, profile, and signature to Cloudflare D1.
                  </p>

                  {/* Segmented mode switch */}
                  <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setError(null);
                        setNotice(null);
                      }}
                      className={`py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        mode === 'login'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setError(null);
                        setNotice(null);
                      }}
                      className={`py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        mode === 'register'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Create Account
                    </button>
                  </div>

                  {mode === 'register' && !registrationOpen && (
                    <div className="rounded-xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-[11px] leading-snug text-amber-900 dark:text-amber-200">
                      Account limit reached (maximum {maxAccounts} accounts). Please sign in with an
                      existing account.
                    </div>
                  )}
                  {mode === 'register' && registrationOpen && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Maximum {maxAccounts} different accounts can be created.
                    </p>
                  )}
                </>
              )}

              <div className="space-y-1">
                <label
                  htmlFor="account-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Email
                </label>
                <input
                  ref={emailRef}
                  id="account-email"
                  type="email"
                  autoComplete="email"
                  maxLength={120}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="driver@example.com"
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                />
              </div>

              {mode === 'reset' && (
                <div className="space-y-1">
                  <label
                    htmlFor="account-recovery-code"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Recovery Code
                  </label>
                  <input
                    id="account-recovery-code"
                    type="text"
                    autoComplete="off"
                    maxLength={20}
                    value={recoveryInput}
                    onChange={(e) => {
                      setRecoveryInput(e.target.value.toUpperCase());
                      if (error) setError(null);
                    }}
                    placeholder="XXXX-XXXX-XXXX"
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-mono uppercase tracking-wider text-slate-900 dark:text-slate-100 placeholder:normal-case placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  />
                </div>
              )}

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="account-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {mode === 'reset' ? 'New Password' : 'Password'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setPassword('');
                        setConfirmPassword('');
                        setError(null);
                        setNotice(null);
                      }}
                      className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="account-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    maxLength={128}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="At least 8 characters"
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg pl-3 pr-9 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {(mode === 'register' || mode === 'reset') && (
                <div className="space-y-1">
                  <label
                    htmlFor="account-password-confirm"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {mode === 'reset' ? 'Confirm New Password' : 'Confirm Password'}
                  </label>
                  <input
                    id="account-password-confirm"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Repeat password"
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  />
                </div>
              )}

              {error && (
                <p className="text-[11px] font-medium text-red-600 dark:text-red-400">{error}</p>
              )}
              {notice && (
                <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  {notice}
                </p>
              )}

              <div className="pt-1 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !cloudConnected || (mode === 'register' && !registrationOpen)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white disabled:opacity-50 cursor-pointer"
                >
                  {mode === 'register' ? (
                    <UserPlus className="w-3.5 h-3.5" />
                  ) : mode === 'reset' ? (
                    <KeyRound className="w-3.5 h-3.5" />
                  ) : (
                    <LogIn className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {busy
                      ? mode === 'register'
                        ? 'Creating…'
                        : mode === 'reset'
                          ? 'Updating…'
                          : 'Signing in…'
                      : mode === 'register'
                        ? 'Create Account'
                        : mode === 'reset'
                          ? 'Reset Password'
                          : 'Sign In'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </ViewportModalOverlay>
  );
};
