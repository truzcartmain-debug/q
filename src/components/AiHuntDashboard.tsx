import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Award,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  FlaskConical,
  GitBranch,
  History,
  Loader2,
  Pause,
  Play,
  Radar,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trophy,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  aiHuntApi,
  type AiHuntBenchmarkRun,
  type AiHuntEvolutionEvent,
  type AiHuntExecutionReport,
  type AiHuntModelRecord,
  type AiHuntOverviewResponse,
  type AiHuntProvider,
  type AiHuntPromotionMode,
  type AiHuntRankingEntry,
  type AiHuntSelectionPolicy,
  type AiHuntSettings,
  type AiHuntTaskAssignment,
} from '../lib/aiHuntApi';

type SectionId =
  | 'overview'
  | 'executions'
  | 'research'
  | 'rankings'
  | 'benchmarks'
  | 'memory'
  | 'evolution'
  | 'settings';

const SECTIONS: Array<{ id: SectionId; label: string; icon: typeof Activity }> = [
  { id: 'overview', label: 'Overview', icon: Radar },
  { id: 'executions', label: 'Execution History', icon: History },
  { id: 'research', label: 'Model Research', icon: Search },
  { id: 'rankings', label: 'Model Rankings', icon: Trophy },
  { id: 'benchmarks', label: 'Benchmark Center', icon: FlaskConical },
  { id: 'memory', label: 'Learning Memory', icon: Database },
  { id: 'evolution', label: 'Model Evolution', icon: GitBranch },
  { id: 'settings', label: 'Settings', icon: Settings2 },
];

const POLICY_OPTIONS: Array<{ value: AiHuntSelectionPolicy; label: string }> = [
  { value: 'resilient_auto', label: 'Resilient Auto' },
  { value: 'best_quality', label: 'Best Quality' },
  { value: 'best_value', label: 'Best Value' },
  { value: 'cheapest_compatible', label: 'Cheapest Compatible' },
  { value: 'fastest_compatible', label: 'Fastest Compatible' },
  { value: 'free_only', label: 'Free Only (Strict)' },
  { value: 'best_multimodal', label: 'Best Multimodal' },
  { value: 'manual', label: 'Manual Selection' },
];

const VIDEO_CATEGORIES = [
  'gaming',
  'podcast',
  'interview',
  'vlog',
  'educational',
  'documentary',
  'commentary',
  'meme',
  'reaction',
  'product',
  'mixed',
];

function formatTaskLabel(task: string): string {
  return task
    .split('_')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

function statusTone(status: string): string {
  switch (status) {
    case 'approved':
    case 'promoted':
    case 'completed':
    case 'verified':
      return 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10';
    case 'benchmarked':
    case 'accessible':
    case 'shadow_testing':
    case 'canary':
      return 'text-violet-200 border-violet-500/30 bg-violet-500/10';
    case 'failed':
    case 'deprecated':
    case 'rejected':
      return 'text-rose-300 border-rose-500/30 bg-rose-500/10';
    case 'partial':
      return 'text-amber-300 border-amber-500/30 bg-amber-500/10';
    default:
      return 'text-slate-300 border-white/10 bg-white/[0.04]';
  }
}

function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0ms';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)}s`;
}

function formatActualCost(costUsd: number | null, isComplete = true): string {
  if (costUsd === null) return 'Unreported';
  const base = `$${costUsd.toFixed(5)}`;
  return isComplete ? base : `${base} (partial)`;
}

function formatCostSourceLabel(source: AiHuntExecutionReport['tasks'][number]['costSource']): string {
  switch (source) {
    case 'free_verified':
      return 'Verified $0';
    case 'openrouter_catalog':
      return 'OpenRouter catalog';
    case 'provider_reported':
      return 'Provider reported';
    default:
      return 'Unreported';
  }
}

export function AiHuntDashboard() {
  const [section, setSection] = useState<SectionId>('overview');
  const [overview, setOverview] = useState<AiHuntOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Research state
  const [regQuery, setRegQuery] = useState('');
  const [regProvider, setRegProvider] = useState('');
  const [regFreeOnly, setRegFreeOnly] = useState(false);
  const [regItems, setRegItems] = useState<AiHuntModelRecord[]>([]);
  const [regTotal, setRegTotal] = useState(0);
  const [researchEntries, setResearchEntries] = useState<
    Awaited<ReturnType<typeof aiHuntApi.getResearch>>['entries']
  >([]);
  const [extSearchQuery, setExtSearchQuery] = useState('');
  const [extSearchState, setExtSearchState] = useState<
    Awaited<ReturnType<typeof aiHuntApi.searchExternalDocs>> | null
  >(null);
  const [ingestKey, setIngestKey] = useState('');
  const [ingestUrl, setIngestUrl] = useState('');

  // Rankings state
  const [rankTask, setRankTask] = useState('video_analysis');
  const [rankPolicy, setRankPolicy] = useState<AiHuntSelectionPolicy>('resilient_auto');
  const [rankings, setRankings] = useState<AiHuntRankingEntry[]>([]);
  const [recCategory, setRecCategory] = useState('gaming');
  const [recResult, setRecResult] = useState<
    Awaited<ReturnType<typeof aiHuntApi.recommend>> | null
  >(null);

  // Benchmark state
  const [benchData, setBenchData] = useState<
    Awaited<ReturnType<typeof aiHuntApi.getBenchmarks>> | null
  >(null);
  const [benchTask, setBenchTask] = useState('hook_detection');
  const [benchCandidate, setBenchCandidate] = useState('');
  const [benchChampion, setBenchChampion] = useState('');
  const [benchCategory, setBenchCategory] = useState('all');
  const [benchCases, setBenchCases] = useState(2);

  // Memory state
  const [memQuery, setMemQuery] = useState('');
  const [memTask, setMemTask] = useState('');
  const [memData, setMemData] = useState<Awaited<ReturnType<typeof aiHuntApi.getMemory>> | null>(
    null
  );
  const [fbTask, setFbTask] = useState('hook_detection');
  const [fbModelKey, setFbModelKey] = useState('');
  const [fbRating, setFbRating] = useState(4);
  const [fbComment, setFbComment] = useState('');
  const [fbShared, setFbShared] = useState(false);

  // Evolution state
  const [evoAssignments, setEvoAssignments] = useState<AiHuntTaskAssignment[]>([]);
  const [evoHistory, setEvoHistory] = useState<AiHuntEvolutionEvent[]>([]);

  // Execution history state
  const [executions, setExecutions] = useState<AiHuntExecutionReport[]>([]);
  const [execLoading, setExecLoading] = useState(false);
  const [execModeFilter, setExecModeFilter] = useState('');
  const [execStatusFilter, setExecStatusFilter] = useState('');
  const [expandedExecId, setExpandedExecId] = useState<string | null>(null);

  // Settings draft
  const [settingsDraft, setSettingsDraft] = useState<AiHuntSettings | null>(null);

  const showMessage = (kind: 'ok' | 'error', text: string) => {
    setBanner({ kind, text });
  };

  const loadOverview = useCallback(async () => {
    try {
      const data = await aiHuntApi.getOverview();
      setOverview(data);
      setRankPolicy(data.settings.selectionPolicy);
      setSettingsDraft(data.settings);
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Failed to load AI Hunt overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRegistryAndResearch = useCallback(async () => {
    try {
      const params: Record<string, string> = { limit: '50' };
      if (regQuery.trim()) params.q = regQuery.trim();
      if (regProvider) params.provider = regProvider;
      if (regFreeOnly) params.freeOnly = 'true';
      const [reg, res] = await Promise.all([
        aiHuntApi.getRegistry(params),
        aiHuntApi.getResearch(regQuery.trim()),
      ]);
      setRegItems(reg.items);
      setRegTotal(reg.total);
      setResearchEntries(res.entries);
      if (!ingestKey && reg.items.length > 0) {
        setIngestKey(reg.items[0].canonicalKey);
      }
      if (!benchCandidate && reg.items.length > 0) {
        const accessible = reg.items.find((m) => m.accessibleWithKey);
        setBenchCandidate((accessible || reg.items[0]).canonicalKey);
        setFbModelKey((accessible || reg.items[0]).canonicalKey);
      }
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Failed to load model registry.');
    }
  }, [regQuery, regProvider, regFreeOnly, ingestKey, benchCandidate]);

  const loadRankings = useCallback(async () => {
    try {
      const res = await aiHuntApi.getTaskRankings(rankTask, rankPolicy, true);
      setRankings(res.rankings);
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Failed to load rankings.');
    }
  }, [rankTask, rankPolicy]);

  const loadBenchmarks = useCallback(async () => {
    try {
      const res = await aiHuntApi.getBenchmarks();
      setBenchData(res);
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Failed to load benchmarks.');
    }
  }, []);

  const loadMemory = useCallback(async () => {
    try {
      const params: Record<string, string> = { limit: '40' };
      if (memQuery.trim()) params.q = memQuery.trim();
      if (memTask) params.task = memTask;
      const res = await aiHuntApi.getMemory(params);
      setMemData(res);
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Failed to load memory.');
    }
  }, [memQuery, memTask]);

  const loadEvolution = useCallback(async () => {
    try {
      const res = await aiHuntApi.getEvolution();
      setEvoAssignments(res.assignments);
      setEvoHistory(res.history);
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Failed to load evolution history.');
    }
  }, []);

  const loadExecutions = useCallback(async () => {
    setExecLoading(true);
    try {
      const res = await aiHuntApi.getExecutions({
        aiMode: execModeFilter || undefined,
        status: execStatusFilter || undefined,
        limit: 50,
      });
      setExecutions(res.reports);
      setExpandedExecId((prev) =>
        prev && res.reports.some((r) => r.id === prev) ? prev : res.reports[0]?.id ?? null
      );
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Failed to load execution history.');
    } finally {
      setExecLoading(false);
    }
  }, [execModeFilter, execStatusFilter]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (section === 'executions') void loadExecutions();
    if (section === 'research' || section === 'benchmarks') void loadRegistryAndResearch();
    if (section === 'rankings') void loadRankings();
    if (section === 'benchmarks') void loadBenchmarks();
    if (section === 'memory') void loadMemory();
    if (section === 'evolution') void loadEvolution();
  }, [section, loadExecutions, loadRegistryAndResearch, loadRankings, loadBenchmarks, loadMemory, loadEvolution]);

  const handleRunDiscovery = async () => {
    setBusyAction('discover');
    setBanner(null);
    try {
      const res = await aiHuntApi.runDiscovery();
      const total = res.report?.totalDiscovered ?? 0;
      const added = res.report?.totalNew ?? 0;
      showMessage('ok', `Discovery scan finished: ${total} models scanned (${added} new).`);
      await loadOverview();
      if (section === 'research') await loadRegistryAndResearch();
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Discovery failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTogglePause = async () => {
    if (!overview) return;
    setBusyAction('pause');
    try {
      const res = overview.settings.paused
        ? await aiHuntApi.resume()
        : await aiHuntApi.pause();
      setOverview((prev) => (prev ? { ...prev, settings: res.settings } : prev));
      setSettingsDraft(res.settings);
      showMessage('ok', res.settings.paused ? 'AI Hunt paused.' : 'AI Hunt resumed.');
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Failed to update pause state.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyModel = async (canonicalKey: string) => {
    setBusyAction(`verify:${canonicalKey}`);
    try {
      const res = await aiHuntApi.verifyModel(canonicalKey);
      showMessage(res.verified ? 'ok' : 'error', res.reason);
      await loadRegistryAndResearch();
      await loadOverview();
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExternalSearch = async () => {
    if (!extSearchQuery.trim()) return;
    setBusyAction('ext_search');
    try {
      const res = await aiHuntApi.searchExternalDocs(extSearchQuery.trim());
      setExtSearchState(res);
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleIngestUrl = async () => {
    if (!ingestKey || !ingestUrl.trim()) return;
    setBusyAction('ingest');
    try {
      await aiHuntApi.ingestResearchUrl(ingestKey, ingestUrl.trim());
      setIngestUrl('');
      showMessage('ok', 'Research document fetched, sanitized, and stored.');
      await loadRegistryAndResearch();
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Failed to ingest URL.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRecommend = async (useLiveReasoning: boolean) => {
    setBusyAction('recommend');
    try {
      const res = await aiHuntApi.recommend({
        task: rankTask,
        videoCategory: recCategory,
        policy: rankPolicy,
        useLiveReasoning,
      });
      setRecResult(res);
      showMessage(
        'ok',
        res.selectedModel
          ? `Recommended ${res.selectedModel.displayName} via ${res.orchestratorUsed}.`
          : 'No compatible model satisfied the selected constraints.'
      );
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Recommendation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePromote = async (task: string, modelKey: string) => {
    setBusyAction(`promote:${modelKey}`);
    try {
      await aiHuntApi.promote(task, modelKey);
      showMessage('ok', `Promoted ${modelKey} as champion for ${formatTaskLabel(task)}.`);
      await Promise.all([loadRankings(), loadEvolution(), loadOverview()]);
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Promotion failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleOverride = async (task: string, modelKey: string | null) => {
    setBusyAction(`override:${task}:${modelKey || 'clear'}`);
    try {
      await aiHuntApi.setOverride(task, modelKey);
      showMessage(
        'ok',
        modelKey
          ? `Manual override set for ${formatTaskLabel(task)}.`
          : `Cleared manual override for ${formatTaskLabel(task)}.`
      );
      await Promise.all([loadRankings(), loadEvolution(), loadOverview()]);
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Failed to update override.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRollback = async (task: string) => {
    setBusyAction(`rollback:${task}`);
    try {
      await aiHuntApi.rollback(task);
      showMessage('ok', `Rolled back ${formatTaskLabel(task)} to previous champion.`);
      await Promise.all([loadEvolution(), loadRankings(), loadOverview()]);
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunBenchmark = async () => {
    if (!benchCandidate) return;
    setBusyAction('benchmark');
    try {
      const res = await aiHuntApi.runBenchmark({
        task: benchTask,
        candidateModelKey: benchCandidate,
        championModelKey: benchChampion || undefined,
        videoCategory: benchCategory,
        maxCases: benchCases,
      });
      showMessage(
        'ok',
        `Benchmark ${res.run.status}: avg quality ${res.run.summary.candidateAvgQuality} (${res.evolution.action}).`
      );
      await Promise.all([loadBenchmarks(), loadOverview()]);
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Benchmark failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleFeedbackSubmit = async () => {
    if (!fbModelKey.trim()) return;
    setBusyAction('feedback');
    try {
      await aiHuntApi.submitFeedback({
        task: fbTask,
        modelKey: fbModelKey.trim(),
        rating: fbRating,
        comment: fbComment.trim(),
        allowSharedAggregatedLearning: fbShared,
      });
      setFbComment('');
      showMessage('ok', 'Feedback saved to persistent learning memory.');
      await loadMemory();
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Failed to save feedback.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSettings = async () => {
    if (!settingsDraft) return;
    setBusyAction('settings');
    try {
      const res = await aiHuntApi.updateSettings(settingsDraft);
      setSettingsDraft(res.settings);
      setOverview((prev) => (prev ? { ...prev, settings: res.settings } : prev));
      showMessage('ok', 'AI Hunt settings saved.');
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setBusyAction(null);
    }
  };

  const toggleEnabledProvider = (provider: AiHuntProvider) => {
    if (!settingsDraft) return;
    const has = settingsDraft.enabledProviders.includes(provider);
    const next = has
      ? settingsDraft.enabledProviders.filter((p) => p !== provider)
      : [...settingsDraft.enabledProviders, provider];
    if (next.length === 0) return;
    setSettingsDraft({ ...settingsDraft, enabledProviders: next });
  };

  if (loading && !overview) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-slate-300 gap-2 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
        <span>Loading AI Hunt Intelligence Engine…</span>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-[#1E1A38] pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 shrink-0 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-700 flex items-center justify-center text-white shadow-[0_6px_18px_-4px_rgba(124,58,237,0.6)]">
              <Brain className="w-5 h-5" />
            </span>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">AI Hunt</h1>
              <p className="text-xs sm:text-sm text-slate-400">
                Continuous model discovery, research, benchmarking, and task-specific routing intelligence
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleTogglePause}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#2C274E] bg-[#141226] hover:bg-[#1E1A38] text-xs font-semibold text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
          >
            {overview?.settings.paused ? (
              <>
                <Play className="w-3.5 h-3.5 text-emerald-400" />
                <span>Resume AI Hunt</span>
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5 text-amber-400" />
                <span>Pause</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleRunDiscovery}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-xs font-semibold text-white shadow-[0_4px_14px_-2px_rgba(124,58,237,0.6)] transition-all cursor-pointer disabled:opacity-50"
          >
            {busyAction === 'discover' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Run Discovery Scan</span>
          </button>
        </div>
      </div>

      {/* Inline feedback banner */}
      {banner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs sm:text-sm ${
            banner.kind === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {banner.kind === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs opacity-75 hover:opacity-100 cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {SECTIONS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                active
                  ? 'border-violet-500/50 bg-violet-600/20 text-white'
                  : 'border-[#1E1A38] bg-[#121024] text-slate-400 hover:text-slate-200 hover:border-[#2C274E]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-violet-300' : 'text-slate-500'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION 1: OVERVIEW */}
      {section === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Discovered', value: overview.counts.discovered, note: 'Registry total' },
              { label: 'Accessible', value: overview.counts.accessible, note: 'API key present' },
              { label: 'Verified', value: overview.counts.verified, note: 'Callable checked' },
              { label: 'Benchmarked', value: overview.counts.benchmarked, note: 'Measured runs' },
              { label: 'Champions', value: overview.activeChampionsCount, note: 'Task leaders' },
              { label: 'Deprecated', value: overview.counts.deprecated, note: 'Excluded auto' },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-4 space-y-1"
              >
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  {stat.label}
                </p>
                <p className="text-2xl font-bold text-white tabular-nums">{stat.value}</p>
                <p className="text-[11px] text-slate-500">{stat.note}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Orchestrator & Provider Coverage */}
            <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Engine &amp; Providers</h2>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                    overview.settings.paused
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  }`}
                >
                  {overview.settings.paused ? 'Paused' : 'Active'}
                </span>
              </div>
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Primary Reasoning</dt>
                  <dd className="font-mono text-violet-200">{overview.settings.primaryReasoningModel}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Fallback Reasoning</dt>
                  <dd className="font-mono text-slate-200">{overview.settings.fallbackReasoningModel}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Active Policy</dt>
                  <dd className="text-slate-200">{formatTaskLabel(overview.settings.selectionPolicy)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Promotion Mode</dt>
                  <dd className="text-slate-200">{formatTaskLabel(overview.settings.promotionMode)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Benchmark Budget Left</dt>
                  <dd className="font-mono text-emerald-300">
                    ${overview.remainingBenchmarkBudgetUsd.toFixed(4)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">External Web Search</dt>
                  <dd className={overview.researchAdapter.externalSearchConfigured ? 'text-emerald-300' : 'text-amber-300'}>
                    {overview.researchAdapter.externalSearchConfigured ? 'Configured' : 'Not configured'}
                  </dd>
                </div>
              </dl>

              <div className="pt-3 border-t border-[#1E1A38] grid grid-cols-2 gap-2">
                {Object.entries(overview.providerKeyStatus).map(([prov, ok]) => {
                  const brandLabel =
                    prov === 'openrouter'
                      ? 'OpenRouter'
                      : prov === 'openai'
                        ? 'OpenAI'
                        : prov === 'gemini'
                          ? 'Gemini'
                          : prov === 'groq'
                            ? 'Groq'
                            : prov;
                  return (
                    <div
                      key={prov}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#0B0918] border border-[#1E1A38] text-xs"
                    >
                      <span className="text-slate-300">{brandLabel}</span>
                      <span className={ok ? 'text-emerald-400 font-medium' : 'text-slate-500'}>
                        {ok ? 'Key set' : 'Missing'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Last Discovery Scan */}
            <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Latest Discovery Coverage</h2>
              {overview.lastDiscoveryReport ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-400">
                    Scanned {overview.lastDiscoveryReport.totalDiscovered} models (
                    {overview.lastDiscoveryReport.totalNew} new,{' '}
                    {overview.lastDiscoveryReport.totalUpdated} updated) on{' '}
                    {new Date(overview.lastDiscoveryReport.completedAt).toLocaleString()}.
                  </p>
                  <div className="space-y-2">
                    {overview.lastDiscoveryReport.providersScanned.map((p) => (
                      <div
                        key={`${p.provider}-${p.source}`}
                        className="rounded-xl border border-[#1E1A38] bg-[#0B0918] p-2.5 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-white capitalize">{p.provider}</span>
                          <span className={p.ok ? 'text-emerald-400' : 'text-rose-400'}>
                            {p.ok ? `${p.modelsFound} models (${p.pagesFetched}p)` : 'Skipped/Error'}
                          </span>
                        </div>
                        {p.error && <p className="text-[11px] text-rose-300/90 break-words">{p.error}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400 leading-relaxed">
                  No live discovery scan has completed yet. Registry currently reflects models seeded
                  from KlipCut&apos;s router and OpenRouter catalogue. Run Discovery Scan to query
                  configured official provider APIs across all pages.
                </p>
              )}
            </div>

            {/* Recent Decisions & Jobs */}
            <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Recent Selection Decisions</h2>
              {overview.recentDecisions.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No recommendations recorded yet. Open Model Rankings to run a task evaluation.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {overview.recentDecisions.slice(0, 6).map((d) => (
                    <div
                      key={d.id}
                      className="rounded-xl border border-[#1E1A38] bg-[#0B0918] p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-violet-200">{formatTaskLabel(d.task)}</span>
                        <span className="text-[10px] text-slate-500">{d.orchestratorModel}</span>
                      </div>
                      <p className="font-mono text-[11px] text-white truncate">
                        {d.selectedModelKey || 'No compatible model'}
                      </p>
                      <p className="text-[11px] text-slate-400 line-clamp-2">{d.rationale}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Recent Execution Reports Summary */}
          <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Saved Execution Reports ({overview.executionReportsCount ?? 0})
                </h2>
                <p className="text-xs text-slate-400">
                  Real session reports tracking models used, fallbacks, token usage, actual cost, and non-AI tools
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSection('executions')}
                className="px-3 py-1.5 rounded-xl border border-violet-500/40 bg-violet-600/20 hover:bg-violet-600/30 text-xs font-semibold text-violet-100 cursor-pointer"
              >
                Open Execution History
              </button>
            </div>
            {(overview.recentExecutions || []).length === 0 ? (
              <p className="text-xs text-slate-400">
                No video-processing execution reports recorded yet. Run a video analysis with AI Hunt (or any mode) to save your first report here.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {overview.recentExecutions.slice(0, 3).map((rep) => (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => {
                      setExpandedExecId(rep.id);
                      setSection('executions');
                    }}
                    className="text-left rounded-xl border border-[#1E1A38] bg-[#0B0918] hover:border-violet-500/40 p-3 text-xs space-y-1.5 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white truncate">{rep.projectTitle || rep.projectId}</span>
                      <span className={`inline-flex px-1.5 py-0.5 rounded border text-[10px] font-semibold capitalize shrink-0 ${statusTone(rep.status)}`}>
                        {rep.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Mode: {formatTaskLabel(rep.aiMode)}</span>
                      <span className="font-mono">{formatDurationMs(rep.totalDurationMs)}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>{rep.totals.totalAiCalls} AI call{rep.totals.totalAiCalls === 1 ? '' : 's'} · {rep.nonAiTools.length} local tool{rep.nonAiTools.length === 1 ? '' : 's'}</span>
                      <span className="font-mono text-emerald-300">
                        {formatActualCost(rep.totals.totalActualCostUsd, rep.totals.costIsComplete)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION: EXECUTION HISTORY */}
      {section === 'executions' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filter executions by AI mode"
                value={execModeFilter}
                onChange={(e) => setExecModeFilter(e.target.value)}
                className="rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-xs text-white"
              >
                <option value="">All AI Modes</option>
                <option value="ai_hunt">AI Hunt</option>
                <option value="normal">AUTO – Best</option>
                <option value="free_only">Free Only</option>
                <option value="pro">Pro Mode</option>
                <option value="resilient">Resilient Auto</option>
                <option value="offline">Offline</option>
              </select>
              <select
                aria-label="Filter executions by status"
                value={execStatusFilter}
                onChange={(e) => setExecStatusFilter(e.target.value)}
                className="rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-xs text-white"
              >
                <option value="">All Statuses</option>
                <option value="completed">Completed</option>
                <option value="partial">Partial</option>
                <option value="failed">Failed</option>
              </select>
              <span className="text-xs text-slate-400">
                {executions.length} report{executions.length === 1 ? '' : 's'}
              </span>
            </div>
            <button
              type="button"
              disabled={execLoading}
              onClick={loadExecutions}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-violet-500/40 bg-violet-600/20 hover:bg-violet-600/30 text-xs font-semibold text-violet-100 cursor-pointer disabled:opacity-50"
            >
              {execLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Refresh Reports</span>
            </button>
          </div>

          {execLoading && executions.length === 0 ? (
            <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-10 flex items-center justify-center gap-2 text-xs text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
              <span>Loading execution history…</span>
            </div>
          ) : executions.length === 0 ? (
            <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-8 text-center space-y-2">
              <History className="w-8 h-8 text-slate-500 mx-auto" />
              <h3 className="text-sm font-semibold text-white">No execution reports yet</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                Every video-processing session permanently records the real AI models used, task rationale, retries, fallbacks, token usage, actual API cost (or Unreported when providers omit cost), and non-AI tools such as FFmpeg and Local Speech DSP.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {executions.map((report) => {
                const isExpanded = expandedExecId === report.id;
                return (
                  <div
                    key={report.id}
                    className="rounded-2xl border border-[#1E1A38] bg-[#121024] overflow-hidden"
                  >
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedExecId(isExpanded ? null : report.id)}
                      className="w-full px-5 py-4 text-left flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 hover:bg-white/[0.02] transition-colors cursor-pointer"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-white truncate">
                            {report.projectTitle || report.projectId}
                          </span>
                          <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-semibold capitalize ${statusTone(report.status)}`}>
                            {report.status}
                          </span>
                          <span className="inline-flex px-2 py-0.5 rounded-md border border-violet-500/30 bg-violet-500/10 text-[10px] font-semibold text-violet-200">
                            {formatTaskLabel(report.aiMode)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                          <span>{new Date(report.completedAt).toLocaleString()}</span>
                          <span>Video: {formatTaskLabel(report.videoMode)}</span>
                          {report.videoDurationSec !== null && (
                            <span>{Math.round(report.videoDurationSec)}s source</span>
                          )}
                          <span>Models: {report.totals.uniqueModelsUsed.length}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs shrink-0">
                        <div className="text-right">
                          <p className="text-[10px] uppercase tracking-wider text-slate-500">Duration</p>
                          <p className="font-mono text-slate-200">{formatDurationMs(report.totalDurationMs)}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] uppercase tracking-wider text-slate-500">Calls</p>
                          <p className="font-mono text-slate-200">
                            {report.totals.totalSucceeded}/{report.totals.totalAiCalls}
                            {report.totals.totalFallbacks > 0 ? ` · ${report.totals.totalFallbacks} fb` : ''}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] uppercase tracking-wider text-slate-500">Tokens</p>
                          <p className="font-mono text-slate-200">
                            {(report.totals.totalInputTokens + report.totals.totalOutputTokens).toLocaleString()}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] uppercase tracking-wider text-slate-500">Actual Cost</p>
                          <p className={`font-mono ${report.totals.totalActualCostUsd === null ? 'text-amber-300' : 'text-emerald-300'}`}>
                            {formatActualCost(report.totals.totalActualCostUsd, report.totals.costIsComplete)}
                          </p>
                        </div>
                        <span className="text-slate-400">
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </span>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-[#1E1A38] bg-[#0B0918] p-5 space-y-5">
                        {/* Session totals grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                          <div className="rounded-xl border border-[#1E1A38] bg-[#121024] p-3">
                            <p className="text-[10px] uppercase text-slate-500">Succeeded</p>
                            <p className="font-mono text-emerald-300 font-semibold">{report.totals.totalSucceeded}</p>
                          </div>
                          <div className="rounded-xl border border-[#1E1A38] bg-[#121024] p-3">
                            <p className="text-[10px] uppercase text-slate-500">Failed</p>
                            <p className="font-mono text-rose-300 font-semibold">{report.totals.totalFailed}</p>
                          </div>
                          <div className="rounded-xl border border-[#1E1A38] bg-[#121024] p-3">
                            <p className="text-[10px] uppercase text-slate-500">Fallbacks</p>
                            <p className="font-mono text-amber-300 font-semibold">{report.totals.totalFallbacks}</p>
                          </div>
                          <div className="rounded-xl border border-[#1E1A38] bg-[#121024] p-3">
                            <p className="text-[10px] uppercase text-slate-500">Retries</p>
                            <p className="font-mono text-slate-200 font-semibold">{report.totals.totalRetries}</p>
                          </div>
                          <div className="rounded-xl border border-[#1E1A38] bg-[#121024] p-3">
                            <p className="text-[10px] uppercase text-slate-500">In / Out Tokens</p>
                            <p className="font-mono text-slate-200 font-semibold">
                              {report.totals.totalInputTokens.toLocaleString()} / {report.totals.totalOutputTokens.toLocaleString()}
                            </p>
                          </div>
                          <div className="rounded-xl border border-[#1E1A38] bg-[#121024] p-3">
                            <p className="text-[10px] uppercase text-slate-500">Learning Updates</p>
                            <p className="font-mono text-violet-300 font-semibold">{report.learningUpdates}</p>
                          </div>
                        </div>

                        {report.error && (
                          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-start gap-2">
                            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span className="break-words">{report.error}</span>
                          </div>
                        )}

                        {report.discoveryNote && (
                          <div className="rounded-xl border border-violet-500/25 bg-violet-500/10 p-3 text-xs text-violet-100">
                            <span className="font-semibold">Discovery Check: </span>
                            {report.discoveryNote}
                          </div>
                        )}

                        {/* Planned Orchestrator Decisions */}
                        {report.orchestratorDecisions.length > 0 && (
                          <div className="space-y-2">
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                              Pre-Execution Model Decisions
                            </h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                              {report.orchestratorDecisions.map((d, idx) => (
                                <div
                                  key={`${report.id}-dec-${idx}`}
                                  className="rounded-xl border border-[#1E1A38] bg-[#121024] p-3 text-xs space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-violet-200">{formatTaskLabel(d.task)}</span>
                                    <span className="text-[10px] text-slate-500">{d.orchestratorUsed}</span>
                                  </div>
                                  <p className="font-mono text-[11px] text-white break-all">
                                    {d.recommendedModelKey || 'No compatible model'}
                                  </p>
                                  <p className="text-[11px] text-slate-400 leading-relaxed">{d.reason}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* AI Tasks Table */}
                        <div className="space-y-2">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                            AI Model Executions ({report.tasks.length})
                          </h4>
                          {report.tasks.length === 0 ? (
                            <p className="text-xs text-slate-400">
                              No external AI model calls were executed during this session.
                            </p>
                          ) : (
                            <div className="rounded-xl border border-[#1E1A38] bg-[#121024] overflow-x-auto">
                              <table className="w-full text-left text-xs">
                                <thead className="bg-[#0E0C1D] text-slate-400 border-b border-[#1E1A38]">
                                  <tr>
                                    <th className="px-3 py-2.5 font-medium">Task</th>
                                    <th className="px-3 py-2.5 font-medium">Model / Provider</th>
                                    <th className="px-3 py-2.5 font-medium">Why Selected</th>
                                    <th className="px-3 py-2.5 font-medium">Status</th>
                                    <th className="px-3 py-2.5 font-medium">Time</th>
                                    <th className="px-3 py-2.5 font-medium">Tokens</th>
                                    <th className="px-3 py-2.5 font-medium">Actual Cost</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#1E1A38]">
                                  {report.tasks.map((task, idx) => (
                                    <tr key={`${report.id}-task-${idx}`} className="align-top">
                                      <td className="px-3 py-2.5 font-medium text-white whitespace-nowrap">
                                        {formatTaskLabel(task.task)}
                                        {(task.cached || task.deduped) && (
                                          <div className="text-[10px] text-slate-400 font-normal">
                                            {task.cached ? 'Cached' : 'Deduped'}
                                          </div>
                                        )}
                                      </td>
                                      <td className="px-3 py-2.5">
                                        <div className="font-mono text-[11px] text-white break-all">
                                          {task.selectedModel || '—'}
                                        </div>
                                        <div className="text-[10px] text-slate-400">
                                          {task.providerUsed || 'none'}
                                          {task.fallbackUsed ? ' · fallback' : ''}
                                          {task.retriesCount > 0 ? ` · ${task.retriesCount} retr${task.retriesCount === 1 ? 'y' : 'ies'}` : ''}
                                        </div>
                                      </td>
                                      <td className="px-3 py-2.5 max-w-xs space-y-1">
                                        <p className="text-[11px] text-slate-300 leading-relaxed">
                                          {task.selectionReason}
                                        </p>
                                        {task.failedAttempts.length > 0 && (
                                          <div className="space-y-0.5 pt-1">
                                            {task.failedAttempts.map((fa, fIdx) => (
                                              <p
                                                key={`${report.id}-fa-${idx}-${fIdx}`}
                                                className="text-[10px] text-amber-300/90 break-words"
                                              >
                                                Failed: {fa.provider}/{fa.model}
                                                {fa.status ? ` (HTTP ${fa.status})` : ''}
                                                {fa.error ? ` — ${fa.error}` : ''}
                                              </p>
                                            ))}
                                          </div>
                                        )}
                                        {task.error && (
                                          <p className="text-[10px] text-rose-300 break-words">
                                            Error: {task.error}
                                          </p>
                                        )}
                                      </td>
                                      <td className="px-3 py-2.5">
                                        <span className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-semibold capitalize ${statusTone(task.status)}`}>
                                          {task.status}
                                        </span>
                                      </td>
                                      <td className="px-3 py-2.5 font-mono text-slate-300 whitespace-nowrap">
                                        {formatDurationMs(task.durationMs)}
                                      </td>
                                      <td className="px-3 py-2.5 font-mono text-slate-300 whitespace-nowrap">
                                        {task.inputTokens.toLocaleString()} / {task.outputTokens.toLocaleString()}
                                      </td>
                                      <td className="px-3 py-2.5 whitespace-nowrap">
                                        <div className={`font-mono ${task.actualCostUsd === null ? 'text-amber-300' : 'text-emerald-300'}`}>
                                          {formatActualCost(task.actualCostUsd)}
                                        </div>
                                        <div className="text-[10px] text-slate-500">
                                          {formatCostSourceLabel(task.costSource)}
                                        </div>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>

                        {/* Non-AI Tools Table */}
                        <div className="space-y-2">
                          <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                            <Wrench className="w-3.5 h-3.5" />
                            <span>Non-AI Local Tools ({report.nonAiTools.length})</span>
                          </h4>
                          {report.nonAiTools.length === 0 ? (
                            <p className="text-xs text-slate-400">No non-AI tool steps logged for this session.</p>
                          ) : (
                            <div className="rounded-xl border border-[#1E1A38] bg-[#121024] overflow-x-auto">
                              <table className="w-full text-left text-xs">
                                <thead className="bg-[#0E0C1D] text-slate-400 border-b border-[#1E1A38]">
                                  <tr>
                                    <th className="px-3 py-2 font-medium">Tool</th>
                                    <th className="px-3 py-2 font-medium">Operation</th>
                                    <th className="px-3 py-2 font-medium">Duration</th>
                                    <th className="px-3 py-2 font-medium">Status</th>
                                    <th className="px-3 py-2 font-medium">Details</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#1E1A38]">
                                  {report.nonAiTools.map((step, idx) => (
                                    <tr key={`${report.id}-tool-${idx}`}>
                                      <td className="px-3 py-2 font-semibold text-white whitespace-nowrap">
                                        {step.tool}
                                      </td>
                                      <td className="px-3 py-2 text-slate-200">{step.operation}</td>
                                      <td className="px-3 py-2 font-mono text-slate-300 whitespace-nowrap">
                                        {formatDurationMs(step.durationMs)}
                                      </td>
                                      <td className="px-3 py-2">
                                        <span className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-semibold capitalize ${statusTone(step.status)}`}>
                                          {step.status}
                                        </span>
                                      </td>
                                      <td className="px-3 py-2 text-[11px] text-slate-400">
                                        {step.details || '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: MODEL RESEARCH & REGISTRY */}
      {section === 'research' && (
        <div className="space-y-5">
          {/* Filters */}
          <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-4 flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={regQuery}
              onChange={(e) => setRegQuery(e.target.value)}
              placeholder="Search models, IDs, capabilities…"
              className="flex-1 min-w-[200px] rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
            />
            <select
              value={regProvider}
              onChange={(e) => setRegProvider(e.target.value)}
              className="rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-xs text-slate-200"
            >
              <option value="">All Providers</option>
              <option value="gemini">Google Gemini</option>
              <option value="openrouter">OpenRouter</option>
              <option value="groq">Groq</option>
              <option value="openai">OpenAI</option>
              <option value="custom">Custom</option>
            </select>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={regFreeOnly}
                onChange={(e) => setRegFreeOnly(e.target.checked)}
                className="rounded accent-violet-500"
              />
              Free only
            </label>
            <button
              type="button"
              onClick={loadRegistryAndResearch}
              className="px-3.5 py-2 rounded-xl bg-violet-600/25 border border-violet-500/40 text-xs font-semibold text-violet-100 hover:bg-violet-600/35 cursor-pointer"
            >
              Apply Filter ({regTotal})
            </button>
          </div>

          {/* Registry table */}
          <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0E0C1D] text-slate-400 border-b border-[#1E1A38]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Model</th>
                    <th className="px-3 py-3 font-medium">Provider</th>
                    <th className="px-3 py-3 font-medium">Category</th>
                    <th className="px-3 py-3 font-medium">Modalities</th>
                    <th className="px-3 py-3 font-medium">Pricing</th>
                    <th className="px-3 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E1A38]">
                  {regItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        No models matched your current filter.
                      </td>
                    </tr>
                  ) : (
                    regItems.map((m) => (
                      <tr key={m.canonicalKey} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-white">{m.displayName}</div>
                          <div className="font-mono text-[11px] text-slate-400">{m.modelId}</div>
                        </td>
                        <td className="px-3 py-3 capitalize text-slate-300">{m.provider}</td>
                        <td className="px-3 py-3 text-slate-300">{formatTaskLabel(m.serviceCategory)}</td>
                        <td className="px-3 py-3 text-slate-300">
                          {m.capabilities.inputModalities.join(', ')}
                        </td>
                        <td className="px-3 py-3 font-mono text-slate-200">
                          {m.pricing.isFree === true
                            ? 'Free'
                            : m.pricing.promptPricePerMillionUsd !== null
                              ? `$${m.pricing.promptPricePerMillionUsd}/M in`
                              : 'Unpriced'}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-semibold capitalize ${statusTone(m.lifecycleStatus)}`}
                          >
                            {m.lifecycleStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleVerifyModel(m.canonicalKey)}
                            className="px-2.5 py-1 rounded-lg border border-[#2C274E] hover:border-violet-400/50 text-[11px] font-medium text-slate-200 cursor-pointer disabled:opacity-50"
                          >
                            {busyAction === `verify:${m.canonicalKey}` ? 'Checking…' : 'Verify'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* External Doc Research + Safe URL Ingestion */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">External Documentation Search</h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={extSearchQuery}
                  onChange={(e) => setExtSearchQuery(e.target.value)}
                  placeholder="e.g. new video understanding model release notes"
                  className="flex-1 rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                />
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleExternalSearch}
                  className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  Search
                </button>
              </div>
              {extSearchState && (
                <div className="text-xs space-y-2">
                  {!extSearchState.configured && extSearchState.error && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{extSearchState.error}</span>
                    </div>
                  )}
                  {extSearchState.results.map((r) => (
                    <div key={r.url} className="rounded-xl border border-[#1E1A38] bg-[#0B0918] p-3 space-y-1">
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-violet-300 hover:underline inline-flex items-center gap-1"
                      >
                        <span>{r.title}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <p className="text-[11px] text-slate-400">{r.snippet}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Ingest Public HTTPS Model Card / Docs</h3>
              <div className="space-y-2">
                <select
                  value={ingestKey}
                  onChange={(e) => setIngestKey(e.target.value)}
                  className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-xs text-slate-200"
                >
                  {regItems.slice(0, 60).map((m) => (
                    <option key={m.canonicalKey} value={m.canonicalKey}>
                      {m.provider}: {m.modelId}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={ingestUrl}
                    onChange={(e) => setIngestUrl(e.target.value)}
                    placeholder="https://ai.google.dev/gemini-api/docs/models"
                    className="flex-1 rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleIngestUrl}
                    className="px-3.5 py-2 rounded-xl border border-violet-500/40 bg-violet-600/20 hover:bg-violet-600/30 text-xs font-semibold text-violet-100 cursor-pointer disabled:opacity-50"
                  >
                    Ingest
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Private/local IPs blocked. External text is sanitized against prompt injections before storage.
                </p>
              </div>
            </div>
          </div>

          {/* Research Memory List */}
          {researchEntries.length > 0 && (
            <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Stored Research Evidence ({researchEntries.length})</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {researchEntries.slice(0, 8).map((e) => (
                  <div key={e.id} className="rounded-xl border border-[#1E1A38] bg-[#0B0918] p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-violet-200">{e.provider}::{e.modelId}</span>
                      <span className="text-[10px] text-slate-500">conf {(e.confidence * 100).toFixed(0)}%</span>
                    </div>
                    <p className="font-semibold text-white">{e.sourceTitle}</p>
                    <p className="text-[11px] text-slate-400 line-clamp-3">{e.summary}</p>
                    {e.contradictsEntryId && (
                      <p className="text-[11px] text-amber-300 font-medium">
                        Conflict flagged against prior research entry.
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: MODEL RANKINGS */}
      {section === 'rankings' && overview && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-4 flex flex-wrap items-center gap-3">
            <select
              value={rankTask}
              onChange={(e) => setRankTask(e.target.value)}
              className="rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-xs text-white"
            >
              {overview.allTasks.map((t) => (
                <option key={t} value={t}>
                  {formatTaskLabel(t)}
                </option>
              ))}
            </select>
            <select
              value={rankPolicy}
              onChange={(e) => setRankPolicy(e.target.value as AiHuntSelectionPolicy)}
              className="rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-xs text-white"
            >
              {POLICY_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            <select
              value={recCategory}
              onChange={(e) => setRecCategory(e.target.value)}
              className="rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-xs text-white"
            >
              {VIDEO_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  Category: {formatTaskLabel(c)}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleRecommend(false)}
              className="px-3.5 py-2 rounded-xl border border-[#2C274E] bg-[#191630] hover:bg-[#221E40] text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              Quick Recommend
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleRecommend(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Consult {overview.settings.primaryReasoningModel}</span>
            </button>
          </div>

          {recResult && (
            <div className="rounded-2xl border border-violet-500/35 bg-violet-950/25 p-5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-violet-200">
                  Orchestrator Recommendation ({recResult.orchestratorUsed})
                </span>
                <span className="font-mono text-white">
                  {recResult.selectedModel ? recResult.selectedModel.canonicalKey : 'None compatible'}
                </span>
              </div>
              <p className="text-slate-300 leading-relaxed">{recResult.decision.rationale}</p>
              <p className="text-[11px] text-slate-400">
                Pipeline for {formatTaskLabel(recCategory)}: {recResult.plan.requiredTasks.map(formatTaskLabel).join(' → ')}
              </p>
              {recResult.liveReasoningNote && (
                <p className="text-[11px] text-amber-300">{recResult.liveReasoningNote}</p>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0E0C1D] text-slate-400 border-b border-[#1E1A38]">
                  <tr>
                    <th className="px-4 py-3 font-medium">#</th>
                    <th className="px-3 py-3 font-medium">Model</th>
                    <th className="px-3 py-3 font-medium">Score</th>
                    <th className="px-3 py-3 font-medium">Bench Q</th>
                    <th className="px-3 py-3 font-medium">Latency</th>
                    <th className="px-3 py-3 font-medium">Samples</th>
                    <th className="px-3 py-3 font-medium">Price</th>
                    <th className="px-4 py-3 font-medium text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E1A38]">
                  {rankings.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                        No compatible models matched this task and policy constraint.
                      </td>
                    </tr>
                  ) : (
                    rankings.map((r) => (
                      <tr key={r.modelKey} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 font-mono text-slate-400">{r.rank}</td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white">{r.displayName}</span>
                            {r.isChampion && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                                <Award className="w-3 h-3" /> Champion
                              </span>
                            )}
                            {r.isManualOverride && (
                              <span className="text-[10px] font-semibold text-amber-300 border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 rounded">
                                Override
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">{r.modelKey}</div>
                        </td>
                        <td className="px-3 py-3 font-mono text-violet-200">{r.compositeScore}</td>
                        <td className="px-3 py-3 font-mono text-slate-200">
                          {r.qualityScore !== null ? r.qualityScore : '—'}
                        </td>
                        <td className="px-3 py-3 font-mono text-slate-300">
                          {r.latencyMs !== null ? `${r.latencyMs}ms` : '—'}
                        </td>
                        <td className="px-3 py-3 font-mono text-slate-300">{r.sampleCount}</td>
                        <td className="px-3 py-3 text-slate-300">
                          {r.isFree === true ? 'Free' : r.costUsd !== null ? `$${r.costUsd.toFixed(5)}` : 'Unknown'}
                        </td>
                        <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={busyAction !== null || r.isChampion}
                            onClick={() => handlePromote(rankTask, r.modelKey)}
                            className="px-2.5 py-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-[11px] font-medium text-emerald-200 cursor-pointer disabled:opacity-40"
                          >
                            Promote
                          </button>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleOverride(rankTask, r.isManualOverride ? null : r.modelKey)}
                            className="px-2.5 py-1 rounded-lg border border-[#2C274E] hover:border-amber-400/50 text-[11px] font-medium text-slate-200 cursor-pointer disabled:opacity-40"
                          >
                            {r.isManualOverride ? 'Clear' : 'Pin'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: BENCHMARK CENTER */}
      {section === 'benchmarks' && overview && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-2xl border border-[#1E1A38] bg-[#121024] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">Run Controlled Benchmark</h2>
                <span className="text-xs font-mono text-emerald-300">
                  Budget left: ${(benchData?.remainingBudgetUsd ?? overview.remainingBenchmarkBudgetUsd).toFixed(4)} / $
                  {(benchData?.dailyBudgetUsd ?? overview.settings.benchmarkBudgetDailyUsd).toFixed(2)}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-400">Task</span>
                  <select
                    value={benchTask}
                    onChange={(e) => setBenchTask(e.target.value)}
                    className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white"
                  >
                    {overview.allTasks.map((t) => (
                      <option key={t} value={t}>
                        {formatTaskLabel(t)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Video Category</span>
                  <select
                    value={benchCategory}
                    onChange={(e) => setBenchCategory(e.target.value)}
                    className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white"
                  >
                    <option value="all">All Categories</option>
                    {VIDEO_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {formatTaskLabel(c)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Candidate Model</span>
                  <select
                    value={benchCandidate}
                    onChange={(e) => setBenchCandidate(e.target.value)}
                    className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white"
                  >
                    {regItems.map((m) => (
                      <option key={m.canonicalKey} value={m.canonicalKey}>
                        {m.provider}: {m.modelId} {m.accessibleWithKey ? '' : '(No Key)'}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Compare vs Champion (optional)</span>
                  <select
                    value={benchChampion}
                    onChange={(e) => setBenchChampion(e.target.value)}
                    className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white"
                  >
                    <option value="">Use task champion / standalone</option>
                    {regItems.map((m) => (
                      <option key={m.canonicalKey} value={m.canonicalKey}>
                        {m.provider}: {m.modelId}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                  Cases:
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={benchCases}
                    onChange={(e) => setBenchCases(Math.max(1, Math.min(6, Number(e.target.value) || 2)))}
                    className="w-16 rounded-lg border border-[#2C274E] bg-[#0B0918] px-2 py-1 text-white"
                  />
                </label>
                <button
                  type="button"
                  disabled={busyAction !== null || !benchCandidate}
                  onClick={handleRunBenchmark}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  {busyAction === 'benchmark' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5" />}
                  <span>Run Benchmark</span>
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Dataset ({benchData?.dataset.length ?? 0} Cases)</h2>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {(benchData?.dataset || []).map((c) => (
                  <div key={c.id} className="rounded-xl border border-[#1E1A38] bg-[#0B0918] p-2.5 text-xs">
                    <div className="font-medium text-white">{c.title}</div>
                    <div className="text-[11px] text-slate-400">
                      {formatTaskLabel(c.videoCategory)} · {formatTaskLabel(c.task)} · {c.audioQuality} audio
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Benchmark Run History</h2>
            {!benchData || benchData.runs.length === 0 ? (
              <p className="text-xs text-slate-400">
                No benchmark runs recorded yet. Results are measured directly from real executions and never fabricated.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-400 border-b border-[#1E1A38]">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Task</th>
                      <th className="py-2 pr-3 font-medium">Candidate</th>
                      <th className="py-2 pr-3 font-medium">Avg Q</th>
                      <th className="py-2 pr-3 font-medium">Delta</th>
                      <th className="py-2 pr-3 font-medium">Cost</th>
                      <th className="py-2 pr-3 font-medium">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E1A38]">
                    {benchData.runs.map((run: AiHuntBenchmarkRun) => (
                      <tr key={run.id}>
                        <td className="py-2.5 pr-3 text-slate-200">{formatTaskLabel(run.task)}</td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-white">{run.candidateModelKey}</td>
                        <td className="py-2.5 pr-3 font-mono text-violet-200">{run.summary.candidateAvgQuality}</td>
                        <td className="py-2.5 pr-3 font-mono text-slate-200">
                          {run.summary.qualityDelta !== null
                            ? `${run.summary.qualityDelta >= 0 ? '+' : ''}${run.summary.qualityDelta}`
                            : '—'}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-slate-300">${run.totalCostUsd.toFixed(5)}</td>
                        <td className="py-2.5 pr-3">
                          <span className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-semibold ${statusTone(run.summary.recommendation)}`}>
                            {formatTaskLabel(run.summary.recommendation)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 5: LEARNING MEMORY */}
      {section === 'memory' && overview && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-4 flex flex-wrap gap-3 items-center">
            <input
              type="text"
              value={memQuery}
              onChange={(e) => setMemQuery(e.target.value)}
              placeholder="Search research, experiments, decisions, feedback…"
              className="flex-1 min-w-[220px] rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
            <select
              value={memTask}
              onChange={(e) => setMemTask(e.target.value)}
              className="rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-xs text-white"
            >
              <option value="">All Tasks</option>
              {overview.allTasks.map((t) => (
                <option key={t} value={t}>
                  {formatTaskLabel(t)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={loadMemory}
              className="px-3.5 py-2 rounded-xl bg-violet-600/25 border border-violet-500/40 text-xs font-semibold text-violet-100 cursor-pointer"
            >
              Search Memory
            </button>
          </div>

          {memData && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {Object.entries(memData.totals).map(([k, count]) => (
                <div key={k} className="rounded-xl border border-[#1E1A38] bg-[#121024] p-3">
                  <p className="text-[11px] uppercase text-slate-400">{k}</p>
                  <p className="text-xl font-bold text-white tabular-nums">{count}</p>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Model Performance Memory</h3>
              {!memData || memData.performance.length === 0 ? (
                <p className="text-xs text-slate-400">No recorded performance samples yet.</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {memData.performance.map((p) => (
                    <div key={`${p.task}:${p.modelKey}`} className="rounded-xl border border-[#1E1A38] bg-[#0B0918] p-3 text-xs flex justify-between gap-2">
                      <div>
                        <div className="font-semibold text-white">{formatTaskLabel(p.task)}</div>
                        <div className="font-mono text-[11px] text-slate-400">{p.modelKey}</div>
                      </div>
                      <div className="text-right font-mono">
                        <div className="text-violet-200">Q {p.avgQuality.toFixed(1)}</div>
                        <div className="text-[11px] text-slate-400">{p.sampleCount} runs · {p.avgLatencyMs}ms</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Record Output Feedback</h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <select
                  value={fbTask}
                  onChange={(e) => setFbTask(e.target.value)}
                  className="rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white"
                >
                  {overview.allTasks.map((t) => (
                    <option key={t} value={t}>
                      {formatTaskLabel(t)}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={fbModelKey}
                  onChange={(e) => setFbModelKey(e.target.value)}
                  placeholder="provider::model-id"
                  className="rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white font-mono"
                />
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-300">
                <span>Rating:</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setFbRating(n)}
                    className={`w-7 h-7 rounded-lg font-semibold cursor-pointer ${
                      fbRating === n ? 'bg-violet-600 text-white' : 'bg-[#0B0918] border border-[#2C274E] text-slate-400'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={fbComment}
                onChange={(e) => setFbComment(e.target.value)}
                placeholder="Notes on hook accuracy, caption quality, or failure mode…"
                className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-xs text-white placeholder:text-slate-500"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-[11px] text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fbShared}
                    onChange={(e) => setFbShared(e.target.checked)}
                    className="accent-violet-500"
                  />
                  Allow anonymized shared learning
                </label>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleFeedbackSubmit}
                  className="px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  Save Feedback
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 6: MODEL EVOLUTION */}
      {section === 'evolution' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#1E1A38] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Task Champions &amp; Rollback Control</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0E0C1D] text-slate-400 border-b border-[#1E1A38]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Task</th>
                    <th className="px-3 py-3 font-medium">Champion</th>
                    <th className="px-3 py-3 font-medium">Previous</th>
                    <th className="px-3 py-3 font-medium">Manual Override</th>
                    <th className="px-3 py-3 font-medium">State</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E1A38]">
                  {evoAssignments.map((a) => (
                    <tr key={a.task} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3 font-semibold text-white">{formatTaskLabel(a.task)}</td>
                      <td className="px-3 py-3 font-mono text-[11px] text-emerald-300">
                        {a.championModelKey || '—'}
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-slate-400">
                        {a.previousChampionModelKey || '—'}
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-amber-300">
                        {a.manualOverrideModelKey || '—'}
                      </td>
                      <td className="px-3 py-3">
                        <span className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-semibold ${statusTone(a.promotionStatus)}`}>
                          {formatTaskLabel(a.promotionStatus)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={busyAction !== null || !a.previousChampionModelKey}
                          onClick={() => handleRollback(a.task)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#2C274E] hover:border-amber-400/50 text-[11px] font-medium text-slate-200 cursor-pointer disabled:opacity-40"
                        >
                          <RotateCcw className="w-3 h-3" /> Rollback
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Evolution History</h2>
            {evoHistory.length === 0 ? (
              <p className="text-xs text-slate-400">No promotion, rollback, or override events recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {evoHistory.map((ev) => (
                  <div key={ev.id} className="rounded-xl border border-[#1E1A38] bg-[#0B0918] p-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-violet-200">
                        {formatTaskLabel(ev.task)} · {formatTaskLabel(ev.eventType)}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(ev.timestamp).toLocaleString()} ({ev.actor})
                      </span>
                    </div>
                    <p className="text-slate-300">{ev.reason}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 7: SETTINGS */}
      {section === 'settings' && settingsDraft && (
        <div className="rounded-2xl border border-[#1E1A38] bg-[#121024] p-6 space-y-6">
          <div>
            <h2 className="text-sm font-semibold text-white">AI Hunt Governance &amp; Policy Settings</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              API credentials stay strictly on the server via environment variables. No keys are entered here.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400">Selection Policy</span>
              <select
                value={settingsDraft.selectionPolicy}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    selectionPolicy: e.target.value as AiHuntSelectionPolicy,
                  })
                }
                className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white"
              >
                {POLICY_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Promotion Mode</span>
              <select
                value={settingsDraft.promotionMode}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    promotionMode: e.target.value as AiHuntPromotionMode,
                  })
                }
                className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white"
              >
                <option value="manual">Manual Approval Only (Safest)</option>
                <option value="auto_substantial_only">Auto Promote Substantial Gains Only</option>
                <option value="auto_after_benchmark">Auto Promote After Passing Benchmark</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Daily Benchmark Budget (USD)</span>
              <input
                type="number"
                step="0.05"
                min="0"
                value={settingsDraft.benchmarkBudgetDailyUsd}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    benchmarkBudgetDailyUsd: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Primary Reasoning Model</span>
              <input
                type="text"
                value={settingsDraft.primaryReasoningModel}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, primaryReasoningModel: e.target.value })
                }
                className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Fallback Reasoning Model</span>
              <input
                type="text"
                value={settingsDraft.fallbackReasoningModel}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, fallbackReasoningModel: e.target.value })
                }
                className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Discovery Interval (minutes)</span>
              <input
                type="number"
                min="15"
                value={settingsDraft.discoveryIntervalMinutes}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    discoveryIntervalMinutes: Math.max(15, Number(e.target.value) || 360),
                  })
                }
                className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Min Benchmark Samples</span>
              <input
                type="number"
                min="1"
                value={settingsDraft.minBenchmarkSamples}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    minBenchmarkSamples: Math.max(1, Number(e.target.value) || 3),
                  })
                }
                className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Min Improvement (points)</span>
              <input
                type="number"
                min="1"
                value={settingsDraft.minQualityImprovementPoints}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    minQualityImprovementPoints: Math.max(1, Number(e.target.value) || 4),
                  })
                }
                className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Max Failure Rate (0–0.9)</span>
              <input
                type="number"
                step="0.05"
                min="0"
                max="0.9"
                value={settingsDraft.maxAllowedFailureRate}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    maxAllowedFailureRate: Math.max(0, Math.min(0.9, Number(e.target.value) || 0.15)),
                  })
                }
                className="w-full rounded-xl border border-[#2C274E] bg-[#0B0918] px-3 py-2 text-white font-mono"
              />
            </label>
          </div>

          <div className="space-y-2 text-xs">
            <p className="text-slate-400 font-medium">Enabled Discovery Providers</p>
            <div className="flex flex-wrap gap-2">
              {(['gemini', 'openrouter', 'groq', 'openai'] as AiHuntProvider[]).map((p) => {
                const active = settingsDraft.enabledProviders.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => toggleEnabledProvider(p)}
                    className={`px-3 py-1.5 rounded-xl border capitalize font-medium cursor-pointer ${
                      active
                        ? 'border-violet-500/50 bg-violet-600/20 text-white'
                        : 'border-[#2C274E] bg-[#0B0918] text-slate-400'
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsDraft.autoDiscoveryEnabled}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, autoDiscoveryEnabled: e.target.checked })
                }
                className="accent-violet-500"
              />
              Enable scheduled background discovery
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsDraft.autoBenchmarkEnabled}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, autoBenchmarkEnabled: e.target.checked })
                }
                className="accent-violet-500"
              />
              Allow automated candidate benchmarking (uses budget)
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsDraft.allowExternalResearch}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, allowExternalResearch: e.target.checked })
                }
                className="accent-violet-500"
              />
              Allow external public HTTPS research ingestion
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsDraft.allowCrossProviderSending}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, allowCrossProviderSending: e.target.checked })
                }
                className="accent-violet-500"
              />
              Allow cross-provider task routing
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsDraft.allowSharedAnonymizedLearning}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    allowSharedAnonymizedLearning: e.target.checked,
                  })
                }
                className="accent-violet-500"
              />
              Opt in to shared anonymized performance learning
            </label>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleSaveSettings}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'settings' ? 'Saving…' : 'Save Settings'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
