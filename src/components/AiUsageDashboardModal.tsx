import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  AiExecutionMode,
  AiProvider,
  AiRequestLogEntry,
  OpenRouterCatalogSummary,
} from '../types';
import { apiFetch, safeParseJson } from '../lib/api';

interface AiUsageDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  aiMode: AiExecutionMode;
  onProbeModels?: () => void;
  probingModels?: boolean;
}

interface ProviderUsageSummary {
  provider: AiProvider;
  label: string;
  configured: boolean;
  keyFingerprint?: string;
  health: 'healthy' | 'degraded' | 'limit_hit' | 'unavailable';
  rpmUsed: number;
  rpdUsed: number;
  tpmUsed: number;
  totalTokensToday: number;
  cooldownRemainingSec: number;
  lastError?: string | null;
  activeModels: number;
  totalModels: number;
}

interface ModelQuotaEntry {
  id: string;
  label: string;
  provider: AiProvider;
  rpmUsed: number;
  rpmLimit?: number | null;
  rpdUsed: number;
  rpdLimit?: number | null;
  tpmUsed: number;
  cooldownRemainingSec: number;
  status: string;
  limitHit: boolean;
  isFree?: boolean;
  supportsVision?: boolean;
  supportsVideo?: boolean;
  supportsAudioInput?: boolean;
  supportsJson?: boolean;
  promptPricePerMillion?: number | null;
  completionPricePerMillion?: number | null;
}

interface AiUsageResponse {
  generatedAt?: string;
  selectedMode?: AiExecutionMode;
  selectedModel?: string;
  activeBestModel?: string;
  providers?: ProviderUsageSummary[];
  models?: ModelQuotaEntry[];
  openRouterCatalog?: OpenRouterCatalogSummary;
  recentRequests?: AiRequestLogEntry[];
  emergencySpendCap?: {
    dailySpendUsd?: number;
    dailyCapUsd?: number;
    monthlySpendUsd?: number;
    monthlyCapUsd?: number;
    capReached?: boolean;
    spentUsd?: number;
    limitUsd?: number;
    blocked?: boolean;
  };
}

export const AiUsageDashboardModal: React.FC<AiUsageDashboardModalProps> = ({
  isOpen,
  onClose,
  aiMode,
  onProbeModels,
  probingModels = false,
}) => {
  const [usage, setUsage] = useState<AiUsageResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [refreshingCatalog, setRefreshingCatalog] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchUsage = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/ai/usage?mode=${encodeURIComponent(aiMode)}`);
      const data = await safeParseJson<AiUsageResponse & { error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to load AI usage metrics.');
      setUsage(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load AI usage metrics.');
    } finally {
      setLoading(false);
    }
  }, [aiMode]);

  useEffect(() => {
    if (isOpen) {
      void fetchUsage();
    }
  }, [isOpen, fetchUsage]);

  const handleRefreshOpenRouter = async () => {
    setRefreshingCatalog(true);
    setError(null);
    try {
      const res = await apiFetch('/api/ai/openrouter/refresh', { method: 'POST' });
      if (!res.ok) {
        const data = await safeParseJson<{ error?: string }>(res);
        throw new Error(data.error || 'Failed to refresh OpenRouter catalogue.');
      }
      await fetchUsage();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh OpenRouter catalogue.');
    } finally {
      setRefreshingCatalog(false);
    }
  };

  const handleResetCooldowns = async (provider?: AiProvider) => {
    setResetting(true);
    setError(null);
    try {
      const res = await apiFetch('/api/ai/usage/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: aiMode, ...(provider ? { provider } : {}) }),
      });
      const data = await safeParseJson<{ snapshot?: AiUsageResponse; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to reset AI cooldowns.');
      if (data.snapshot) setUsage(data.snapshot);
      else await fetchUsage();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset cooldowns.');
    } finally {
      setResetting(false);
    }
  };

  if (!isOpen) return null;

  const dailySpend = usage?.emergencySpendCap?.dailySpendUsd ?? usage?.emergencySpendCap?.spentUsd ?? 0;
  const dailyCap = usage?.emergencySpendCap?.dailyCapUsd ?? usage?.emergencySpendCap?.limitUsd ?? 0;
  const monthlySpend = usage?.emergencySpendCap?.monthlySpendUsd;
  const monthlyCap = usage?.emergencySpendCap?.monthlyCapUsd;
  const capBlocked = Boolean(usage?.emergencySpendCap?.capReached ?? usage?.emergencySpendCap?.blocked);

  return (
    <div
      className="animate-ui-backdrop fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="AI Provider Quota & Routing Dashboard"
        onClick={(e) => e.stopPropagation()}
        className="animate-ui-modal w-full max-w-4xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#E3EAF1] bg-[#F5F8FC] shadow-2xl shadow-black/90"
      >
        <div className="sticky top-0 z-10 px-5 py-4 border-b border-[#E3EAF1] bg-[#F5F8FC]/95 backdrop-blur flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-[#E5F4FC] border border-[#B9E0F4] text-[#1599D6] flex items-center justify-center">
              <Activity className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[#172033]">AI Provider Quota &amp; Routing</h2>
              <p className="text-[11px] text-[#718096]">
                Mode: <span className="text-[#1599D6] font-semibold">{aiMode}</span>
                {usage?.activeBestModel ? ` · Active Best: ${usage.activeBestModel}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRefreshOpenRouter()}
              disabled={refreshingCatalog}
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshingCatalog ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh OpenRouter
            </button>
            {onProbeModels && (
              <button
                type="button"
                onClick={async () => {
                  onProbeModels();
                  window.setTimeout(() => void fetchUsage(), 600);
                }}
                disabled={probingModels}
                className="ui-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${probingModels ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Probe Models
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleResetCooldowns()}
              disabled={resetting}
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Cooldowns
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI usage dashboard"
              className="w-8 h-8 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] text-[#718096] hover:text-[#172033] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          {loading && !usage ? (
            <div className="py-12 text-center text-xs text-[#718096]">
              Loading provider quotas &amp; routing status...
            </div>
          ) : (
            <>
              {/* Provider Cards */}
              {usage?.providers && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {usage.providers.map((p) => {
                    const badgeClass =
                      p.health === 'healthy'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : p.health === 'degraded'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : p.health === 'limit_hit'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-slate-500/15 text-[#718096] border-slate-500/30';
                    return (
                      <div
                        key={p.provider}
                        className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#172033]">{p.label}</span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold capitalize ${badgeClass}`}
                          >
                            {p.health === 'healthy' ? (
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                            )}
                            {p.health.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono text-[#334155]">
                          <div>RPM: {p.rpmUsed}</div>
                          <div>RPD: {p.rpdUsed}</div>
                          <div>Models: {p.activeModels}/{p.totalModels}</div>
                          <div>Cooldown: {p.cooldownRemainingSec}s</div>
                        </div>
                        {p.lastError && (
                          <div className="text-[10px] text-amber-700 line-clamp-2">
                            {p.lastError}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Emergency Spend Guard + OpenRouter Catalogue Summary */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {usage?.emergencySpendCap && (
                  <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF]/70 px-4 py-3 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[#172033] font-semibold">
                        <ShieldAlert className="w-4 h-4 text-[#1599D6]" aria-hidden="true" />
                        <span>Emergency Spend Guard</span>
                      </div>
                      <span className={capBlocked ? 'text-red-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                        {capBlocked ? 'Blocked' : 'OK'}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-[#334155]">
                      Daily: ${Number(dailySpend).toFixed(4)} / ${Number(dailyCap).toFixed(2)}
                      {monthlySpend !== undefined && monthlyCap !== undefined
                        ? ` · Monthly: $${Number(monthlySpend).toFixed(4)} / $${Number(monthlyCap).toFixed(2)}`
                        : ''}
                    </div>
                  </div>
                )}

                {usage?.openRouterCatalog && (
                  <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF]/70 px-4 py-3 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#172033]">OpenRouter Live Catalogue</span>
                      <span className="text-[10px] font-mono text-[#718096]">
                        {usage.openRouterCatalog.source}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#334155]">
                      <span className="text-emerald-700 font-semibold">{usage.openRouterCatalog.freeCount} verified free</span>
                      {' · '}
                      <span className="text-[#1599D6] font-semibold">{usage.openRouterCatalog.paidCuratedCount} curated paid</span>
                      {' · '}
                      <span className="text-[#718096]">{usage.openRouterCatalog.totalCatalogCount} total</span>
                    </div>
                    <div className="text-[10px] text-[#718096]">
                      Free models have provider rate limits and are not unlimited.
                    </div>
                  </div>
                )}
              </div>

              {/* Recent Requests Log */}
              {usage?.recentRequests && usage.recentRequests.length > 0 && (
                <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[#E3EAF1] text-xs font-semibold text-[#172033]">
                    Recent AI Requests (Tokens, Cost &amp; Fallbacks)
                  </div>
                  <div className="overflow-x-auto max-h-[200px] overflow-y-auto">
                    <table className="w-full text-[11px] font-mono text-left">
                      <thead className="bg-[#FFFFFF] text-[#718096]">
                        <tr>
                          <th className="px-3 py-1.5">Provider / Model</th>
                          <th className="px-3 py-1.5">Task</th>
                          <th className="px-3 py-1.5">Tokens (in/out)</th>
                          <th className="px-3 py-1.5">Cost</th>
                          <th className="px-3 py-1.5">Time</th>
                          <th className="px-3 py-1.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E3EAF1] text-[#334155]">
                        {usage.recentRequests.map((r) => (
                          <tr key={r.id}>
                            <td className="px-3 py-1.5 whitespace-nowrap">
                              <span className="text-[#718096]">{r.provider}/</span>
                              <span className="text-[#172033]">{r.model}</span>
                              {r.fallbackUsed && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[9px]">
                                  fallback{r.fallbackFrom ? ` from ${r.fallbackFrom}` : ''}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-1.5 whitespace-nowrap">{r.task}</td>
                            <td className="px-3 py-1.5 whitespace-nowrap">{r.inputTokens}/{r.outputTokens}</td>
                            <td className="px-3 py-1.5 whitespace-nowrap">
                              {r.isFree ? (
                                <span className="text-emerald-700">Free</span>
                              ) : (
                                <span>${r.estimatedCostUsd.toFixed(5)}</span>
                              )}
                            </td>
                            <td className="px-3 py-1.5 whitespace-nowrap">{r.durationMs}ms</td>
                            <td className="px-3 py-1.5 whitespace-nowrap">
                              <span className={r.ok ? 'text-emerald-700' : 'text-red-700'}>
                                {r.ok ? 'OK' : 'ERR'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Model Quota Table */}
              {usage?.models && usage.models.length > 0 && (
                <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[#E3EAF1] flex items-center gap-2 text-xs font-semibold text-[#172033]">
                    <Cpu className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
                    Live Model Routing Quotas &amp; Capabilities
                  </div>
                  <div className="divide-y divide-[#E3EAF1] max-h-[280px] overflow-y-auto">
                    {usage.models.map((m) => (
                      <div
                        key={m.id}
                        className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[#172033] truncate">{m.label}</span>
                            {m.provider === 'openrouter' && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${
                                  m.isFree
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-[#E5F4FC] text-[#1599D6]'
                                }`}
                              >
                                {m.isFree ? 'Free' : `$${m.promptPricePerMillion ?? '?'}/$${m.completionPricePerMillion ?? '?'} /M`}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-[#718096]">
                            {m.provider} · {m.id}
                            {m.supportsVision ? ' · vision' : ''}
                            {m.supportsVideo ? ' · video' : ''}
                            {m.supportsAudioInput ? ' · audio' : ''}
                            {m.supportsJson ? ' · json' : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 text-[11px] font-mono">
                          <span className="text-[#334155]">
                            RPM {m.rpmUsed}
                            {m.rpmLimit ? `/${m.rpmLimit}` : ''}
                          </span>
                          <span className="text-[#334155]">
                            RPD {m.rpdUsed}
                            {m.rpdLimit ? `/${m.rpdLimit}` : ''}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              m.status === 'available' || m.status === 'untested'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {m.cooldownRemainingSec > 0
                              ? `${m.status} (${m.cooldownRemainingSec}s)`
                              : m.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
