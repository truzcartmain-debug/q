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
      className="fixed inset-0 z-50 bg-[#04030A]/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-ui-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="AI Router & Quota Usage Dashboard"
    >
      <div className="bg-[#141226] border border-[#262344] rounded-2xl shadow-2xl shadow-black/70 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden animate-ui-modal">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#262344] flex flex-wrap items-center justify-between gap-3 bg-[#0F0E1E]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-violet-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-violet-950/50">
              <Activity className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-50 tracking-tight truncate">
                AI Usage &amp; Quota Protection Dashboard
              </h2>
              <p className="text-[11px] text-slate-400">
                Mode:{' '}
                <span className="font-mono font-semibold text-violet-300">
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
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${probingModels || loading ? 'animate-spin' : ''}`} />
              <span>{probingModels ? 'Probing...' : 'Probe Providers'}</span>
            </button>
            <button
              type="button"
              disabled={resetting}
              onClick={() => handleResetCooldowns()}
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50"
              title="Clear local cooldown locks and retry blocked models"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear Cooldowns</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close AI Usage Dashboard"
              aria-label="Close AI Usage Dashboard"
              className="p-1.5 rounded-lg border border-[#312C56] bg-[#1B1833] hover:bg-[#252145] text-slate-400 hover:text-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {error && (
            <div className="rounded-xl border border-red-500/35 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {!snapshot && loading && (
            <div className="py-12 text-center text-xs text-slate-400">Loading live AI telemetry...</div>
          )}

          {snapshot && (
            <>
              {snapshot.emergencySpendCap && (
                <div className="rounded-xl border border-[#262344] bg-[#1B1833]/80 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-100">
                      Emergency Spend &amp; Provider Billing Cap
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        snapshot.emergencySpendCap.capReached
                          ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      }`}
                    >
                      {snapshot.emergencySpendCap.capReached ? 'Cap Reached' : 'Protected'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-200">
                    <span>
                      Daily: ${snapshot.emergencySpendCap.dailySpendUsd.toFixed(2)} / $
                      {snapshot.emergencySpendCap.dailyCapUsd.toFixed(2)}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span>
                      Monthly: ${snapshot.emergencySpendCap.monthlySpendUsd.toFixed(2)} / $
                      {snapshot.emergencySpendCap.monthlyCapUsd.toFixed(2)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Provider rate limits, billing limits, and emergency spending caps protect against runaway API spend.
                  </p>
                </div>
              )}

              {/* Provider Health Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {snapshot.providers.map((p) => {
                  const statusColor =
                    p.health === 'healthy'
                      ? 'border-emerald-500/30 bg-emerald-500/10'
                      : p.health === 'limit_hit'
                      ? 'border-red-500/30 bg-red-500/10'
                      : p.health === 'degraded'
                      ? 'border-amber-500/30 bg-amber-500/10'
                      : 'border-[#262344] bg-[#1B1833]';
                  const badgeClass =
                    p.health === 'healthy'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : p.health === 'limit_hit'
                      ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                      : p.health === 'degraded'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      : 'bg-[#1B1833] text-slate-300 border border-[#312C56]';

                  return (
                    <div key={p.provider} className={`rounded-xl border p-3.5 space-y-2.5 ${statusColor}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-100">{p.label}</span>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${badgeClass}`}>
                              {p.configured ? p.health.replace('_', ' ') : 'Not Configured'}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 text-[10px] font-mono text-slate-400">
                            <KeyRound className="w-3 h-3 shrink-0" />
                            <span>{p.configured ? p.keyFingerprint : 'No env key'}</span>
                            <span>·</span>
                            <span className="truncate max-w-[140px]" title={`Account Scope: ${p.accountScope}`}>
                              {p.accountScope}
                            </span>
                          </div>
                        </div>
                        {p.health === 'healthy' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : p.health === 'limit_hit' ? (
                          <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-center bg-[#0F0E1E]/80 rounded-lg border border-[#262344] p-2">
                        <div>
                          <div className="text-[10px] text-slate-400">RPM</div>
                          <div className="text-xs font-mono font-bold text-slate-100">{p.rpmUsed}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">RPD</div>
                          <div className="text-xs font-mono font-bold text-slate-100">{p.rpdUsed}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">Tokens/Day</div>
                          <div className="text-xs font-mono font-bold text-slate-100">
                            {formatCompactNum(p.totalTokensToday)}
                          </div>
                        </div>
                      </div>

                      {p.cooldownRemainingSec > 0 && (
                        <div className="text-[10px] font-mono text-red-300 bg-red-500/15 border border-red-500/30 rounded-md px-2 py-1 flex items-center justify-between">
                          <span>Reset in {formatCountdown(p.cooldownRemainingSec)}</span>
                          <button
                            type="button"
                            onClick={() => handleResetCooldowns(p.provider)}
                            className="underline font-semibold cursor-pointer hover:text-white"
                          >
                            Reset
                          </button>
                        </div>
                      )}

                      {p.lastError && (
                        <p className="text-[10px] text-slate-400 line-clamp-2" title={p.lastError}>
                          Last note: {p.lastError}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Per-Task Routing Matrix */}
              <div className="rounded-xl border border-[#262344] bg-[#1B1833]/60 overflow-hidden">
                <div className="px-4 py-2.5 bg-[#0F0E1E] border-b border-[#262344] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                    <h3 className="text-xs font-bold text-slate-100">Intelligent Per-Task AI Routing</h3>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    Each pipeline step chooses its optimal specialized model &amp; fallback chain
                  </span>
                </div>
                <div className="divide-y divide-[#262344]">
                  {Object.entries(snapshot.taskRouting).map(([taskKey, info]) => (
                    <div
                      key={taskKey}
                      className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Cpu className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="font-semibold text-slate-100">
                          {TASK_LABELS[taskKey] || taskKey}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          ({info.healthyCount} healthy
                          {info.limitHitCount > 0 ? `, ${info.limitHitCount} limited` : ''})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {info.priorityOrder.length === 0 ? (
                          <span className="text-[11px] font-mono text-slate-500">
                            {aiMode === 'offline' ? 'Disabled (Offline Mode)' : 'No configured key'}
                          </span>
                        ) : (
                          info.priorityOrder.slice(0, 4).map((mId, idx) => (
                            <span
                              key={mId}
                              className={`px-2 py-0.5 rounded border text-[10px] font-mono ${
                                mId === info.activeBest
                                  ? 'bg-violet-600 text-white border-violet-500 font-semibold'
                                  : 'bg-[#141226] text-slate-300 border-[#312C56]'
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
              <div className="rounded-xl border border-[#262344] bg-[#1B1833]/60 overflow-hidden">
                <div className="px-4 py-2.5 bg-[#0F0E1E] border-b border-[#262344] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Zap className="w-3.5 h-3.5 text-violet-400" />
                    <h3 className="text-xs font-bold text-slate-100">
                      Model RPM / RPD / TPM &amp; Header Rate-Limit Ledger
                    </h3>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    Account-scoped quota tracking prevents duplicate multi-key overages
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-[#262344] bg-[#0F0E1E]/70 text-slate-400 font-semibold">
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
                    <tbody className="divide-y divide-[#262344]">
                      {snapshot.models.map((m) => (
                        <tr
                          key={m.id}
                          className={!m.configured ? 'opacity-45 bg-[#0F0E1E]/40' : 'hover:bg-[#252145]/40'}
                        >
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-100">{m.label}</div>
                            <div className="text-[10px] font-mono text-slate-500">{m.id}</div>
                          </td>
                          <td className="px-3 py-2 capitalize font-medium text-slate-300">
                            {m.provider}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${
                                m.status === 'available'
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                  : m.status === 'limit_hit'
                                  ? 'bg-red-500/15 text-red-300 border border-red-500/30'
                                  : m.status === 'overloaded'
                                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                  : m.status === 'untested'
                                  ? 'bg-[#1B1833] text-slate-300 border border-[#312C56]'
                                  : 'bg-[#141226] text-slate-500 border border-[#262344]'
                              }`}
                            >
                              {m.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-200">
                            {m.rpmUsed}/{m.rpmLimit}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-200">
                            {m.rpdUsed}/{formatCompactNum(m.rpdLimit)}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-200">
                            {formatCompactNum(m.tpmUsed)}/{formatCompactNum(m.tpmLimit)}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-400">
                            {m.remainingRequestsHeader !== null || m.remainingTokensHeader !== null
                              ? `${m.remainingRequestsHeader ?? '—'} req · ${
                                  m.remainingTokensHeader !== null
                                    ? formatCompactNum(m.remainingTokensHeader)
                                    : '—'
                                } tok`
                              : '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-400">
                            {m.cooldownRemainingSec > 0 ? (
                              <span className="text-red-300 font-semibold">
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
