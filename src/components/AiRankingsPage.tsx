import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Award,
  Brain,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  RefreshCw,
  Search,
  Trophy,
} from 'lucide-react';
import {
  aiHuntApi,
  type AiHuntLeaderboardEntry,
  type AiHuntLeaderboardResponse,
  type AiHuntLeaderboardSortField,
  type AiHuntProvider,
  type AiHuntRankingCategory,
} from '../lib/aiHuntApi';

interface AiRankingsPageProps {
  onBackHome: () => void;
  onOpenAiHunt: () => void;
}

const STATUS_LABELS: Record<AiHuntLeaderboardEntry['lifecycleStatus'], string> = {
  approved: 'Approved',
  benchmarked: 'Benchmarked',
  verified: 'Verified',
  accessible: 'Accessible',
  discovered: 'Discovered',
  deprecated: 'Deprecated',
  failed: 'Failed',
};

const STATUS_TEXT_CLASS: Record<AiHuntLeaderboardEntry['lifecycleStatus'], string> = {
  approved: 'text-emerald-300',
  benchmarked: 'text-sky-300',
  verified: 'text-violet-300',
  accessible: 'text-slate-200',
  discovered: 'text-slate-400',
  deprecated: 'text-amber-400/80',
  failed: 'text-rose-400',
};

const PROVIDER_STYLE: Record<
  AiHuntProvider,
  { label: string; short: string; bg: string; fg: string; border: string }
> = {
  gemini: {
    label: 'Google Gemini',
    short: 'G',
    bg: 'bg-sky-500/15',
    fg: 'text-sky-200',
    border: 'border-sky-400/35',
  },
  openai: {
    label: 'OpenAI',
    short: 'O',
    bg: 'bg-emerald-500/15',
    fg: 'text-emerald-200',
    border: 'border-emerald-400/35',
  },
  groq: {
    label: 'Groq',
    short: 'Q',
    bg: 'bg-orange-500/15',
    fg: 'text-orange-200',
    border: 'border-orange-400/35',
  },
  openrouter: {
    label: 'OpenRouter',
    short: 'R',
    bg: 'bg-violet-500/15',
    fg: 'text-violet-200',
    border: 'border-violet-400/35',
  },
  custom: {
    label: 'Custom',
    short: 'C',
    bg: 'bg-slate-500/15',
    fg: 'text-slate-200',
    border: 'border-slate-400/30',
  },
};

function ProviderMark({ provider, size = 'sm' }: { provider: AiHuntProvider; size?: 'sm' | 'md' }) {
  const st = PROVIDER_STYLE[provider] || PROVIDER_STYLE.custom;
  const dims = size === 'md' ? 'w-9 h-9 rounded-xl' : 'w-6 h-6 rounded-lg';

  return (
    <span
      title={st.label}
      className={`inline-flex items-center justify-center shrink-0 border ${dims} ${st.bg} ${st.fg} ${st.border}`}
      aria-hidden="true"
    >
      {provider === 'gemini' ? (
        <svg viewBox="0 0 24 24" className={size === 'md' ? 'w-5 h-5' : 'w-3.5 h-3.5'} fill="currentColor">
          <path d="M12 2c.7 5.2 4.8 9.3 10 10-5.2.7-9.3 4.8-10 10-.7-5.2-4.8-9.3-10-10 5.2-.7 9.3-4.8 10-10Z" />
        </svg>
      ) : provider === 'openai' ? (
        <svg viewBox="0 0 24 24" className={size === 'md' ? 'w-5 h-5' : 'w-3.5 h-3.5'} fill="none" stroke="currentColor" strokeWidth="2">
          <polygon points="12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5 12 3" />
          <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none" />
        </svg>
      ) : provider === 'groq' ? (
        <svg viewBox="0 0 24 24" className={size === 'md' ? 'w-5 h-5' : 'w-3.5 h-3.5'} fill="none" stroke="currentColor" strokeWidth="2.3">
          <path d="M13 3L5 14h6l-1 7 9-11h-6l0-7Z" strokeLinejoin="round" />
        </svg>
      ) : provider === 'openrouter' ? (
        <svg viewBox="0 0 24 24" className={size === 'md' ? 'w-5 h-5' : 'w-3.5 h-3.5'} fill="none" stroke="currentColor" strokeWidth="2.1">
          <path d="M4 17L10 11L14 15L20 7" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M15 7h5v5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <span className="text-[11px] font-bold">{st.short}</span>
      )}
    </span>
  );
}

function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Never';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function formatShortDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatContext(ctx: number | null): string {
  if (!ctx || !Number.isFinite(ctx)) return '—';
  if (ctx >= 1_000_000) return `${(ctx / 1_000_000).toFixed(ctx % 1_000_000 === 0 ? 0 : 1)}M`;
  if (ctx >= 1_000) return `${Math.round(ctx / 1_000)}k`;
  return String(ctx);
}

function formatCostCell(entry: AiHuntLeaderboardEntry): string {
  if (entry.isFree === true) return 'Free';
  if (entry.costPerTaskUsd !== null && Number.isFinite(entry.costPerTaskUsd)) {
    if (entry.costPerTaskUsd === 0) return 'Free';
    if (entry.costPerTaskUsd < 0.0001) return '<$0.0001';
    if (entry.costPerTaskUsd < 0.01) return `$${entry.costPerTaskUsd.toFixed(4)}`;
    return `$${entry.costPerTaskUsd.toFixed(3)}`;
  }
  return 'Unpriced';
}

function formatLatency(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.round(ms)}ms`;
}

function RankMovement({ entry }: { entry: AiHuntLeaderboardEntry }) {
  if (entry.rank === null) return <span className="text-slate-600 text-[11px]">—</span>;
  if (entry.isNewEntry) {
    return <span className="text-[10px] font-semibold tracking-wide text-violet-300">NEW</span>;
  }
  if (entry.rankDelta === null) return <span className="text-slate-600 text-[11px]">—</span>;
  if (entry.rankDelta > 0) {
    return (
      <span
        className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-400 tabular-nums"
        title={`Moved up from #${entry.previousRank}`}
      >
        <ArrowUp className="w-3 h-3" aria-hidden="true" />
        {entry.rankDelta}
      </span>
    );
  }
  if (entry.rankDelta < 0) {
    return (
      <span
        className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-rose-400 tabular-nums"
        title={`Moved down from #${entry.previousRank}`}
      >
        <ArrowDown className="w-3 h-3" aria-hidden="true" />
        {Math.abs(entry.rankDelta)}
      </span>
    );
  }
  return (
    <span className="text-[11px] text-slate-500 tabular-nums" title="No change from previous snapshot">
      0
    </span>
  );
}

function PodiumCard({
  entry,
  position,
  reducedMotion,
  onSelect,
}: {
  entry: AiHuntLeaderboardEntry;
  position: 1 | 2 | 3;
  reducedMotion: boolean;
  onSelect: (modelKey: string) => void;
}) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const handleMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-ny * 7).toFixed(2)),
      ry: Number((nx * 9).toFixed(2)),
    });
  };

  const handleLeave = () => setTilt({ rx: 0, ry: 0 });

  const accentBorder =
    position === 1
      ? 'border-amber-300/45 hover:border-amber-300/75'
      : position === 2
      ? 'border-slate-300/35 hover:border-slate-200/60'
      : 'border-amber-600/40 hover:border-amber-500/70';

  const medalColor =
    position === 1
      ? 'text-amber-300'
      : position === 2
      ? 'text-slate-200'
      : 'text-amber-500';

  const pedestalClass =
    position === 1
      ? 'rankings-podium-pedestal-1 min-h-[76px] md:min-h-[104px]'
      : position === 2
      ? 'rankings-podium-pedestal-2 min-h-[54px] md:min-h-[72px]'
      : 'rankings-podium-pedestal-3 min-h-[44px] md:min-h-[54px]';

  const orderClass =
    position === 1
      ? 'order-1 md:order-2 rankings-podium-col-1'
      : position === 2
      ? 'order-2 md:order-1 rankings-podium-col-2'
      : 'order-3 md:order-3 rankings-podium-col-3';

  return (
    <div
      className={`rankings-podium-col ${orderClass} flex flex-col justify-end ${
        position === 1 ? 'md:-translate-y-2' : ''
      }`}
    >
      <button
        type="button"
        onClick={() => onSelect(entry.modelKey)}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        style={
          reducedMotion
            ? undefined
            : {
                transform: `perspective(1000px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
              }
        }
        className={`rankings-tilt-card group w-full text-left rounded-t-2xl border border-b-0 bg-[#121024]/95 p-4 sm:p-5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${accentBorder}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ProviderMark provider={entry.provider} size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className={`font-display font-bold text-sm tabular-nums ${medalColor}`}>
                  #{position}
                </span>
                <span className="text-[11px] text-slate-400 truncate">
                  {entry.providerLabel}
                </span>
              </div>
              <h3 className="font-display font-bold text-white text-sm sm:text-base leading-tight truncate mt-0.5">
                {entry.displayName}
              </h3>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="font-display font-bold text-2xl sm:text-3xl leading-none text-white tabular-nums">
              {entry.overallScore !== null ? entry.overallScore.toFixed(1) : '—'}
            </div>
            <div className="text-[10px] font-medium mt-1 text-slate-400">
              {entry.rankingSource === 'benchmarked' ? 'Verified score' : 'Provisional'}
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-500 font-mono truncate mt-2.5" title={entry.modelId}>
          {entry.modelId}
        </p>

        <div className="mt-3.5 pt-3 border-t border-white/[0.07] grid grid-cols-3 gap-2 text-[11px]">
          <div>
            <div className="text-slate-500">Speed</div>
            <div className="text-slate-200 font-medium tabular-nums mt-0.5">
              {entry.latencyMs !== null ? formatLatency(entry.latencyMs) : 'Unmeasured'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Cost</div>
            <div
              className={`font-medium tabular-nums mt-0.5 ${
                entry.isFree === true ? 'text-emerald-300' : 'text-slate-200'
              }`}
            >
              {formatCostCell(entry)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Status</div>
            <div className={`font-medium mt-0.5 truncate ${STATUS_TEXT_CLASS[entry.lifecycleStatus]}`}>
              {STATUS_LABELS[entry.lifecycleStatus]}
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="truncate">
            {entry.contextLength ? `${formatContext(entry.contextLength)} ctx` : entry.comparableGroup}
            {entry.reliabilityScore !== null ? ` · ${entry.reliabilityScore}% rel` : ''}
          </span>
          <RankMovement entry={entry} />
        </div>
      </button>

      {/* 3D Metallic/Glass Pedestal Base */}
      <div
        className={`rounded-b-xl border border-t-0 ${accentBorder} ${pedestalClass} px-4 py-2.5 flex items-center justify-between`}
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          {position === 1 ? (
            <Trophy className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
          ) : (
            <Award className={`w-4 h-4 ${medalColor} shrink-0`} aria-hidden="true" />
          )}
          <span className={medalColor}>
            {position === 1 ? 'Rank #1 Leader' : position === 2 ? 'Runner-Up' : 'Third Place'}
          </span>
        </div>
        <span className="text-[11px] text-slate-400 tabular-nums">
          {entry.sampleCount > 0 ? `${entry.sampleCount} runs` : 'Unbenchmarked'}
        </span>
      </div>
    </div>
  );
}

export function AiRankingsPage({ onBackHome, onOpenAiHunt }: AiRankingsPageProps) {
  const [category, setCategory] = useState<AiHuntRankingCategory>('global');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [providerFilter, setProviderFilter] = useState<AiHuntProvider | ''>('');
  const [pricingFilter, setPricingFilter] = useState<'all' | 'free' | 'paid' | 'unknown'>('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'approved' | 'benchmarked' | 'verified' | 'accessible' | 'discovered' | 'deprecated' | 'failed'
  >('all');
  const [includeDeprecated, setIncludeDeprecated] = useState(false);
  const [includeAliases, setIncludeAliases] = useState(false);
  const [sortBy, setSortBy] = useState<AiHuntLeaderboardSortField>('rank');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [data, setData] = useState<AiHuntLeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [snapBusy, setSnapBusy] = useState(false);
  const [snapFeedback, setSnapFeedback] = useState<string | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  const tableRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQ(searchInput.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const fetchLeaderboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await aiHuntApi.getLeaderboard({
        category,
        q: debouncedQ,
        provider: providerFilter,
        pricing: pricingFilter,
        status: statusFilter,
        includeDeprecated,
        includeAliases,
        sortBy,
        sortDir,
        page,
        pageSize,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load AI Rankings.');
    } finally {
      setLoading(false);
    }
  }, [
    category,
    debouncedQ,
    providerFilter,
    pricingFilter,
    statusFilter,
    includeDeprecated,
    includeAliases,
    sortBy,
    sortDir,
    page,
    pageSize,
  ]);

  useEffect(() => {
    void fetchLeaderboard();
  }, [fetchLeaderboard]);

  const handleCategoryChange = (next: AiHuntRankingCategory) => {
    if (next === category) return;
    setCategory(next);
    setPage(1);
    setExpandedKey(null);
  };

  const handleSort = (field: AiHuntLeaderboardSortField) => {
    if (sortBy === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'rank' || field === 'cost' || field === 'name' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const handleCaptureSnapshot = async () => {
    setSnapBusy(true);
    setSnapFeedback(null);
    try {
      await aiHuntApi.captureLeaderboardSnapshot('Snapshot saved from AI Rankings');
      setSnapFeedback('Snapshot saved');
      await fetchLeaderboard();
      window.setTimeout(() => setSnapFeedback(null), 2600);
    } catch (err) {
      setSnapFeedback(err instanceof Error ? err.message : 'Snapshot failed');
    } finally {
      setSnapBusy(false);
    }
  };

  const handlePodiumSelect = (modelKey: string) => {
    setExpandedKey(modelKey);
    const rowEl = tableRef.current?.querySelector(`[data-model-row="${CSS.escape(modelKey)}"]`);
    if (rowEl) {
      rowEl.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
    } else {
      tableRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedQ('');
    setProviderFilter('');
    setPricingFilter('all');
    setStatusFilter('all');
    setIncludeDeprecated(false);
    setIncludeAliases(false);
    setSortBy('rank');
    setSortDir('asc');
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    debouncedQ ||
      providerFilter ||
      pricingFilter !== 'all' ||
      statusFilter !== 'all' ||
      includeDeprecated ||
      includeAliases
  );

  const rangeStart = data && data.total > 0 ? (data.page - 1) * data.pageSize + 1 : 0;
  const rangeEnd = data ? Math.min(data.total, data.page * data.pageSize) : 0;

  const pageNumbers = useMemo(() => {
    if (!data) return [];
    const total = data.totalPages;
    const current = data.page;
    const out: number[] = [];
    const start = Math.max(1, current - 2);
    const end = Math.min(total, current + 2);
    for (let i = start; i <= end; i++) out.push(i);
    return out;
  }, [data]);

  const sortIndicator = (field: AiHuntLeaderboardSortField) => {
    if (sortBy !== field) return <ArrowUpDown className="w-3 h-3 text-slate-600" aria-hidden="true" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-violet-300" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3 h-3 text-violet-300" aria-hidden="true" />
    );
  };

  return (
    <div className="rankings-page-enter min-h-full bg-[#090812] text-slate-100 overflow-x-clip">
      <div className="relative max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-24 md:pb-8 space-y-6">
        {/* Soft Ambient Depth Backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-full max-w-[780px] h-[260px] rounded-full bg-violet-700/14 blur-[120px]"
        />

        {/* Header */}
        <header className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-violet-300 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Home</span>
            </button>

            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400/25 via-violet-500/25 to-purple-700/35 border border-amber-300/30 flex items-center justify-center shrink-0">
                <Trophy className="w-5 h-5 text-amber-300" aria-hidden="true" />
              </span>
              <div>
                <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight text-white">
                  AI Rankings
                </h1>
                <p className="text-xs sm:text-sm text-slate-400">
                  Live leaderboard of every AI model discovered by AI Hunt across all providers.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCaptureSnapshot()}
              disabled={snapBusy || loading}
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Camera className="w-3.5 h-3.5 text-violet-300" aria-hidden="true" />
              <span>{snapBusy ? 'Saving...' : snapFeedback || 'Save Snapshot'}</span>
            </button>

            <button
              type="button"
              onClick={() => setSnapshotsOpen((v) => !v)}
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5 text-slate-300" aria-hidden="true" />
              <span className="tabular-nums">History ({data?.snapshotsCount ?? 0})</span>
            </button>

            <button
              type="button"
              onClick={() => void fetchLeaderboard()}
              disabled={loading}
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50"
              aria-label="Refresh leaderboard"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={onOpenAiHunt}
              className="ui-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            >
              <Brain className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Open AI Hunt</span>
            </button>
          </div>
        </header>

        {/* Compact Inventory Summary Strip (Hairline Dividers, Tabular Numerals) */}
        <section
          aria-label="Model Inventory Summary"
          className="relative z-10 rounded-2xl border border-[#242040] bg-[#121024]/85 px-4 sm:px-5 py-3.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-y-3 gap-x-4"
        >
          <div>
            <div className="text-[11px] text-slate-400">Discovered</div>
            <div className="font-display font-bold text-lg text-white tabular-nums mt-0.5">
              {data ? data.totalAllDiscovered : '—'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Accessible</div>
            <div className="font-display font-bold text-lg text-slate-100 tabular-nums mt-0.5">
              {data ? data.statusCounts.accessible ?? 0 : '—'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Verified</div>
            <div className="font-display font-bold text-lg text-violet-300 tabular-nums mt-0.5">
              {data ? data.statusCounts.verified ?? 0 : '—'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Benchmarked</div>
            <div className="font-display font-bold text-lg text-sky-300 tabular-nums mt-0.5">
              {data ? data.statusCounts.benchmarked ?? 0 : '—'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Approved</div>
            <div className="font-display font-bold text-lg text-emerald-300 tabular-nums mt-0.5">
              {data ? data.statusCounts.approved ?? 0 : '—'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Free Models</div>
            <div className="font-display font-bold text-lg text-emerald-200 tabular-nums mt-0.5">
              {data ? data.pricingCounts.free : '—'}
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <div className="text-[11px] text-slate-400">Last Discovery</div>
            <div className="text-xs font-medium text-slate-200 mt-1.5 truncate">
              {data ? formatRelativeTime(data.lastDiscoveryAt) : '—'}
            </div>
          </div>
        </section>

        {/* Collapsible Historical Snapshots Drawer */}
        {snapshotsOpen && (
          <section className="relative z-10 rounded-2xl border border-[#2C2750] bg-[#121024]/95 p-4 animate-ui-enter space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display font-semibold text-sm text-white">
                  Ranking Snapshots History
                </h2>
                <p className="text-[11px] text-slate-400">
                  Rank movement arrows compare against persisted snapshots captured after discovery scans, benchmarks, or manual saves.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSnapshotsOpen(false)}
                className="text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            {data && data.recentSnapshots.length > 0 ? (
              <div className="divide-y divide-white/[0.06] text-xs">
                {data.recentSnapshots.map((s) => (
                  <div key={s.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-200 font-medium">{s.reason}</span>
                    <span className="text-slate-400 tabular-nums">
                      {s.totalModels} models · {formatShortDate(s.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-2">
                No historical snapshots saved yet. Click Save Snapshot above or run a discovery scan in AI Hunt to start tracking rank movement.
              </p>
            )}
          </section>
        )}

        {/* Category Tabs */}
        <nav
          aria-label="Ranking Categories"
          className="relative z-10 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
        >
          {(data?.categories || []).map((cat) => {
            const active = category === cat.id;
            const count = data?.categoryCounts[cat.id] ?? 0;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategoryChange(cat.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 border transition-all cursor-pointer tabular-nums ${
                  active
                    ? 'bg-gradient-to-r from-violet-600/90 to-purple-600/90 text-white border-violet-400/50 shadow-[0_6px_18px_-6px_rgba(124,58,237,0.75)]'
                    : 'bg-[#121024]/80 text-slate-300 border-[#242040] hover:border-violet-400/40 hover:text-white'
                }`}
              >
                <span>{cat.shortLabel}</span>
                <span className={`text-[10px] ${active ? 'text-violet-100' : 'text-slate-500'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Error State */}
        {error && (
          <div className="relative z-10 rounded-2xl border border-rose-500/35 bg-rose-950/25 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchLeaderboard()}
              className="ui-btn-secondary px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && !data && !error && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <div className="h-52 rounded-2xl bg-[#121024] border border-[#242040] animate-pulse md:order-1" />
              <div className="h-64 rounded-2xl bg-[#16132b] border border-[#2C2750] animate-pulse md:order-2" />
              <div className="h-44 rounded-2xl bg-[#121024] border border-[#242040] animate-pulse md:order-3" />
            </div>
            <div className="h-80 rounded-2xl bg-[#121024] border border-[#242040] animate-pulse" />
          </div>
        )}

        {/* Main Content */}
        {data && (
          <>
            {/* Active Category Description & Comparability Notice */}
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400 border-b border-white/[0.06] pb-3">
              <div className="space-y-0.5">
                <span className="text-slate-200 font-semibold">{data.categoryMeta.label}</span>
                <span className="mx-2 text-slate-600">·</span>
                <span>{data.categoryMeta.description}</span>
              </div>
              <div className="shrink-0 text-[11px]">
                {data.hasBenchmarkedModels ? (
                  <span className="text-sky-300 font-medium">
                    Verified benchmarks active
                  </span>
                ) : (
                  <span className="text-amber-300/90 font-medium">
                    Provisional ranking (no benchmarks run in this category yet)
                  </span>
                )}
              </div>
            </div>

            {data.comparabilityNotice && (
              <div className="relative z-10 rounded-xl border border-violet-500/25 bg-violet-950/20 px-4 py-2.5 text-xs text-violet-200/90">
                {data.comparabilityNotice}
              </div>
            )}

            {/* 3D Animated Top 3 Podium */}
            {data.podium.length > 0 && (
              <section key={`podium-${category}`} aria-label="Top Ranked Models" className="relative z-10 rankings-stage pt-2">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-5 items-end">
                  {data.podium.map((entry, idx) => (
                    <PodiumCard
                      key={entry.modelKey}
                      entry={entry}
                      position={(idx + 1) as 1 | 2 | 3}
                      reducedMotion={reducedMotion}
                      onSelect={handlePodiumSelect}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Filter & Sort Toolbar */}
            <section
              ref={tableRef}
              aria-label="Complete Model Rankings"
              className="relative z-10 rounded-2xl border border-[#242040] bg-[#121024]/90 overflow-hidden"
            >
              <div className="p-3.5 sm:p-4 border-b border-white/[0.06] space-y-3">
                <div className="flex flex-col lg:flex-row gap-2.5">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search
                      className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="Search models, IDs, providers, capabilities..."
                      aria-label="Search models"
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0D0B1C] border border-[#2A2648] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-400/70"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter by provider"
                      value={providerFilter}
                      onChange={(e) => {
                        setProviderFilter(e.target.value as AiHuntProvider | '');
                        setPage(1);
                      }}
                      className="px-3 py-2 rounded-xl bg-[#0D0B1C] border border-[#2A2648] text-xs text-slate-200 focus:outline-none focus:border-violet-400/70 cursor-pointer"
                    >
                      <option value="">All Providers</option>
                      {Object.entries(data.providerCounts)
                        .sort((a, b) => b[1] - a[1])
                        .map(([prov, cnt]) => (
                          <option key={prov} value={prov}>
                            {prov} ({cnt})
                          </option>
                        ))}
                    </select>

                    <select
                      aria-label="Filter by pricing"
                      value={pricingFilter}
                      onChange={(e) => {
                        setPricingFilter(e.target.value as typeof pricingFilter);
                        setPage(1);
                      }}
                      className="px-3 py-2 rounded-xl bg-[#0D0B1C] border border-[#2A2648] text-xs text-slate-200 focus:outline-none focus:border-violet-400/70 cursor-pointer"
                    >
                      <option value="all">All Pricing</option>
                      <option value="free">Free ({data.pricingCounts.free})</option>
                      <option value="paid">Paid ({data.pricingCounts.paid})</option>
                      <option value="unknown">Unpriced ({data.pricingCounts.unknown})</option>
                    </select>

                    <select
                      aria-label="Filter by status"
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value as typeof statusFilter);
                        setPage(1);
                      }}
                      className="px-3 py-2 rounded-xl bg-[#0D0B1C] border border-[#2A2648] text-xs text-slate-200 focus:outline-none focus:border-violet-400/70 cursor-pointer"
                    >
                      <option value="all">All Status</option>
                      <option value="approved">Approved</option>
                      <option value="benchmarked">Benchmarked</option>
                      <option value="verified">Verified</option>
                      <option value="accessible">Accessible</option>
                      <option value="discovered">Discovered</option>
                      <option value="failed">Failed</option>
                      <option value="deprecated">Deprecated</option>
                    </select>

                    <select
                      aria-label="Sort by"
                      value={sortBy}
                      onChange={(e) => {
                        const next = e.target.value as AiHuntLeaderboardSortField;
                        setSortBy(next);
                        setSortDir(next === 'rank' || next === 'cost' || next === 'name' ? 'asc' : 'desc');
                        setPage(1);
                      }}
                      className="px-3 py-2 rounded-xl bg-[#0D0B1C] border border-[#2A2648] text-xs text-slate-200 focus:outline-none focus:border-violet-400/70 cursor-pointer"
                    >
                      <option value="rank">Sort: Rank</option>
                      <option value="score">Sort: Overall Score</option>
                      <option value="quality">Sort: Quality</option>
                      <option value="speed">Sort: Speed</option>
                      <option value="cost">Sort: Cost</option>
                      <option value="reliability">Sort: Reliability</option>
                      <option value="name">Sort: Name</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                      title={sortDir === 'asc' ? 'Ascending (click for descending)' : 'Descending (click for ascending)'}
                      aria-label={`Sort direction ${sortDir}`}
                      className="px-2.5 py-2 rounded-xl bg-[#0D0B1C] border border-[#2A2648] text-xs text-slate-200 hover:border-violet-400/60 cursor-pointer inline-flex items-center gap-1"
                    >
                      {sortDir === 'asc' ? (
                        <ArrowUp className="w-3.5 h-3.5 text-violet-300" aria-hidden="true" />
                      ) : (
                        <ArrowDown className="w-3.5 h-3.5 text-violet-300" aria-hidden="true" />
                      )}
                      <span className="uppercase text-[11px]">{sortDir}</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeAliases}
                        onChange={(e) => {
                          setIncludeAliases(e.target.checked);
                          setPage(1);
                        }}
                        className="accent-violet-500 rounded [color-scheme:dark]"
                      />
                      <span>Include mirror aliases</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeDeprecated}
                        onChange={(e) => {
                          setIncludeDeprecated(e.target.checked);
                          setPage(1);
                        }}
                        className="accent-violet-500 rounded [color-scheme:dark]"
                      />
                      <span>Include deprecated</span>
                    </label>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={clearFilters}
                        className="text-violet-300 hover:text-violet-200 font-medium cursor-pointer"
                      >
                        Reset filters
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-3 tabular-nums">
                    <span>
                      Showing {rangeStart}–{rangeEnd} of {data.total}
                    </span>
                    <select
                      aria-label="Rows per page"
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setPage(1);
                      }}
                      className="px-2 py-1 rounded-lg bg-[#0D0B1C] border border-[#2A2648] text-[11px] text-slate-200 cursor-pointer"
                    >
                      <option value={25}>25 / page</option>
                      <option value={50}>50 / page</option>
                      <option value={100}>100 / page</option>
                      <option value={200}>200 / page</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Table */}
              {data.items.length === 0 ? (
                <div className="py-14 px-6 text-center space-y-2">
                  <p className="font-display font-semibold text-base text-slate-200">
                    No models match this view
                  </p>
                  <p className="text-xs text-slate-400">
                    {hasActiveFilters
                      ? 'Try clearing search or filter constraints to see all discovered models.'
                      : 'Run a discovery scan inside AI Hunt to populate models for this category.'}
                  </p>
                  {hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="mt-2 ui-btn-secondary px-3.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer"
                    >
                      Clear Filters
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenAiHunt}
                      className="mt-2 ui-btn-primary px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      Go to AI Hunt
                    </button>
                  )}
                </div>
              ) : (
                <div key={`tbl-${category}-${page}-${sortBy}-${sortDir}`} className="rankings-row-enter overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[820px]">
                    <thead>
                      <tr className="border-b border-white/[0.06] text-[11px] font-semibold text-slate-400 uppercase tracking-wider bg-[#0F0D1E]/70">
                        <th className="py-3 pl-4 pr-2 w-20">
                          <button
                            type="button"
                            onClick={() => handleSort('rank')}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                          >
                            <span>Rank</span>
                            {sortIndicator('rank')}
                          </button>
                        </th>
                        <th className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => handleSort('name')}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                          >
                            <span>Model</span>
                            {sortIndicator('name')}
                          </button>
                        </th>
                        <th className="py-3 px-3">Provider</th>
                        <th className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleSort('score')}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer ml-auto"
                          >
                            <span>Score</span>
                            {sortIndicator('score')}
                          </button>
                        </th>
                        <th className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleSort('quality')}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer ml-auto"
                          >
                            <span>Quality</span>
                            {sortIndicator('quality')}
                          </button>
                        </th>
                        <th className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleSort('speed')}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer ml-auto"
                          >
                            <span>Speed</span>
                            {sortIndicator('speed')}
                          </button>
                        </th>
                        <th className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleSort('cost')}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer ml-auto"
                          >
                            <span>Cost</span>
                            {sortIndicator('cost')}
                          </button>
                        </th>
                        <th className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleSort('reliability')}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer ml-auto"
                          >
                            <span>Rel.</span>
                            {sortIndicator('reliability')}
                          </button>
                        </th>
                        <th className="py-3 pl-3 pr-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] text-xs">
                      {data.items.map((entry) => {
                        const expanded = expandedKey === entry.modelKey;
                        return (
                          <React.Fragment key={entry.modelKey}>
                            <tr
                              data-model-row={entry.modelKey}
                              onClick={() => setExpandedKey(expanded ? null : entry.modelKey)}
                              className={`cursor-pointer transition-colors ${
                                expanded
                                  ? 'bg-violet-600/[0.11]'
                                  : 'hover:bg-white/[0.03]'
                              }`}
                            >
                              <td className="py-3 pl-4 pr-2 align-middle">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`font-display font-bold tabular-nums w-7 ${
                                      entry.rank === 1
                                        ? 'text-amber-300'
                                        : entry.rank === 2
                                        ? 'text-slate-200'
                                        : entry.rank === 3
                                        ? 'text-amber-500'
                                        : entry.rank !== null
                                        ? 'text-slate-300'
                                        : 'text-slate-600 font-normal'
                                    }`}
                                  >
                                    {entry.rank !== null ? `#${entry.rank}` : '—'}
                                  </span>
                                  <RankMovement entry={entry} />
                                </div>
                              </td>

                              <td className="py-3 px-3 align-middle max-w-[300px]">
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-semibold text-white truncate">
                                        {entry.displayName}
                                      </span>
                                      {entry.isChampion && (
                                        <span className="text-[10px] font-semibold text-amber-300 shrink-0">
                                          · Champ
                                        </span>
                                      )}
                                      {entry.isManualOverride && (
                                        <span className="text-[10px] font-semibold text-violet-300 shrink-0">
                                          · Pinned
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                                      <span className="font-mono">{entry.modelId}</span>
                                      {entry.capabilitiesSummary.length > 0 && (
                                        <span> · {entry.capabilitiesSummary.slice(0, 3).join(' · ')}</span>
                                      )}
                                    </div>
                                  </div>
                                  {expanded ? (
                                    <ChevronUp className="w-3.5 h-3.5 text-slate-500 shrink-0 ml-auto" aria-hidden="true" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5 text-slate-600 shrink-0 ml-auto" aria-hidden="true" />
                                  )}
                                </div>
                              </td>

                              <td className="py-3 px-3 align-middle">
                                <div className="flex items-center gap-2 whitespace-nowrap">
                                  <ProviderMark provider={entry.provider} />
                                  <span className="text-slate-300">{entry.providerLabel}</span>
                                </div>
                              </td>

                              <td className="py-3 px-3 align-middle text-right tabular-nums">
                                {entry.overallScore !== null ? (
                                  <div>
                                    <span className="font-display font-bold text-sm text-white">
                                      {entry.overallScore.toFixed(1)}
                                    </span>
                                    <div className="text-[10px] text-slate-500">
                                      {entry.rankingSource === 'benchmarked' ? 'Verified' : 'Provisional'}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-slate-600 text-[11px]">N/A</span>
                                )}
                              </td>

                              <td className="py-3 px-3 align-middle text-right tabular-nums">
                                {entry.qualityScore !== null ? (
                                  <span className="text-sky-300 font-medium">{entry.qualityScore.toFixed(1)}</span>
                                ) : entry.provisionalQualityScore !== null ? (
                                  <span className="text-slate-400" title="Provisional capability estimate (not yet benchmarked)">
                                    ~{entry.provisionalQualityScore}
                                  </span>
                                ) : (
                                  <span className="text-slate-600">—</span>
                                )}
                              </td>

                              <td className="py-3 px-3 align-middle text-right tabular-nums text-slate-300">
                                {entry.latencyMs !== null ? (
                                  formatLatency(entry.latencyMs)
                                ) : (
                                  <span className="text-slate-600">Unmeasured</span>
                                )}
                              </td>

                              <td className="py-3 px-3 align-middle text-right tabular-nums">
                                <span
                                  className={
                                    entry.isFree === true
                                      ? 'text-emerald-300 font-medium'
                                      : entry.isFree === false
                                      ? 'text-slate-200'
                                      : 'text-slate-500'
                                  }
                                >
                                  {formatCostCell(entry)}
                                </span>
                              </td>

                              <td className="py-3 px-3 align-middle text-right tabular-nums">
                                {entry.reliabilityScore !== null ? (
                                  <span
                                    className={
                                      entry.reliabilityScore >= 95
                                        ? 'text-emerald-300'
                                        : entry.reliabilityScore >= 80
                                        ? 'text-amber-300'
                                        : 'text-rose-400'
                                    }
                                  >
                                    {entry.reliabilityScore}%
                                  </span>
                                ) : (
                                  <span className="text-slate-600">—</span>
                                )}
                              </td>

                              <td className="py-3 pl-3 pr-4 align-middle whitespace-nowrap">
                                <div className={`font-medium ${STATUS_TEXT_CLASS[entry.lifecycleStatus]}`}>
                                  {STATUS_LABELS[entry.lifecycleStatus]}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {entry.accessibleWithKey ? 'API key ready' : 'No key'}
                                </div>
                              </td>
                            </tr>

                            {expanded && (
                              <tr className="bg-[#0E0C1D]/90">
                                <td colSpan={9} className="px-4 sm:px-6 py-4 text-xs">
                                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="md:col-span-2 space-y-2">
                                      <p className="text-slate-300 leading-relaxed">
                                        {entry.description || 'No description provided by the provider catalog.'}
                                      </p>
                                      <div className="text-[11px] text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                                        <span>Group: {entry.comparableGroup}</span>
                                        <span>· Context: {formatContext(entry.contextLength)}</span>
                                        <span>· Confidence: {Math.round(entry.researchConfidence * 100)}%</span>
                                        <span>· Samples: {entry.sampleCount}</span>
                                        {entry.releaseDate && <span>· Released: {entry.releaseDate}</span>}
                                      </div>
                                      {entry.championTasks.length > 0 && (
                                        <div className="text-[11px] text-amber-300">
                                          Active champion for: {entry.championTasks.join(', ')}
                                        </div>
                                      )}
                                      {entry.isAliasOrDuplicateOf && (
                                        <div className="text-[11px] text-slate-400">
                                          Mirror alias of: <span className="font-mono">{entry.isAliasOrDuplicateOf}</span>
                                        </div>
                                      )}
                                    </div>
                                    <div className="space-y-1.5 text-[11px] text-slate-400 md:border-l md:border-white/[0.06] md:pl-4">
                                      <div className="flex justify-between">
                                        <span>Input price / 1M</span>
                                        <span className="text-slate-200 tabular-nums">
                                          {entry.promptPricePerMillionUsd !== null
                                            ? `$${entry.promptPricePerMillionUsd.toFixed(3)}`
                                            : '—'}
                                        </span>
                                      </div>
                                      <div className="flex justify-between">
                                        <span>Output price / 1M</span>
                                        <span className="text-slate-200 tabular-nums">
                                          {entry.completionPricePerMillionUsd !== null
                                            ? `$${entry.completionPricePerMillionUsd.toFixed(3)}`
                                            : '—'}
                                        </span>
                                      </div>
                                      <div className="flex justify-between">
                                        <span>Discovered</span>
                                        <span className="text-slate-200">{formatShortDate(entry.discoveredAt)}</span>
                                      </div>
                                      <div className="flex justify-between">
                                        <span>Last verified</span>
                                        <span className="text-slate-200">{formatShortDate(entry.lastVerifiedAt)}</span>
                                      </div>
                                      <div className="flex justify-between">
                                        <span>Last benchmarked</span>
                                        <span className="text-slate-200">{formatShortDate(entry.lastBenchmarkedAt)}</span>
                                      </div>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Pagination Footer */}
              {data.totalPages > 1 && (
                <div className="px-4 py-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400 bg-[#0F0D1E]/50">
                  <span className="tabular-nums">
                    Page {data.page} of {data.totalPages} · {data.total} models
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={data.page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#2A2648] bg-[#0D0B1C] text-slate-200 hover:border-violet-400/60 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Prev</span>
                    </button>

                    {pageNumbers.map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setPage(num)}
                        className={`min-w-[32px] px-2 py-1.5 rounded-lg border tabular-nums cursor-pointer transition-colors ${
                          num === data.page
                            ? 'bg-violet-600 text-white border-violet-400/60 font-semibold'
                            : 'bg-[#0D0B1C] border-[#2A2648] text-slate-300 hover:border-violet-400/50'
                        }`}
                      >
                        {num}
                      </button>
                    ))}

                    <button
                      type="button"
                      disabled={data.page >= data.totalPages}
                      onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#2A2648] bg-[#0D0B1C] text-slate-200 hover:border-violet-400/60 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
