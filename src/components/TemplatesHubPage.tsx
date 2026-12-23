import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Store,
  Layers,
  Bookmark,
  Search,
  Download,
  Flag,
  Trash2,
  Globe,
  Lock,
  Send,
  Mic,
  MicOff,
  Upload,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import type { SavedClipPreset } from '../types';
import {
  HOPE_CLIPS_BUILT_IN_TEMPLATES,
  type BuiltInHopeTemplate,
} from '../lib/builtInTemplates';
import { apiFetch, safeParseJson } from '../lib/api';
import {
  analyzeReferenceVideo,
  type ReferenceVideoAnalysis,
} from '../lib/referenceVideoAnalyzer';
import { getColorGradeCssFilter } from '../lib/templateValidation';

type TemplatesSubTab = 'marketplace' | 'builtin' | 'mine' | 'ai-creator';

interface MarketplaceTemplate {
  id: string;
  ownerUserId: string;
  ownerName: string;
  name: string;
  description: string;
  category: string;
  tags: string[];
  visibility: 'public' | 'private';
  source: string;
  license: string;
  attribution: string;
  version: number;
  aspectRatio: string;
  videoMode: string;
  settings: Record<string, unknown>;
  previewSummary: string[];
  explanation: string;
  downloads: number;
  isFlagged?: boolean;
  createdAt: string;
  updatedAt: string;
}

interface CreatorChatMessage {
  role: 'user' | 'assistant';
  text: string;
  modelUsed?: string;
}

interface TemplatesHubPageProps {
  currentUser: { id: string; name: string; email: string } | null;
  savedPresets: SavedClipPreset[];
  initialTab?: TemplatesSubTab;
  onApplyBuiltInTemplate: (template: BuiltInHopeTemplate) => void;
  onApplySavedPreset: (preset: SavedClipPreset) => void;
  onApplyMarketplaceSettings: (name: string, settings: Record<string, unknown>) => void;
  onRequestSignIn: () => void;
}

export const TemplatesHubPage: React.FC<TemplatesHubPageProps> = ({
  currentUser,
  savedPresets,
  initialTab = 'marketplace',
  onApplyBuiltInTemplate,
  onApplySavedPreset,
  onApplyMarketplaceSettings,
  onRequestSignIn,
}) => {
  const [subTab, setSubTab] = useState<TemplatesSubTab>(initialTab);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'newest' | 'downloads' | 'popular'>('newest');

  const [marketItems, setMarketItems] = useState<MarketplaceTemplate[]>([]);
  const [marketLoading, setMarketLoading] = useState(false);
  const [myItems, setMyItems] = useState<MarketplaceTemplate[]>([]);
  const [myLoading, setMyLoading] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // AI Template Creator state
  const [creatorInput, setCreatorInput] = useState('');
  const [referenceSummary, setReferenceSummary] = useState('');
  const [referenceFilename, setReferenceFilename] = useState('');
  const [referenceAnalysis, setReferenceAnalysis] = useState<ReferenceVideoAnalysis | null>(null);
  const [referenceBusy, setReferenceBusy] = useState(false);
  const [creatorHistory, setCreatorHistory] = useState<CreatorChatMessage[]>([]);
  const [creatorBusy, setCreatorBusy] = useState(false);
  const [draftTemplate, setDraftTemplate] = useState<Record<string, unknown> | null>(null);
  const [draftRationale, setDraftRationale] = useState('');
  const [draftObservations, setDraftObservations] = useState<string[]>([]);
  const [draftWarnings, setDraftWarnings] = useState<string[]>([]);
  const [draftModelUsed, setDraftModelUsed] = useState('');
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  const loadMarketplace = useCallback(async () => {
    setMarketLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (categoryFilter !== 'all') qs.set('category', categoryFilter);
      qs.set('sort', sortBy);
      const res = await apiFetch(`/api/templates/marketplace?${qs.toString()}`);
      const data = await safeParseJson<{ ok?: boolean; items?: MarketplaceTemplate[] }>(res);
      if (data?.ok && Array.isArray(data.items)) {
        setMarketItems(data.items);
      }
    } finally {
      setMarketLoading(false);
    }
  }, [search, categoryFilter, sortBy]);

  const loadMine = useCallback(async () => {
    if (!currentUser) {
      setMyItems([]);
      return;
    }
    setMyLoading(true);
    try {
      const res = await apiFetch('/api/templates/mine');
      const data = await safeParseJson<{ ok?: boolean; items?: MarketplaceTemplate[] }>(res);
      if (data?.ok && Array.isArray(data.items)) {
        setMyItems(data.items);
      }
    } finally {
      setMyLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (subTab === 'marketplace') void loadMarketplace();
    if (subTab === 'mine') void loadMine();
  }, [subTab, loadMarketplace, loadMine]);

  const handleDownloadTemplate = async (item: MarketplaceTemplate) => {
    try {
      const res = await apiFetch(`/api/templates/marketplace/${item.id}/download`, { method: 'POST' });
      const data = await safeParseJson<{ ok?: boolean; bundle?: Record<string, unknown>; error?: string }>(res);
      if (!data?.ok || !data.bundle) {
        setStatusBanner({ type: 'err', text: data?.error || 'Could not download template.' });
        return;
      }
      const blob = new Blob([JSON.stringify(data.bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'hope-template'}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusBanner({ type: 'ok', text: `Downloaded "${item.name}".` });
      void loadMarketplace();
    } catch {
      setStatusBanner({ type: 'err', text: 'Failed to download template file.' });
    }
  };

  const handleReportTemplate = async (id: string, name: string) => {
    const res = await apiFetch(`/api/templates/marketplace/${id}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'moderation_review', details: `Reported from Templates Hub: ${name}` }),
    });
    const data = await safeParseJson<{ ok?: boolean; error?: string }>(res);
    setStatusBanner(
      data?.ok
        ? { type: 'ok', text: `Reported "${name}" for review.` }
        : { type: 'err', text: data?.error || 'Report could not be sent.' }
    );
  };

  const handleToggleVisibility = async (item: MarketplaceTemplate) => {
    if (!currentUser) return onRequestSignIn();
    const nextVis = item.visibility === 'public' ? 'private' : 'public';
    const res = await apiFetch(`/api/templates/marketplace/${item.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visibility: nextVis }),
    });
    const data = await safeParseJson<{ ok?: boolean; error?: string }>(res);
    if (data?.ok) {
      setStatusBanner({ type: 'ok', text: `"${item.name}" is now ${nextVis}.` });
      void loadMine();
      void loadMarketplace();
    } else {
      setStatusBanner({ type: 'err', text: data?.error || 'Could not update visibility.' });
    }
  };

  const handleDeleteTemplate = async (item: MarketplaceTemplate) => {
    if (!currentUser) return onRequestSignIn();
    const res = await apiFetch(`/api/templates/marketplace/${item.id}`, { method: 'DELETE' });
    const data = await safeParseJson<{ ok?: boolean; error?: string }>(res);
    if (data?.ok) {
      setStatusBanner({ type: 'ok', text: `Deleted "${item.name}".` });
      void loadMine();
      void loadMarketplace();
    } else {
      setStatusBanner({ type: 'err', text: data?.error || 'Could not delete template.' });
    }
  };

  const handlePublishLocalPreset = async (preset: SavedClipPreset, visibility: 'private' | 'public') => {
    if (!currentUser) {
      onRequestSignIn();
      return;
    }
    const res = await apiFetch('/api/templates/marketplace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: preset.name,
        description: `Personal Hope Clips editing template (${preset.settings?.aspectRatio || '9:16'} · ${preset.settings?.captionStyle || 'custom'}).`,
        category: 'custom',
        visibility,
        source: 'user',
        license: 'Community Free Use',
        attribution: currentUser.name,
        aspectRatio: preset.settings?.aspectRatio || '9:16',
        videoMode: preset.settings?.videoMode || 'standard',
        settings: preset.settings || {},
        previewSummary: ['Synced from My Templates'],
      }),
    });
    const data = await safeParseJson<{ ok?: boolean; error?: string }>(res);
    if (data?.ok) {
      setStatusBanner({
        type: 'ok',
        text: visibility === 'public' ? `Published "${preset.name}" to the Marketplace.` : `Backed up "${preset.name}" privately.`,
      });
      void loadMine();
      void loadMarketplace();
    } else {
      setStatusBanner({ type: 'err', text: data?.error || 'Upload failed.' });
    }
  };

  const handleSaveAiDraft = async (visibility: 'private' | 'public') => {
    if (!draftTemplate) return;
    if (!currentUser) {
      onRequestSignIn();
      return;
    }
    const res = await apiFetch('/api/templates/marketplace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: String(draftTemplate.name || 'AI Custom Template'),
        description: String(draftTemplate.description || 'Created with Hope Clips AI Template Creator.'),
        category: String(draftTemplate.category || 'custom'),
        visibility,
        source: 'ai_created',
        license: 'Community Free Use',
        attribution: currentUser.name,
        aspectRatio: String(draftTemplate.aspectRatio || '9:16'),
        videoMode: String(draftTemplate.videoMode || 'standard'),
        settings: (draftTemplate.settings as Record<string, unknown>) || {},
        previewSummary: Array.isArray(draftTemplate.previewSummary) ? draftTemplate.previewSummary : [],
        explanation: draftRationale,
      }),
    });
    const data = await safeParseJson<{ ok?: boolean; error?: string }>(res);
    if (data?.ok) {
      setStatusBanner({
        type: 'ok',
        text: visibility === 'public' ? 'Published AI template to Marketplace!' : 'Saved AI template privately to My Templates.',
      });
      void loadMine();
      void loadMarketplace();
    } else {
      setStatusBanner({ type: 'err', text: data?.error || 'Could not save template.' });
    }
  };

  const handleExportDraftJson = () => {
    if (!draftTemplate) return;
    const blob = new Blob(
      [
        JSON.stringify(
          {
            format: 'hope-clips-template',
            legacyFormat: 'klipcut-studio-preset',
            version: 1,
            ...draftTemplate,
            explanation: draftRationale,
            exportedAt: new Date().toISOString(),
          },
          null,
          2
        ),
      ],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${String(draftTemplate.name || 'ai-template').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleReferenceFile = async (file: File | null) => {
    if (!file) return;
    setReferenceFilename(file.name);
    setReferenceBusy(true);
    setStatusBanner(null);
    try {
      const analysis = await analyzeReferenceVideo(file, 6);
      setReferenceAnalysis(analysis);
      setReferenceSummary(analysis.summaryText);
      if (!creatorInput.trim()) {
        setCreatorInput(
          `Analyze this reference video and recreate its ${analysis.colorMood} lighting, ${analysis.pacingLabel} pacing, caption style, and ${analysis.aspectRatio} layout as an editable Hope Clips template.`
        );
      }
    } catch {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      setReferenceAnalysis(null);
      setReferenceSummary(`Reference file: ${file.name} (${sizeMb} MB, type: ${file.type || 'video'})`);
    } finally {
      setReferenceBusy(false);
    }
  };

  const toggleVoiceInput = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setStatusBanner({ type: 'err', text: 'Voice dictation is not supported in this browser.' });
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setCreatorInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
      setListening(false);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const sendCreatorMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const prompt = creatorInput.trim();
    if (!prompt || creatorBusy) return;
    setCreatorBusy(true);
    setStatusBanner(null);
    const nextHistory: CreatorChatMessage[] = [...creatorHistory, { role: 'user', text: prompt }];
    setCreatorHistory(nextHistory);
    setCreatorInput('');

    try {
      const res = await apiFetch('/api/ai/template-creator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: prompt,
          referenceSummary,
          referenceMetrics: referenceAnalysis
            ? {
                aspectRatio: referenceAnalysis.aspectRatio,
                durationSec: referenceAnalysis.durationSec,
                colorMood: referenceAnalysis.colorMood,
                avgBrightness: referenceAnalysis.avgBrightness,
                avgContrast: referenceAnalysis.avgContrast,
                avgSaturation: referenceAnalysis.avgSaturation,
                pacingLabel: referenceAnalysis.pacingLabel,
                pacingScore: referenceAnalysis.pacingScore,
                dominantPalette: referenceAnalysis.dominantPalette,
              }
            : undefined,
          referenceFrames: referenceAnalysis
            ? referenceAnalysis.frames.map((f) => ({
                mimeType: f.mimeType,
                dataBase64: f.dataBase64,
              }))
            : undefined,
          currentTemplate: draftTemplate,
          history: nextHistory,
        }),
      });
      const data = await safeParseJson<{
        ok?: boolean;
        reply?: string;
        rationale?: string;
        modelUsed?: string;
        framesAnalyzed?: number;
        analysisObservations?: string[];
        validationWarnings?: string[];
        template?: Record<string, unknown>;
        error?: string;
      }>(res);
      if (!data?.ok || !data.template) {
        setCreatorHistory((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: data?.error || 'AI Template Creator could not generate a template right now. Check configured AI provider keys.',
          },
        ]);
        return;
      }
      setDraftTemplate(data.template);
      setDraftRationale(data.rationale || '');
      setDraftObservations(Array.isArray(data.analysisObservations) ? data.analysisObservations : []);
      setDraftWarnings(Array.isArray(data.validationWarnings) ? data.validationWarnings : []);
      setDraftModelUsed(data.modelUsed || '');
      setCreatorHistory((prev) => [
        ...prev,
        {
          role: 'assistant',
          text:
            (data.reply || 'Updated your Hope Clips template preview.') +
            (data.framesAnalyzed && data.framesAnalyzed > 0
              ? ` (Analyzed ${data.framesAnalyzed} video frames.)`
              : ''),
          modelUsed: data.modelUsed,
        },
      ]);
    } catch {
      setCreatorHistory((prev) => [
        ...prev,
        { role: 'assistant', text: 'Network error contacting AI Template Creator.' },
      ]);
    } finally {
      setCreatorBusy(false);
    }
  };

  const tabs: Array<{ id: TemplatesSubTab; label: string; icon: React.ReactNode }> = [
    { id: 'marketplace', label: 'Marketplace', icon: <Store className="h-4 w-4" /> },
    { id: 'builtin', label: 'Built-In', icon: <Layers className="h-4 w-4" /> },
    { id: 'mine', label: 'My Templates', icon: <Bookmark className="h-4 w-4" /> },
    { id: 'ai-creator', label: 'Create with AI', icon: <Sparkles className="h-4 w-4" /> },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 animate-ui-enter">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-sky-600">
            Hope Clips Templates Hub
          </span>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-900">
            Templates &amp; Community Marketplace
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Official starter looks, your personal templates, community uploads, and conversational AI template creation.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap lg:flex-nowrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                subTab === t.id
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {statusBanner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            statusBanner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {statusBanner.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            )}
            {statusBanner.text}
          </span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* MARKETPLACE TAB */}
      {subTab === 'marketplace' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search community templates..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800"
            >
              <option value="all">All categories</option>
              <option value="captions">Captions</option>
              <option value="gaming">Gaming</option>
              <option value="podcast">Podcast</option>
              <option value="streamer">Streamer</option>
              <option value="cinematic">Cinematic</option>
              <option value="relatable">Relatable</option>
              <option value="custom">Custom</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'downloads' | 'popular')}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800"
            >
              <option value="newest">Newest</option>
              <option value="downloads">Most downloaded</option>
              <option value="popular">Popular</option>
            </select>
            <button
              type="button"
              onClick={() => void loadMarketplace()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${marketLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {marketItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <Store className="mx-auto h-9 w-9 text-sky-500" />
              <h3 className="mt-3 text-base font-bold text-slate-900">
                {marketLoading ? 'Loading community marketplace...' : 'No public templates published yet'}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                Built-in official templates live in the Built-In tab. Publish your own from My Templates or design a fresh look with Create with AI.
              </p>
              <div className="mt-5 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubTab('builtin')}
                  className="ui-btn-secondary rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  Explore Built-In
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('ai-creator')}
                  className="ui-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Create with AI
                </button>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {marketItems.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-sky-300 hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-semibold uppercase text-sky-700">
                      {item.category} · {item.aspectRatio}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">v{item.version}</span>
                  </div>
                  <h3 className="mt-2.5 text-base font-bold text-slate-900">{item.name}</h3>
                  <p className="mt-1 line-clamp-2 flex-1 text-xs text-slate-600">{item.description}</p>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                    <span>By {item.ownerName}</span>
                    <span>{item.downloads} downloads</span>
                  </div>
                  <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => onApplyMarketplaceSettings(item.name, item.settings)}
                      className="ui-btn-primary flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold"
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadTemplate(item)}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                      title="Download portable JSON"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReportTemplate(item.id, item.name)}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-rose-200 hover:text-rose-600"
                      title="Report template"
                    >
                      <Flag className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* BUILT-IN TAB */}
      {subTab === 'builtin' && (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {HOPE_CLIPS_BUILT_IN_TEMPLATES.map((tpl) => (
            <article
              key={tpl.id}
              className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-sky-300 hover:shadow-md"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                  Official · {tpl.aspectRatio}
                </span>
                <span className="text-[11px] font-medium text-slate-500">{tpl.badge}</span>
              </div>
              <h3 className="mt-3 text-base font-bold text-slate-900">{tpl.name}</h3>
              <p className="mt-1 flex-1 text-xs leading-relaxed text-slate-600">{tpl.subtitle}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {tpl.highlights.map((h) => (
                  <span key={h} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                    {h}
                  </span>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onApplyBuiltInTemplate(tpl)}
                className="ui-btn-primary mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
              >
                Use Template
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </article>
          ))}
        </section>
      )}

      {/* MY TEMPLATES TAB */}
      {subTab === 'mine' && (
        <section className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">Saved Personal Presets (This Device)</h2>
                <p className="text-xs text-slate-500">
                  Private to you unless you explicitly publish one to the community Marketplace.
                </p>
              </div>
            </div>
            {savedPresets.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                No saved personal presets yet. Save a preset inside Studio or use Create with AI.
              </p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {savedPresets.map((preset) => (
                  <div
                    key={preset.id}
                    className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                  >
                    <h3 className="text-sm font-bold text-slate-900">{preset.name}</h3>
                    <p className="mt-1 line-clamp-2 flex-1 text-xs text-slate-500">
                      {preset.settings?.aspectRatio || '9:16'} · {preset.settings?.captionStyle || 'Custom preset'}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => onApplySavedPreset(preset)}
                        className="ui-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold"
                      >
                        Apply
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePublishLocalPreset(preset, 'private')}
                        className="ui-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium"
                      >
                        <Lock className="h-3 w-3" /> Backup
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePublishLocalPreset(preset, 'public')}
                        className="ui-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium"
                      >
                        <Globe className="h-3 w-3" /> Publish
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900">Server-Synced &amp; Published Templates</h2>
            {!currentUser ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
                <span>Sign in to sync private templates across sessions and publish to the Marketplace.</span>
                <button
                  type="button"
                  onClick={onRequestSignIn}
                  className="ui-btn-primary rounded-lg px-4 py-1.5 text-xs font-semibold"
                >
                  Sign In
                </button>
              </div>
            ) : myLoading ? (
              <p className="mt-4 text-sm text-slate-500">Loading your synced templates...</p>
            ) : myItems.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                No synced templates yet. Back up a preset above or save one from Create with AI.
              </p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {myItems.map((item) => (
                  <div key={item.id} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          item.visibility === 'public'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.visibility === 'public' ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                        {item.visibility}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">v{item.version}</span>
                    </div>
                    <h3 className="mt-2 text-sm font-bold text-slate-900">{item.name}</h3>
                    <p className="mt-1 text-xs text-slate-500">{item.downloads} downloads</p>
                    <div className="mt-3 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onApplyMarketplaceSettings(item.name, item.settings)}
                        className="ui-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold"
                      >
                        Apply
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleVisibility(item)}
                        className="ui-btn-secondary rounded-lg px-2.5 py-1.5 text-xs font-medium"
                      >
                        {item.visibility === 'public' ? 'Make Private' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTemplate(item)}
                        className="ml-auto rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-rose-200 hover:text-rose-600"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* CREATE WITH AI TAB */}
      {subTab === 'ai-creator' && (
        <section className="grid gap-5 lg:grid-cols-12">
          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">AI Template Creator</h2>
                <p className="text-xs text-slate-500">
                  Chat or dictate your desired look. AI Hunt selects the best available model via your router.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5 text-sky-600" />
                {referenceFilename ? 'Change Reference' : 'Reference Video'}
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => handleReferenceFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            {referenceBusy && (
              <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
                Sampling keyframes, lighting, color palette &amp; pacing from <span className="font-semibold">{referenceFilename}</span>...
              </div>
            )}

            {referenceFilename && !referenceBusy && (
              <div className="mt-3 space-y-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Reference analyzed: <span className="font-semibold">{referenceFilename}</span>
                    {referenceAnalysis ? ` · ${referenceAnalysis.aspectRatio} · ${referenceAnalysis.durationSec}s · ${referenceAnalysis.pacingLabel} pacing` : ''}
                  </span>
                  {referenceAnalysis && referenceAnalysis.dominantPalette.length > 0 && (
                    <span className="inline-flex items-center gap-1" title="Extracted dominant palette">
                      {referenceAnalysis.dominantPalette.map((hex) => (
                        <span
                          key={hex}
                          className="h-3.5 w-3.5 rounded border border-white shadow-xs"
                          style={{ backgroundColor: hex }}
                          title={hex}
                        />
                      ))}
                    </span>
                  )}
                </div>
                {referenceAnalysis && referenceAnalysis.frames.length > 0 && (
                  <div className="grid grid-cols-6 gap-1.5">
                    {referenceAnalysis.frames.map((fr, idx) => (
                      <div key={idx} className="overflow-hidden rounded border border-sky-200/80 bg-slate-900">
                        <img
                          src={fr.dataUrl}
                          alt={`Frame ${idx + 1} at ${fr.timestampSec}s`}
                          className="h-12 w-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="my-4 min-h-[240px] max-h-[380px] flex-1 space-y-3 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50 p-3.5">
              {creatorHistory.length === 0 ? (
                <div className="space-y-2 text-xs text-slate-500">
                  <p className="font-semibold text-slate-700">Try asking for:</p>
                  {[
                    'High-retention gaming Shorts with crisp cyan captions, dark impact flash, and smooth camera shake',
                    'Minimal relatable POV Reels with clean white text near the top and natural color grading',
                    'Fast podcast clips with bold yellow pop captions and subtle zoom on punchlines',
                  ].map((idea) => (
                    <button
                      key={idea}
                      type="button"
                      onClick={() => setCreatorInput(idea)}
                      className="block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-slate-700 transition hover:border-sky-300 hover:bg-sky-50/50"
                    >
                      “{idea}”
                    </button>
                  ))}
                </div>
              ) : (
                creatorHistory.map((m, i) => (
                  <div
                    key={i}
                    className={`rounded-xl px-3.5 py-2.5 text-sm ${
                      m.role === 'user'
                        ? 'ml-auto max-w-[85%] bg-sky-600 text-white'
                        : 'mr-auto max-w-[90%] border border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <p>{m.text}</p>
                    {m.modelUsed && (
                      <span className="mt-1 block text-[10px] opacity-70">Model: {m.modelUsed}</span>
                    )}
                  </div>
                ))
              )}
              {creatorBusy && (
                <div className="mr-auto rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-500">
                  Designing your Hope Clips template...
                </div>
              )}
            </div>

            <form onSubmit={sendCreatorMessage} className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleVoiceInput}
                className={`rounded-lg border p-2.5 transition ${
                  listening
                    ? 'border-rose-300 bg-rose-50 text-rose-600'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                }`}
                title="Voice input"
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <input
                type="text"
                value={creatorInput}
                onChange={(e) => setCreatorInput(e.target.value)}
                placeholder="Describe captions, pacing, flash/shake, aspect ratio..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
              <button
                type="submit"
                disabled={creatorBusy || !creatorInput.trim()}
                className="ui-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                Send
              </button>
            </form>
          </div>

          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
            <h3 className="text-sm font-bold text-slate-900">Generated Template Preview</h3>
            {!draftTemplate ? (
              <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                <Sparkles className="h-7 w-7 text-sky-500" />
                <p className="mt-2">
                  Send a prompt or attach a reference video to generate a real, editable Hope Clips template JSON.
                </p>
              </div>
            ) : (
              <div className="mt-4 flex flex-1 flex-col space-y-3">
                {/* Live Interactive Template Test-Clip Preview */}
                {(() => {
                  const s = (draftTemplate.settings as Record<string, unknown>) || {};
                  const gradeFilter = getColorGradeCssFilter(String(s.colorGrade || 'natural-clean'));
                  const highlight = String(s.captionHighlightColor || '#facc15');
                  const capY = Math.min(86, Math.max(14, Number(s.captionYPct) || 72));
                  const upper = Boolean(s.captionUppercase);
                  const sizePct = Math.min(130, Math.max(75, Number(s.captionFontSizePct) || 100));
                  const sampleFrame = referenceAnalysis?.frames?.[Math.floor(referenceAnalysis.frames.length / 2)]?.dataUrl;
                  return (
                    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
                      <div
                        className={`relative mx-auto overflow-hidden ${
                          draftTemplate.aspectRatio === '16:9'
                            ? 'aspect-video w-full'
                            : draftTemplate.aspectRatio === '1:1'
                            ? 'aspect-square max-h-56'
                            : 'aspect-[9/16] max-h-64'
                        }`}
                      >
                        {sampleFrame ? (
                          <img
                            src={sampleFrame}
                            alt="Template test-clip preview"
                            className="h-full w-full object-cover transition-all"
                            style={{ filter: gradeFilter }}
                          />
                        ) : (
                          <div
                            className="h-full w-full"
                            style={{
                              filter: gradeFilter,
                              background:
                                'radial-gradient(circle at 30% 30%, #1e3a5f, #0f172a 65%, #020617 100%)',
                            }}
                          />
                        )}
                        <div className="pointer-events-none absolute inset-x-3 text-center" style={{ top: `${capY}%`, transform: 'translateY(-50%)' }}>
                          <span
                            className={`inline-block rounded px-2 py-1 font-extrabold leading-tight shadow ${
                              s.captionStyle === 'karaoke-box'
                                ? 'bg-black/75 text-white'
                                : s.captionStyle === 'minimal-clean'
                                ? 'bg-transparent text-white drop-shadow'
                                : 'bg-black/45 text-white'
                            } ${upper ? 'uppercase tracking-wide' : ''}`}
                            style={{ fontSize: `${Math.round(13 * (sizePct / 100))}px` }}
                          >
                            Sample{' '}
                            <span style={{ color: highlight }}>caption</span>{' '}
                            preview
                          </span>
                        </div>
                        <div className="absolute left-2 top-2 flex gap-1">
                          {Boolean(s.autoZoomEnabled) && (
                            <span className="rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              Zoom {String(s.zoomIntensity || 1.1)}x
                            </span>
                          )}
                          {Boolean(s.flashEnabled) && (
                            <span className="rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                              Flash
                            </span>
                          )}
                          {Boolean(s.shakeEnabled) && (
                            <span className="rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                              Shake
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div className="rounded-xl bg-[#0D1117] p-3.5 text-slate-100">
                  <div className="flex items-center justify-between text-[11px] text-sky-400">
                    <span className="uppercase">{String(draftTemplate.category || 'custom')}</span>
                    <span>{String(draftTemplate.aspectRatio || '9:16')} · {String(draftTemplate.videoMode || 'standard')}</span>
                  </div>
                  <h4 className="mt-1 text-base font-bold text-white">
                    {String(draftTemplate.name || 'Custom AI Template')}
                  </h4>
                  <p className="mt-1 text-xs text-slate-300">{String(draftTemplate.description || '')}</p>
                  {draftModelUsed && (
                    <span className="mt-2 inline-block rounded bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] text-sky-300">
                      Built with {draftModelUsed}
                    </span>
                  )}
                </div>

                {draftObservations.length > 0 && (
                  <div className="rounded-lg border border-sky-100 bg-sky-50/60 p-2.5 text-xs text-slate-700">
                    <p className="font-semibold text-sky-900">Reference Analysis Notes</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                      {draftObservations.map((obs, idx) => (
                        <li key={idx}>{obs}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {draftWarnings.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
                    Validated &amp; adjusted: {draftWarnings.join(' · ')}
                  </div>
                )}

                {draftRationale && (
                  <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">{draftRationale}</p>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {Object.entries((draftTemplate.settings as Record<string, unknown>) || {})
                    .slice(0, 8)
                    .map(([k, v]) => (
                      <span key={k} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                        <span className="font-semibold">{k}:</span> {String(v)}
                      </span>
                    ))}
                </div>

                <div className="mt-auto space-y-2 pt-3">
                  <button
                    type="button"
                    onClick={() =>
                      onApplyMarketplaceSettings(
                        String(draftTemplate.name || 'AI Template'),
                        (draftTemplate.settings as Record<string, unknown>) || {}
                      )
                    }
                    className="ui-btn-primary w-full rounded-lg px-4 py-2 text-xs font-semibold"
                  >
                    Apply in Studio
                  </button>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleSaveAiDraft('private')}
                      className="ui-btn-secondary rounded-lg px-2 py-1.5 text-[11px] font-semibold"
                    >
                      Save Private
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveAiDraft('public')}
                      className="ui-btn-secondary rounded-lg px-2 py-1.5 text-[11px] font-semibold"
                    >
                      Publish
                    </button>
                    <button
                      type="button"
                      onClick={handleExportDraftJson}
                      className="ui-btn-secondary rounded-lg px-2 py-1.5 text-[11px] font-semibold"
                    >
                      Export JSON
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
