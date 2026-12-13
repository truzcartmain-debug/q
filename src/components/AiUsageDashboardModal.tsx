import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  KeyRound,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { AiExecutionMode, AiUsageSnapshot } from '../types';
import { apiFetch, safeParseJson } from '../lib/api';

interface AiUsageDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  aiMode: AiExecutionMode;
  onProbeModels?: () => Promise<void> | void;
  probingModels?: boolean;
}

const TASK_LABELS: Record<string, string> = {
  video_analysis: 'Video & Scene Vision',
  audio_transcription: 'Speech Transcription (ASR)',
  caption_generation: 'Captions & Highlights',
  editing_decisions: 'Clip & Camera Editing',
  text_generation: 'Hooks, Titles & Copy',
  tts: 'Voiceover Synthesis (TTS)',
};

function formatCountdown(sec: number): string {
  if (!sec || sec <= 0) return '0s';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const remS = sec % 60;
  if (m < 60) return remS > 0 ? `${m}m ${remS}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return `${h}h ${remM}m`;
}

function formatCompactNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function AiUsageDashboardModal({
  isOpen,
  onClose,
  aiMode,
  onProbeModels,
  probingModels = false,
}: AiUsageDashboardModalProps) {
  const [snapshot, setSnapshot] = useState<AiUsageSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/ai/usage?mode=${encodeURIComponent(aiMode)}`);
      const data = await safeParseJson<AiUsageSnapshot & { error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to fetch AI usage metrics.');
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load AI usage metrics.');
    } finally {
      setLoading(false);
    }
  }, [aiMode]);

  useEffect(() => {
    if (!isOpen) return;
    void loadSnapshot();
    const timer = window.setInterval(() => {
      void loadSnapshot();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [isOpen, loadSnapshot]);

  if (!isOpen) return null;

  const handleResetCooldowns = async (provider?: string, modelId?: string) => {
    setResetting(true);
    setError(null);
    try {
      const res = await apiFetch('/api/ai/usage/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, modelId, mode: aiMode }),
      });
      const data = await safeParseJson<{ snapshot?: AiUsageSnapshot; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to reset cooldowns.');
      if (data.snapshot) setSnapshot(data.snapshot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset cooldowns.');
    } finally {
      setResetting(false);
    }
  };

  const handleProbeAndRefresh = async () => {
    if (onProbeModels) {
      await onProbeModels();
    }
    await loadSnapshot();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="AI Router & Quota Usage Dashboard"
    >
      <div className="bg-white border border-zinc-200 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-3 bg-zinc-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-zinc-950 text-white flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-zinc-950 tracking-tight truncate">
                AI Usage &amp; Quota Protection Dashboard
              </h2>
              <p className="text-[11px] text-zinc-500">
                Mode:{' '}
                <span className="font-mono font-semibold text-zinc-900">
                  {aiMode === 'resilient'
                    ? 'Smart Hybrid'
                    : aiMode === 'pro'
                    ? 'Pro Mode'
                    : aiMode === 'offline'
                    ? 'Offline'
                    : 'Normal'}
                </span>
                {snapshot && (
                  <>
                    {' · '}
                    <span>
                      Dedup saved {snapshot.stats.dedupHits} · Cache hits {snapshot.stats.cacheHits}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={probingModels || loading}
              onClick={handleProbeAndRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 text-xs font-semibold text-zinc-800 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${probingModels || loading ? 'animate-spin' : ''}`} />
              <span>{probingModels ? 'Probing...' : 'Probe Providers'}</span>
            </button>
            <button
              type="button"
              disabled={resetting}
              onClick={() => handleResetCooldowns()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 text-xs font-semibold text-zinc-800 cursor-pointer disabled:opacity-50"
              title="Clear local cooldown locks and retry blocked models"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear Cooldowns</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Usage Dashboard"
              className="p-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!snapshot && loading && (
            <div className="py-12 text-center text-xs text-zinc-500">Loading live AI telemetry...</div>
          )}

          {snapshot && (
            <>
              {(snapshot.customerUsage || snapshot.emergencySpendCap) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {snapshot.customerUsage && (
                    <div
                      className={`rounded-xl border p-3.5 space-y-1.5 ${
                        snapshot.ownerModeActive
                          ? 'border-amber-200 bg-amber-50/50'
                          : 'border-zinc-200 bg-zinc-50/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-zinc-950">
                          Application Daily &amp; Monthly Credits
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            snapshot.ownerModeActive
                              ? 'bg-amber-200 text-amber-950'
                              : 'bg-zinc-200 text-zinc-800'
                          }`}
                        >
                          {snapshot.ownerModeActive ? 'Owner Bypass Active' : 'Standard Limit'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-zinc-800">
                        <span>
                          Daily: {snapshot.customerUsage.dailyCreditsUsed}/
                          {snapshot.customerUsage.dailyCreditLimit}
                        </span>
                        <span>·</span>
                        <span>
                          Monthly: {snapshot.customerUsage.monthlyCreditsUsed}/
                          {snapshot.customerUsage.monthlyCreditLimit}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500">
                        {snapshot.ownerModeActive
                          ? 'Verified Owner Mode bypasses app credit limits and logs owner activity separately.'
                          : 'Shared testing & customer accounts respect server-enforced daily and monthly credits.'}
                      </p>
                    </div>
                  )}

                  {snapshot.emergencySpendCap && (
                    <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-zinc-950">
                          Emergency Spend &amp; Provider Billing Cap
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            snapshot.emergencySpendCap.capReached
                              ? 'bg-red-100 text-red-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {snapshot.emergencySpendCap.capReached ? 'Cap Reached' : 'Protected'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-zinc-800">
                        <span>
                          Daily: ${snapshot.emergencySpendCap.dailySpendUsd.toFixed(2)} / $
                          {snapshot.emergencySpendCap.dailyCapUsd.toFixed(2)}
                        </span>
                        <span>·</span>
                        <span>
                          Monthly: ${snapshot.emergencySpendCap.monthlySpendUsd.toFixed(2)} / $
                          {snapshot.emergencySpendCap.monthlyCapUsd.toFixed(2)}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500">
                        Provider rate limits, billing limits, and emergency spending caps remain active even in Owner Mode.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Provider Health Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {snapshot.providers.map((p) => {
                  const statusColor =
                    p.health === 'healthy'
                      ? 'border-emerald-200 bg-emerald-50/40'
                      : p.health === 'limit_hit'
                      ? 'border-red-200 bg-red-50/40'
                      : p.health === 'degraded'
                      ? 'border-amber-200 bg-amber-50/40'
                      : 'border-zinc-200 bg-zinc-50';
                  const badgeClass =
                    p.health === 'healthy'
                      ? 'bg-emerald-100 text-emerald-800'
                      : p.health === 'limit_hit'
                      ? 'bg-red-100 text-red-800'
                      : p.health === 'degraded'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-zinc-200 text-zinc-700';

                  return (
                    <div key={p.provider} className={`rounded-xl border p-3.5 space-y-2.5 ${statusColor}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-zinc-950">{p.label}</span>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${badgeClass}`}>
                              {p.configured ? p.health.replace('_', ' ') : 'Not Configured'}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 text-[10px] font-mono text-zinc-500">
                            <KeyRound className="w-3 h-3 shrink-0" />
                            <span>{p.configured ? p.keyFingerprint : 'No env key'}</span>
                            <span>·</span>
                            <span className="truncate max-w-[140px]" title={`Account Scope: ${p.accountScope}`}>
                              {p.accountScope}
                            </span>
                          </div>
                        </div>
                        {p.health === 'healthy' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : p.health === 'limit_hit' ? (
                          <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 text-zinc-400 shrink-0" />
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-center bg-white/80 rounded-lg border border-zinc-200/70 p-2">
                        <div>
                          <div className="text-[10px] text-zinc-500">RPM</div>
                          <div className="text-xs font-mono font-bold text-zinc-950">{p.rpmUsed}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-zinc-500">RPD</div>
                          <div className="text-xs font-mono font-bold text-zinc-950">{p.rpdUsed}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-zinc-500">Tokens/Day</div>
                          <div className="text-xs font-mono font-bold text-zinc-950">
                            {formatCompactNum(p.totalTokensToday)}
                          </div>
                        </div>
                      </div>

                      {p.cooldownRemainingSec > 0 && (
                        <div className="text-[10px] font-mono text-red-700 bg-white/90 border border-red-200 rounded-md px-2 py-1 flex items-center justify-between">
                          <span>Reset in {formatCountdown(p.cooldownRemainingSec)}</span>
                          <button
                            type="button"
                            onClick={() => handleResetCooldowns(p.provider)}
                            className="underline font-semibold cursor-pointer"
                          >
                            Reset
                          </button>
                        </div>
                      )}

                      {p.lastError && (
                        <p className="text-[10px] text-zinc-600 line-clamp-2" title={p.lastError}>
                          Last note: {p.lastError}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Per-Task Routing Matrix */}
              <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
                <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-zinc-700" />
                    <h3 className="text-xs font-bold text-zinc-950">Intelligent Per-Task AI Routing</h3>
                  </div>
                  <span className="text-[10px] text-zinc-500">
                    Each pipeline step chooses its optimal specialized model &amp; fallback chain
                  </span>
                </div>
                <div className="divide-y divide-zinc-100">
                  {Object.entries(snapshot.taskRouting).map(([taskKey, info]) => (
                    <div
                      key={taskKey}
                      className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Cpu className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        <span className="font-semibold text-zinc-900">
                          {TASK_LABELS[taskKey] || taskKey}
                        </span>
                        <span className="text-[10px] text-zinc-500">
                          ({info.healthyCount} healthy
                          {info.limitHitCount > 0 ? `, ${info.limitHitCount} limited` : ''})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {info.priorityOrder.length === 0 ? (
                          <span className="text-[11px] font-mono text-zinc-400">
                            {aiMode === 'offline' ? 'Disabled (Offline Mode)' : 'No configured key'}
                          </span>
                        ) : (
                          info.priorityOrder.slice(0, 4).map((mId, idx) => (
                            <span
                              key={mId}
                              className={`px-2 py-0.5 rounded border text-[10px] font-mono ${
                                mId === info.activeBest
                                  ? 'bg-zinc-950 text-white border-zinc-950 font-semibold'
                                  : 'bg-zinc-50 text-zinc-600 border-zinc-200'
                              }`}
                            >
                              {idx + 1}. {mId}
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Per-Model Quota Table */}
              <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
                <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Zap className="w-3.5 h-3.5 text-zinc-700" />
                    <h3 className="text-xs font-bold text-zinc-950">
                      Model RPM / RPD / TPM &amp; Header Rate-Limit Ledger
                    </h3>
                  </div>
                  <span className="text-[10px] text-zinc-500">
                    Account-scoped quota tracking prevents duplicate multi-key overages
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-zinc-200 bg-zinc-50/50 text-zinc-500 font-semibold">
                        <th className="px-3 py-2">Model</th>
                        <th className="px-3 py-2">Provider</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2 font-mono">RPM</th>
                        <th className="px-3 py-2 font-mono">RPD</th>
                        <th className="px-3 py-2 font-mono">TPM</th>
                        <th className="px-3 py-2">Header Remaining</th>
                        <th className="px-3 py-2">Cooldown / Reset</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {snapshot.models.map((m) => (
                        <tr
                          key={m.id}
                          className={!m.configured ? 'opacity-50 bg-zinc-50/40' : 'hover:bg-zinc-50/70'}
                        >
                          <td className="px-3 py-2">
                            <div className="font-semibold text-zinc-950">{m.label}</div>
                            <div className="text-[10px] font-mono text-zinc-400">{m.id}</div>
                          </td>
                          <td className="px-3 py-2 capitalize font-medium text-zinc-700">
                            {m.provider}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${
                                m.status === 'available'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : m.status === 'limit_hit'
                                  ? 'bg-red-50 text-red-700 border border-red-200'
                                  : m.status === 'overloaded'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : m.status === 'untested'
                                  ? 'bg-zinc-100 text-zinc-700 border border-zinc-200'
                                  : 'bg-zinc-50 text-zinc-400 border border-zinc-200'
                              }`}
                            >
                              {m.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono text-zinc-800">
                            {m.rpmUsed}/{m.rpmLimit}
                          </td>
                          <td className="px-3 py-2 font-mono text-zinc-800">
                            {m.rpdUsed}/{formatCompactNum(m.rpdLimit)}
                          </td>
                          <td className="px-3 py-2 font-mono text-zinc-800">
                            {formatCompactNum(m.tpmUsed)}/{formatCompactNum(m.tpmLimit)}
                          </td>
                          <td className="px-3 py-2 font-mono text-zinc-600">
                            {m.remainingRequestsHeader !== null || m.remainingTokensHeader !== null
                              ? `${m.remainingRequestsHeader ?? '—'} req · ${
                                  m.remainingTokensHeader !== null
                                    ? formatCompactNum(m.remainingTokensHeader)
                                    : '—'
                                } tok`
                              : '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-zinc-600">
                            {m.cooldownRemainingSec > 0 ? (
                              <span className="text-red-700 font-semibold">
                                {formatCountdown(m.cooldownRemainingSec)}
                              </span>
                            ) : (
                              'Ready'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
