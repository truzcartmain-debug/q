import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, User, X } from 'lucide-react';
import { AnalysisSettings, AuthUser, CustomSkullAsset, SavedClipPreset, UserSavedData } from '../types';
import { apiFetch } from '../lib/api';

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
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError(null);
    }
  }, [isOpen, initialMode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const trimmedEmail = email.trim();
    if (mode === 'register' && name.trim().length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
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
      const json = (await res.json()) as {
        error?: string;
        user?: AuthUser;
        token?: string;
        mediaToken?: string;
        data?: UserSavedData;
      };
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#04030A]/80 backdrop-blur-xs p-4 animate-ui-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#262344] bg-[#141226] shadow-2xl shadow-black/70 overflow-hidden animate-ui-modal">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#262344] bg-[#0F0E1E]">
          <div>
            <h2 id="auth-modal-title" className="text-base font-bold text-slate-50">
              {mode === 'login' ? 'Sign in to KlipCut' : 'Create your KlipCut account'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Save your facecam setups, text &amp; caption presets, and projects.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            title="Close sign in dialog"
            aria-label="Close sign in dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#1B1833] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Mode Switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#1B1833] border border-[#312C56]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                mode === 'login'
                  ? 'bg-violet-600 text-white shadow-sm shadow-violet-950/60'
                  : 'text-slate-400 hover:text-slate-100'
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
              className={`py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                mode === 'register'
                  ? 'bg-violet-600 text-white shadow-sm shadow-violet-950/60'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/35 bg-red-500/15 px-3 py-2 text-xs text-red-200"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300 mb-1">
                  Your Name
                </label>
                <div className="relative">
                  <User
                    className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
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
                    className="w-full rounded-lg border border-[#312C56] bg-[#1B1833] pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500 focus:bg-[#141226]"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300 mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail
                  className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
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
                  className="w-full rounded-lg border border-[#312C56] bg-[#1B1833] pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500 focus:bg-[#141226]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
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
                  className="w-full rounded-lg border border-[#312C56] bg-[#1B1833] pl-9 pr-9 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500 focus:bg-[#141226]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="ui-btn-primary w-full py-2.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? mode === 'register'
                  ? 'Creating Account...'
                  : 'Signing In...'
                : mode === 'register'
                ? 'Create Account & Save Data'
                : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
