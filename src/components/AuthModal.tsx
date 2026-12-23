import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Link2, Lock, Mail, ShieldCheck, User, X } from 'lucide-react';
import {
  AnalysisSettings,
  AuthUser,
  CustomSkullAsset,
  SavedClipPreset,
  UserSavedData,
} from '../types';
import { apiFetch, safeParseJson } from '../lib/api';
import {
  GoogleAuthConfigResponse,
  GoogleNeedsLinkingPayload,
  GoogleSignInButton,
} from './GoogleSignInButton';
import { useGoogleOneTap } from '../hooks/useGoogleOneTap';
import {
  isSupabaseClientConfigured,
  sendSupabasePasswordReset,
  signInWithSupabaseEmail,
  signInWithSupabaseGoogle,
  signUpWithSupabaseEmail,
} from '../lib/supabaseClient';

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: 'login' | 'register';
  onClose: () => void;
  initialPresets: SavedClipPreset[];
  initialSettings: AnalysisSettings;
  initialAutoAnalyze: boolean;
  initialSelectedUploadPresetId: string;
  initialCustomSkulls?: CustomSkullAsset[];
  initialActiveCustomSkullId?: string;
  onAuthSuccess: (user: AuthUser, token: string, data: UserSavedData, mediaToken?: string) => void;
  pendingLinkPayload?: GoogleNeedsLinkingPayload | null;
  onClearPendingLink?: () => void;
}

export function AuthModal({
  isOpen,
  initialMode = 'login',
  onClose,
  initialPresets,
  initialSettings,
  initialAutoAnalyze,
  initialSelectedUploadPresetId,
  initialCustomSkulls,
  initialActiveCustomSkullId,
  onAuthSuccess,
  pendingLinkPayload,
  onClearPendingLink,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [resetMode, setResetMode] = useState(false);
  const [googleConfig, setGoogleConfig] = useState<GoogleAuthConfigResponse | null>(null);

  // Explicit account-linking state when Google email matches an existing password account
  const [linkingState, setLinkingState] = useState<GoogleNeedsLinkingPayload | null>(null);
  const [linkConsent, setLinkConsent] = useState(false);
  const [linkPassword, setLinkPassword] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setError(null);
    setInfoMessage(null);
    setResetMode(false);
    if (pendingLinkPayload) {
      setLinkingState(pendingLinkPayload);
      setLinkConsent(false);
      setLinkPassword('');
    } else {
      setLinkingState(null);
    }

    apiFetch('/api/auth/google/config')
      .then((r) => safeParseJson<GoogleAuthConfigResponse>(r))
      .then((cfg) => setGoogleConfig(cfg))
      .catch(() => setGoogleConfig(null));
  }, [isOpen, initialMode, pendingLinkPayload]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, submitting, onClose]);

  const completeFromSession = useCallback(async () => {
    setSubmitting(true);
    setError(null);
    try {
      const meRes = await apiFetch('/api/auth/me');
      const meJson = await safeParseJson<{ user?: AuthUser | null; mediaToken?: string | null }>(meRes);
      if (!meRes.ok || !meJson.user) {
        throw new Error('Could not complete sign-in session. Please try again.');
      }
      const dataRes = await apiFetch('/api/user/data');
      const dataJson = dataRes.ok
        ? await safeParseJson<{ data?: UserSavedData }>(dataRes)
        : { data: { presets: [] } };
      onAuthSuccess(meJson.user, '', dataJson.data || { presets: [] }, meJson.mediaToken || undefined);
      onClearPendingLink?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSubmitting(false);
    }
  }, [onAuthSuccess, onClearPendingLink, onClose]);

  const handleGoogleIdToken = useCallback(
    async (credential: string, nonce: string) => {
      setSubmitting(true);
      setError(null);
      try {
        const res = await apiFetch('/api/auth/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            credential,
            nonce,
            initialPresets,
            initialSettings,
            initialAutoAnalyze,
            initialSelectedUploadPresetId,
            initialCustomSkulls,
            initialActiveCustomSkullId,
          }),
        });
        const json = await safeParseJson<
          {
            error?: string;
            user?: AuthUser;
            token?: string;
            mediaToken?: string;
            data?: UserSavedData;
            needsLinking?: boolean;
          } & Partial<GoogleNeedsLinkingPayload>
        >(res);

        if (res.status === 409 && json.needsLinking && json.linkToken && json.email) {
          setLinkingState({
            email: json.email,
            existingName: json.existingName || json.email,
            googleName: json.googleName || json.email,
            googlePicture: json.googlePicture,
            linkToken: json.linkToken,
            hasPassword: Boolean(json.hasPassword),
          });
          setLinkConsent(false);
          setLinkPassword('');
          return;
        }
        if (!res.ok || !json.user || !json.token) {
          throw new Error(json.error || 'Google Sign-In verification failed.');
        }
        onAuthSuccess(json.user, json.token, json.data || { presets: [] }, json.mediaToken);
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
      } finally {
        setSubmitting(false);
      }
    },
    [
      initialPresets,
      initialSettings,
      initialAutoAnalyze,
      initialSelectedUploadPresetId,
      initialCustomSkulls,
      initialActiveCustomSkullId,
      onAuthSuccess,
      onClose,
    ]
  );

  useGoogleOneTap({
    enabled: Boolean(isOpen && !linkingState && googleConfig?.oneTapEnabled),
    clientId: googleConfig?.clientId ?? null,
    onCredential: (credential, nonce) => {
      void handleGoogleIdToken(credential, nonce);
    },
  });

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    if (resetMode) {
      setSubmitting(true);
      try {
        const res = await sendSupabasePasswordReset(trimmedEmail);
        if (res.error) throw new Error(res.error);
        setInfoMessage('Password reset email sent. Check your inbox for the reset link.');
        setResetMode(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not send reset email.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'register' && name.trim().length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (isSupabaseClientConfigured) {
        const sbRes =
          mode === 'register'
            ? await signUpWithSupabaseEmail({ email: trimmedEmail, password, name: name.trim() })
            : await signInWithSupabaseEmail({ email: trimmedEmail, password });
        if (sbRes.error) {
          throw new Error(sbRes.error);
        }
        if ('needsVerification' in sbRes && sbRes.needsVerification) {
          setInfoMessage('Account created! Please check your email inbox to verify your address before signing in.');
          setPassword('');
          return;
        }
        if (sbRes.accessToken) {
          const bridgeRes = await apiFetch('/api/auth/supabase/session', {
            method: 'POST',
            headers: { Authorization: `Bearer ${sbRes.accessToken}` },
          });
          const bridgeJson = await safeParseJson<{
            error?: string;
            user?: AuthUser;
            token?: string;
            mediaToken?: string;
            data?: UserSavedData;
          }>(bridgeRes);
          if (!bridgeRes.ok || !bridgeJson.user || !bridgeJson.token) {
            throw new Error(bridgeJson.error || 'Could not establish server session.');
          }
          setPassword('');
          onAuthSuccess(bridgeJson.user, bridgeJson.token, bridgeJson.data || { presets: [] }, bridgeJson.mediaToken);
          onClose();
          return;
        }
      }

      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        mode === 'register'
          ? {
              name: name.trim(),
              email: trimmedEmail,
              password,
              initialPresets,
              initialSettings,
              initialAutoAnalyze,
              initialSelectedUploadPresetId,
              initialCustomSkulls,
              initialActiveCustomSkullId,
            }
          : {
              email: trimmedEmail,
              password,
            };

      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await safeParseJson<{
        error?: string;
        user?: AuthUser;
        token?: string;
        mediaToken?: string;
        data?: UserSavedData;
      }>(res);
      if (!res.ok || !json.user || !json.token) {
        throw new Error(json.error || 'Authentication failed. Please try again.');
      }
      setPassword('');
      onAuthSuccess(json.user, json.token, json.data || { presets: [] }, json.mediaToken);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmLinking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkingState || submitting) return;
    setError(null);

    if (!linkConsent) {
      setError('Please check the confirmation box to link your Google account.');
      return;
    }
    if (linkingState.hasPassword && !linkPassword) {
      setError('Please enter your existing Hope Clips password to confirm.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/google/link-confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          linkToken: linkingState.linkToken,
          consent: linkConsent,
          password: linkPassword,
        }),
      });
      const json = await safeParseJson<{
        error?: string;
        user?: AuthUser;
        token?: string;
        mediaToken?: string;
        data?: UserSavedData;
      }>(res);
      if (!res.ok || !json.user || !json.token) {
        throw new Error(json.error || 'Could not link accounts. Please try again.');
      }
      setLinkPassword('');
      setLinkingState(null);
      onClearPendingLink?.();
      onAuthSuccess(json.user, json.token, json.data || { presets: [] }, json.mediaToken);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account linking failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-[2px] p-4 animate-ui-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E3EAF1] bg-white shadow-2xl overflow-hidden animate-ui-modal">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E3EAF1] bg-[#F5F8FC]">
          <div>
            <h2 id="auth-modal-title" className="text-base font-bold text-[#172033]">
              {linkingState
                ? 'Link your Google account'
                : mode === 'login'
                ? 'Sign in to Hope Clips'
                : 'Create your Hope Clips account'}
            </h2>
            <p className="text-xs text-[#718096] mt-0.5">
              {linkingState
                ? 'Keep all your existing projects, presets, and settings safe.'
                : 'Sync your saved templates, editing preferences, and projects.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onClearPendingLink?.();
              onClose();
            }}
            disabled={submitting}
            title="Close sign in dialog"
            aria-label="Close sign in dialog"
            className="p-1.5 rounded-lg text-[#718096] hover:text-[#172033] hover:bg-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {linkingState ? (
            <form onSubmit={handleConfirmLinking} className="space-y-4">
              <div className="rounded-xl border border-[#B9E0F4] bg-[#E5F4FC]/60 p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#172033]">
                  <Link2 className="w-4 h-4 text-[#1599D6] shrink-0" aria-hidden="true" />
                  <span>Existing account found</span>
                </div>
                <p className="text-xs text-[#718096] leading-relaxed">
                  A Hope Clips account for <strong className="text-[#172033]">{linkingState.email}</strong>{' '}
                  already exists ({linkingState.existingName}). Confirm your password below to link{' '}
                  <strong className="text-[#172033]">{linkingState.googleName}</strong> so both sign-in methods
                  open the same account.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
                >
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="link-password" className="block text-xs font-semibold text-[#172033] mb-1">
                  Existing Hope Clips Password
                </label>
                <div className="relative">
                  <Lock
                    className="w-3.5 h-3.5 text-[#718096] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="link-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={linkPassword}
                    onChange={(e) => setLinkPassword(e.target.value)}
                    placeholder="Enter your account password"
                    className="hc-input w-full rounded-lg pl-9 pr-9 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#718096] hover:text-[#172033] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[#172033] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={linkConsent}
                  onChange={(e) => setLinkConsent(e.target.checked)}
                  className="mt-0.5 rounded border-[#E3EAF1] text-[#1599D6] focus:ring-[#1599D6]"
                />
                <span>
                  I agree to link this Google account to my existing Hope Clips account without losing any saved data.
                </span>
              </label>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setLinkingState(null);
                    setError(null);
                    onClearPendingLink?.();
                  }}
                  className="ui-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2.5 text-xs font-semibold cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Back</span>
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="ui-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{submitting ? 'Linking Account...' : 'Verify & Link Google'}</span>
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F5F8FC] border border-[#E3EAF1]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    mode === 'login'
                      ? 'bg-[#1599D6] text-white shadow-xs'
                      : 'text-[#718096] hover:text-[#172033]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    mode === 'register'
                      ? 'bg-[#1599D6] text-white shadow-xs'
                      : 'text-[#718096] hover:text-[#172033]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <div className="space-y-2">
                <GoogleSignInButton
                  mode={mode}
                  config={googleConfig}
                  disabled={submitting}
                  onSuccess={() => void completeFromSession()}
                  onNeedsLinking={(payload) => {
                    setError(null);
                    setLinkingState(payload);
                    setLinkConsent(false);
                    setLinkPassword('');
                  }}
                  onError={(msg) => setError(msg)}
                />
                {googleConfig && !googleConfig.popupEnabled && (
                  <p className="text-[11px] text-[#718096] text-center leading-relaxed">
                    Google Sign-In requires <code className="text-[#172033]">GOOGLE_CLIENT_ID</code> and{' '}
                    <code className="text-[#172033]">GOOGLE_CLIENT_SECRET</code> in server settings.
                  </p>
                )}
              </div>

              <div className="relative flex items-center gap-3">
                <span className="h-px flex-1 bg-[#E3EAF1]" />
                <span className="text-[11px] font-medium text-[#718096] whitespace-nowrap">
                  or continue with email
                </span>
                <span className="h-px flex-1 bg-[#E3EAF1]" />
              </div>

              {isSupabaseClientConfigured && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    void signInWithSupabaseGoogle().then((r) => {
                      if (r.error) setError(r.error);
                    });
                  }}
                  className="w-full rounded-lg border border-[#E3EAF1] bg-white px-3 py-2 text-xs font-semibold text-[#172033] hover:border-[#1599D6] transition cursor-pointer"
                >
                  Continue with Google (Supabase)
                </button>
              )}

              {infoMessage && (
                <div
                  role="status"
                  className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900"
                >
                  {infoMessage}
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === 'register' && (
                  <div>
                    <label htmlFor="auth-name" className="block text-xs font-semibold text-[#172033] mb-1">
                      Your Name
                    </label>
                    <div className="relative">
                      <User
                        className="w-3.5 h-3.5 text-[#718096] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-name"
                        type="text"
                        autoComplete="name"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Alex Creator"
                        className="hc-input w-full rounded-lg pl-9 pr-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-xs font-semibold text-[#172033] mb-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail
                      className="w-3.5 h-3.5 text-[#718096] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="hc-input w-full rounded-lg pl-9 pr-3 py-2 text-sm"
                    />
                  </div>
                </div>

                {!resetMode && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="auth-password" className="block text-xs font-semibold text-[#172033]">
                        Password
                      </label>
                      {isSupabaseClientConfigured && mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setResetMode(true);
                            setError(null);
                            setInfoMessage(null);
                          }}
                          className="text-[11px] font-medium text-[#1599D6] hover:underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock
                        className="w-3.5 h-3.5 text-[#718096] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="hc-input w-full rounded-lg pl-9 pr-9 py-2 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#718096] hover:text-[#172033] cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {resetMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setResetMode(false);
                      setError(null);
                    }}
                    className="text-[11px] font-medium text-[#718096] hover:text-[#172033] cursor-pointer"
                  >
                    ← Back to Sign In
                  </button>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="ui-btn-primary w-full py-2.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? resetMode
                      ? 'Sending Reset Link...'
                      : mode === 'register'
                      ? 'Creating Account...'
                      : 'Signing In...'
                    : resetMode
                    ? 'Send Password Reset Email'
                    : mode === 'register'
                    ? 'Create Account & Sync Data'
                    : 'Sign In'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
