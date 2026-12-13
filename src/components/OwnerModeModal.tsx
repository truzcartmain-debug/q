import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Power,
  PowerOff,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { OwnerActivityReport, OwnerModeStatusResponse } from '../types';
import { apiFetch, safeParseJson, setAppMode, setOwnerToken } from '../lib/api';

interface OwnerModeModalProps {
  isOpen: boolean;
  onClose: () => void;
  status: OwnerModeStatusResponse | null;
  onStatusChange: (nextStatus: OwnerModeStatusResponse, nextOwnerToken?: string | null) => void;
  onRefreshStatus: () => Promise<OwnerModeStatusResponse | null>;
}

const EVENT_LABELS: Record<string, string> = {
  owner_claimed: 'Owner Mode ON',
  owner_activated: 'Owner Mode ON',
  owner_deactivated: 'Customer Mode ON',
  credit_bypass: 'Credit Bypass',
  spend_cap_blocked: 'Spend Cap Guard',
};

export function OwnerModeModal({
  isOpen,
  onClose,
  status,
  onStatusChange,
  onRefreshStatus,
}: OwnerModeModalProps) {
  const [switching, setSwitching] = useState(false);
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
    void onRefreshStatus().then((fresh) => {
      if (fresh?.active !== false) {
        void loadOwnerActivity();
      }
    });
  }, [isOpen, onRefreshStatus, loadOwnerActivity]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !switching) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, switching, onClose]);

  if (!isOpen) return null;

  const featureEnabled = status?.featureEnabled !== false;
  const isOwnerActive = featureEnabled && status?.active !== false;

  const handleTurnOwnerOn = async () => {
    if (switching) return;
    setSwitching(true);
    setError(null);
    setAppMode('owner');
    try {
      const res = await apiFetch('/api/owner/activate', { method: 'POST' });
      const data = await safeParseJson<{
        ok?: boolean;
        status?: OwnerModeStatusResponse;
        error?: string;
      }>(res);
      if (!res.ok || !data.status) {
        throw new Error(data.error || 'Failed to turn Owner Mode ON.');
      }
      setOwnerToken(null);
      onStatusChange(data.status, null);
      await loadOwnerActivity();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to turn Owner Mode ON.');
    } finally {
      setSwitching(false);
    }
  };

  const handleSwitchToCustomerMode = async () => {
    if (switching) return;
    setSwitching(true);
    setError(null);
    setAppMode('customer');
    try {
      const res = await apiFetch('/api/owner/deactivate', { method: 'POST' });
      const data = await safeParseJson<{
        ok?: boolean;
        status?: OwnerModeStatusResponse;
        error?: string;
      }>(res);
      if (!res.ok || !data.status) {
        throw new Error(data.error || 'Failed to switch to Customer Mode.');
      }
      setOwnerToken(null);
      onStatusChange(data.status, null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to switch to Customer Mode.');
    } finally {
      setSwitching(false);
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
                isOwnerActive ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-950 text-white'
              }`}
            >
              {isOwnerActive ? (
                <ShieldCheck className="w-4 h-4 stroke-[2.3]" aria-hidden="true" />
              ) : (
                <Users className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="owner-mode-modal-title"
                  className="text-sm sm:text-base font-bold text-zinc-950 truncate"
                >
                  {isOwnerActive ? 'Owner Mode' : 'Customer Mode'}
                </h2>
                {featureEnabled && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${
                      isOwnerActive
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : 'bg-zinc-200 text-zinc-800'
                    }`}
                  >
                    {isOwnerActive ? 'OWNER ON' : 'CUSTOMER'}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-500 truncate">
                {isOwnerActive
                  ? 'Always ON by default for everyone — switch OFF anytime for Customer Mode'
                  : 'Owner Mode is OFF — running with standard Customer Mode credit limits'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={switching}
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
                This environment has Owner Mode disabled in server configuration. All accounts run in
                Customer Mode with standard daily and monthly credit limits.
              </p>
            </div>
          ) : (
            <>
              {/* Direct 1-Click Mode Switcher: Owner Mode (Default ON) vs Customer Mode (OFF) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                    isOwnerActive
                      ? 'border-amber-400 bg-amber-50/70 ring-1 ring-amber-300'
                      : 'border-zinc-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-950">
                      <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                      <span>Owner Mode</span>
                    </div>
                    {isOwnerActive && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold uppercase">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-600 leading-relaxed">
                    Always ON by default for anyone with no sign-in required. Bypasses daily and
                    monthly app credits.
                  </p>
                  {isOwnerActive ? (
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Currently ON</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={switching}
                      onClick={() => void handleTurnOwnerOn()}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Power className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{switching ? 'Switching...' : 'Turn Owner Mode ON'}</span>
                    </button>
                  )}
                </div>

                <div
                  className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                    !isOwnerActive
                      ? 'border-zinc-950 bg-zinc-50 ring-1 ring-zinc-950/20'
                      : 'border-zinc-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-950">
                      <Users className="w-4 h-4 text-zinc-700 shrink-0" aria-hidden="true" />
                      <span>Customer Mode</span>
                    </div>
                    {!isOwnerActive && (
                      <span className="px-1.5 py-0.5 rounded bg-zinc-950 text-white text-[10px] font-bold uppercase">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-600 leading-relaxed">
                    Turns Owner Mode OFF for this session and applies standard daily (
                    {status?.customerUsage?.dailyCreditLimit ?? 50}) &amp; monthly (
                    {status?.customerUsage?.monthlyCreditLimit ?? 500}) customer limits.
                  </p>
                  {!isOwnerActive ? (
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-800">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Customer Mode Active</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={switching}
                      onClick={() => void handleSwitchToCustomerMode()}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-950 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <PowerOff className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{switching ? 'Switching...' : 'Turn Owner Mode OFF'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Policy Guarantees */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 space-y-1">
                  <div className="text-[11px] font-semibold text-zinc-500">App Credits</div>
                  <div
                    className={`text-xs font-bold ${
                      isOwnerActive ? 'text-emerald-700' : 'text-zinc-950'
                    }`}
                  >
                    {isOwnerActive
                      ? 'Bypassed (Owner ON)'
                      : `${status?.customerUsage?.dailyCreditsUsed ?? 0}/${
                          status?.customerUsage?.dailyCreditLimit ?? 50
                        } today`}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {isOwnerActive
                      ? 'Customer Mode enforces daily & monthly caps'
                      : `Monthly: ${status?.customerUsage?.monthlyCreditsUsed ?? 0}/${
                          status?.customerUsage?.monthlyCreditLimit ?? 500
                        }`}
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
                      Owner Mode Activity Ledger (Separate from Customer Usage)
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

                <div className="max-h-48 overflow-y-auto divide-y divide-zinc-100">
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
          )}
        </div>
      </div>
    </div>
  );
}

