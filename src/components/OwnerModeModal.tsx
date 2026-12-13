import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  PowerOff,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { OwnerActivityReport, OwnerModeStatusResponse } from '../types';
import { apiFetch, safeParseJson, setOwnerToken } from '../lib/api';

interface OwnerModeModalProps {
  isOpen: boolean;
  onClose: () => void;
  status: OwnerModeStatusResponse | null;
  authUserEmail?: string | null;
  onStatusChange: (nextStatus: OwnerModeStatusResponse, nextOwnerToken?: string | null) => void;
  onRefreshStatus: () => Promise<OwnerModeStatusResponse | null>;
}

const EVENT_LABELS: Record<string, string> = {
  owner_claimed: 'Owner Claimed',
  owner_activated: 'Owner Mode ON',
  owner_deactivated: 'Owner Mode OFF',
  credit_bypass: 'Credit Bypass',
  spend_cap_blocked: 'Spend Cap Guard',
};

export function OwnerModeModal({
  isOpen,
  onClose,
  status,
  authUserEmail,
  onStatusChange,
  onRefreshStatus,
}: OwnerModeModalProps) {
  const [email, setEmail] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activity, setActivity] = useState<OwnerActivityReport | null>(null);
  const [loadingActivity, setLoadingActivity] = useState(false);

  const loadOwnerActivity = useCallback(async () => {
    setLoadingActivity(true);
    try {
      const res = await apiFetch('/api/owner/activity');
      const data = await safeParseJson<OwnerActivityReport & { error?: string }>(res);
      if (res.ok) {
        setActivity(data);
      } else {
        setActivity(null);
      }
    } catch {
      setActivity(null);
    } finally {
      setLoadingActivity(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setPasscode('');
    setConfirmPasscode('');
    if (authUserEmail && !email) {
      setEmail(authUserEmail);
    }
    void onRefreshStatus().then((fresh) => {
      if (fresh?.active) {
        void loadOwnerActivity();
      } else {
        setActivity(null);
      }
    });
  }, [isOpen, authUserEmail, onRefreshStatus, loadOwnerActivity]);

  useEffect(() => {
    if (isOpen && status?.active) {
      void loadOwnerActivity();
    }
  }, [isOpen, status?.active, loadOwnerActivity]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting && !deactivating) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, submitting, deactivating, onClose]);

  if (!isOpen) return null;

  const featureEnabled = status?.featureEnabled !== false;
  const ownerConfigured = Boolean(status?.ownerConfigured);
  const isActive = Boolean(status?.active);

  const handleClaimOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid owner email address.');
      return;
    }
    if (passcode.length < 8) {
      setError('Owner passcode must be at least 8 characters.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setError('Owner passcodes do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/owner/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail, passcode }),
      });
      const data = await safeParseJson<{
        ok?: boolean;
        ownerToken?: string;
        status?: OwnerModeStatusResponse;
        error?: string;
      }>(res);
      if (!res.ok || !data.status || !data.ownerToken) {
        throw new Error(data.error || 'Could not complete Owner Setup.');
      }
      setPasscode('');
      setConfirmPasscode('');
      setOwnerToken(data.ownerToken);
      onStatusChange(data.status, data.ownerToken);
      await loadOwnerActivity();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Owner setup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivateOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !passcode) {
      setError('Enter both owner email and owner passcode.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/owner/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail, passcode }),
      });
      const data = await safeParseJson<{
        ok?: boolean;
        ownerToken?: string;
        status?: OwnerModeStatusResponse;
        error?: string;
      }>(res);
      if (!res.ok || !data.status || !data.ownerToken) {
        throw new Error(data.error || 'Owner authentication failed.');
      }
      setPasscode('');
      setOwnerToken(data.ownerToken);
      onStatusChange(data.status, data.ownerToken);
      await loadOwnerActivity();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Owner authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeactivate = async () => {
    if (deactivating) return;
    setDeactivating(true);
    setError(null);
    try {
      const res = await apiFetch('/api/owner/deactivate', {
        method: 'POST',
      });
      const data = await safeParseJson<{
        ok?: boolean;
        status?: OwnerModeStatusResponse;
        error?: string;
      }>(res);
      setOwnerToken(null);
      setActivity(null);
      if (data.status) {
        onStatusChange(data.status, null);
      } else {
        await onRefreshStatus();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to turn Owner Mode OFF.');
    } finally {
      setDeactivating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 backdrop-blur-[2px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="owner-mode-modal-title"
    >
      <div className="w-full max-w-xl max-h-[92vh] rounded-xl border border-zinc-200 bg-white shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 bg-zinc-50/70 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                isActive ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-950 text-white'
              }`}
            >
              {isActive ? (
                <ShieldCheck className="w-4 h-4 stroke-[2.3]" aria-hidden="true" />
              ) : (
                <KeyRound className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="owner-mode-modal-title"
                  className="text-sm sm:text-base font-bold text-zinc-950 truncate"
                >
                  Owner Mode
                </h2>
                {featureEnabled && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${
                      isActive
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : 'bg-zinc-200 text-zinc-700'
                    }`}
                  >
                    {isActive ? 'ON' : 'OFF'}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-500 truncate">
                {isActive
                  ? 'Verified owner session — app credit restrictions bypassed cleanly'
                  : 'Server-verified owner authentication for testing access'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting || deactivating}
            aria-label="Close Owner Mode dialog"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-950 hover:bg-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2"
            >
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {!featureEnabled ? (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-600 space-y-1">
              <p className="font-semibold text-zinc-900">Owner Mode is disabled</p>
              <p>
                This environment has Owner Mode disabled in server configuration. All accounts use
                standard daily and monthly credit limits.
              </p>
            </div>
          ) : isActive ? (
            <>
              {/* Active Owner Status */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>Verified Owner Mode Active</span>
                  </div>
                  <p className="text-xs text-emerald-800 truncate">
                    Authenticated owner:{' '}
                    <span className="font-mono font-semibold">{status?.ownerEmail}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDeactivate}
                  disabled={deactivating}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <PowerOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{deactivating ? 'Turning Off...' : 'Turn Owner Mode OFF'}</span>
                </button>
              </div>

              {/* Policy Guarantees */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 space-y-1">
                  <div className="text-[11px] font-semibold text-zinc-500">App Daily/Monthly Credits</div>
                  <div className="text-xs font-bold text-emerald-700">Bypassed for Owner</div>
                  <div className="text-[11px] text-zinc-500">
                    Customer caps remain active for regular users
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 space-y-1">
                  <div className="text-[11px] font-semibold text-zinc-500">Provider Rate Limits</div>
                  <div className="text-xs font-bold text-zinc-950">Enforced</div>
                  <div className="text-[11px] text-zinc-500">
                    Gemini, OpenAI &amp; Groq RPM/RPD guards active
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 space-y-1">
                  <div className="text-[11px] font-semibold text-zinc-500">Emergency Spend Cap</div>
                  <div className="text-xs font-bold text-zinc-950 font-mono">
                    ${(status?.emergencySpendCap?.dailySpendUsd ?? 0).toFixed(2)} / $
                    {(status?.emergencySpendCap?.dailyCapUsd ?? 25).toFixed(2)}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Monthly: ${(status?.emergencySpendCap?.monthlySpendUsd ?? 0).toFixed(2)} / $
                    {(status?.emergencySpendCap?.monthlyCapUsd ?? 250).toFixed(2)}
                  </div>
                </div>
              </div>

              {/* Separate Owner Activity Ledger */}
              <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
                <div className="px-3.5 py-2.5 bg-zinc-50 border-b border-zinc-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Activity className="w-3.5 h-3.5 text-zinc-700 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-bold text-zinc-950 truncate">
                      Owner Activity Ledger (Separate from Customer Usage)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadOwnerActivity()}
                    disabled={loadingActivity}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-200 bg-white hover:bg-zinc-100 text-[11px] font-semibold text-zinc-700 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${loadingActivity ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Refresh</span>
                  </button>
                </div>

                {activity && (
                  <div className="grid grid-cols-3 gap-2 p-3 border-b border-zinc-100 bg-zinc-50/40 text-center">
                    <div>
                      <div className="text-[10px] text-zinc-500">Owner Requests Today</div>
                      <div className="text-xs font-bold font-mono text-zinc-950">
                        {activity.totals.dailyRequests}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-zinc-500">Credits Bypassed Today</div>
                      <div className="text-xs font-bold font-mono text-zinc-950">
                        {activity.totals.dailyCreditsBypassed}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-zinc-500">Est. Owner Spend Today</div>
                      <div className="text-xs font-bold font-mono text-zinc-950">
                        ${activity.totals.dailySpendUsd.toFixed(4)}
                      </div>
                    </div>
                  </div>
                )}

                <div className="max-h-52 overflow-y-auto divide-y divide-zinc-100">
                  {loadingActivity && !activity ? (
                    <div className="p-4 text-center text-xs text-zinc-500">
                      Loading owner activity...
                    </div>
                  ) : !activity || activity.entries.length === 0 ? (
                    <div className="p-4 text-center text-xs text-zinc-500">
                      No owner activity recorded yet in this session.
                    </div>
                  ) : (
                    activity.entries.slice(0, 25).map((entry) => (
                      <div
                        key={entry.id}
                        className="px-3.5 py-2 text-xs flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-zinc-900">
                              {EVENT_LABELS[entry.event] || entry.event}
                            </span>
                            {entry.action && (
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700">
                                {entry.action}
                              </span>
                            )}
                            {entry.modelUsed && (
                              <span className="font-mono text-[10px] text-zinc-500">
                                {entry.modelUsed}
                              </span>
                            )}
                          </div>
                          {entry.note && <p className="text-[11px] text-zinc-500">{entry.note}</p>}
                        </div>
                        <div className="text-right shrink-0 font-mono text-[10px] text-zinc-500 space-y-0.5">
                          {entry.creditsBypassed > 0 && (
                            <div className="text-emerald-700 font-semibold">
                              +{entry.creditsBypassed} cr bypassed
                            </div>
                          )}
                          <div>{new Date(entry.timestamp).toLocaleTimeString()}</div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-700 space-y-1">
                <p className="font-semibold text-zinc-950">
                  {ownerConfigured ? 'Verify Application Owner Identity' : 'First-Time Owner Setup'}
                </p>
                <p className="text-[11px] text-zinc-600 leading-relaxed">
                  {ownerConfigured
                    ? 'Enter your verified owner email and passcode. Only the server-verified owner can bypass daily/monthly app credits while keeping provider rate limits and emergency spend caps active.'
                    : 'No owner passcode has been set yet. Claim ownership now by registering your owner email and passcode on the server (or set OWNER_EMAIL and OWNER_PASSCODE in Settings -> Secrets).'}
                </p>
                {authUserEmail && (
                  <p className="text-[11px] text-zinc-500 pt-0.5">
                    Signed-in session: <span className="font-mono text-zinc-800">{authUserEmail}</span>
                  </p>
                )}
              </div>

              <form
                onSubmit={ownerConfigured ? handleActivateOwner : handleClaimOwner}
                className="space-y-3.5"
              >
                <div>
                  <label
                    htmlFor="owner-auth-email"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    Owner Email Address
                  </label>
                  <div className="relative">
                    <Mail
                      className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="owner-auth-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@example.com"
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-9 pr-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-950 focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="owner-auth-passcode"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    {ownerConfigured ? 'Owner Passcode' : 'Create Owner Passcode'}
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="owner-auth-passcode"
                      type={showPasscode ? 'text' : 'password'}
                      autoComplete={ownerConfigured ? 'current-password' : 'new-password'}
                      required
                      minLength={8}
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-9 pr-9 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-950 focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode((v) => !v)}
                      aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                    >
                      {showPasscode ? (
                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {!ownerConfigured && (
                  <div>
                    <label
                      htmlFor="owner-auth-confirm"
                      className="block text-xs font-medium text-zinc-700 mb-1"
                    >
                      Confirm Owner Passcode
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="owner-auth-confirm"
                        type={showPasscode ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={confirmPasscode}
                        onChange={(e) => setConfirmPasscode(e.target.value)}
                        placeholder="Re-enter owner passcode"
                        className="w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-9 pr-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-950 focus:bg-white"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? 'Verifying with Server...'
                    : ownerConfigured
                    ? 'Authenticate & Activate Owner Mode'
                    : 'Claim Owner & Activate Owner Mode'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
