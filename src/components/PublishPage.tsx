import React, { useCallback, useEffect, useState } from 'react';
import {
  Send,
  ShieldCheck,
  AlertCircle,
  Download,
  History,
  Unlink,
  ExternalLink,
} from 'lucide-react';
import type { ClipCandidate, ExportQuality, ExportRecord, VideoProject } from '../types';
import { ExportsView } from './ExportsView';
import { apiFetch, safeParseJson } from '../lib/api';

interface PlatformCapability {
  id: 'youtube' | 'instagram' | 'tiktok';
  name: string;
  description: string;
  envVarsRequired: string[];
  configured: boolean;
  supportsScheduling: boolean;
  limitations: string;
}

interface SocialAccount {
  id: string;
  platform: 'youtube' | 'instagram' | 'tiktok';
  handle: string;
  displayName: string;
  connectedAt: string;
}

interface PublishedPost {
  id: string;
  platform: string;
  exportFilename: string;
  title: string;
  status: string;
  platformUrl: string | null;
  error: string | null;
  createdAt: string;
}

interface PublishPageProps {
  exportsList: ExportRecord[];
  activeProject: VideoProject | null;
  projects: VideoProject[];
  currentUser: { id: string; name: string; email: string } | null;
  onBatchExportTop: (clips: ClipCandidate[], quality: ExportQuality) => Promise<void>;
  onDeleteExport: (exportId: string) => Promise<void>;
  onRequestSignIn: () => void;
}

export const PublishPage: React.FC<PublishPageProps> = ({
  exportsList,
  activeProject,
  projects,
  currentUser,
  onBatchExportTop,
  onDeleteExport,
  onRequestSignIn,
}) => {
  const [subView, setSubView] = useState<'publish' | 'exports'>('publish');
  const [platforms, setPlatforms] = useState<PlatformCapability[]>([]);
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [history, setHistory] = useState<PublishedPost[]>([]);
  const [selectedExportId, setSelectedExportId] = useState<string>('');
  const [selectedPlatform, setSelectedPlatform] = useState<'youtube' | 'instagram' | 'tiktok'>('youtube');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [caption, setCaption] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadPublishState = useCallback(async () => {
    const [pRes, aRes, hRes] = await Promise.all([
      apiFetch('/api/publish/platforms'),
      apiFetch('/api/publish/accounts'),
      apiFetch('/api/publish/history'),
    ]);
    const pData = await safeParseJson<{ ok?: boolean; platforms?: PlatformCapability[] }>(pRes);
    const aData = await safeParseJson<{ ok?: boolean; accounts?: SocialAccount[] }>(aRes);
    const hData = await safeParseJson<{ ok?: boolean; posts?: PublishedPost[] }>(hRes);
    if (pData?.ok && Array.isArray(pData.platforms)) setPlatforms(pData.platforms);
    if (aData?.ok && Array.isArray(aData.accounts)) setAccounts(aData.accounts);
    if (hData?.ok && Array.isArray(hData.posts)) setHistory(hData.posts);
  }, []);

  useEffect(() => {
    void loadPublishState();
  }, [loadPublishState, currentUser]);

  const handleDisconnect = async (platform: string) => {
    await apiFetch(`/api/publish/accounts/${platform}`, { method: 'DELETE' });
    void loadPublishState();
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequestSignIn();
      return;
    }
    const exp = exportsList.find((x) => x.id === selectedExportId);
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/publish/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: selectedPlatform,
          exportId: exp?.id || '',
          exportFilename: exp?.filename || '',
          title,
          description,
          caption,
        }),
      });
      const data = await safeParseJson<{ ok?: boolean; error?: string }>(res);
      if (!data?.ok) {
        setFeedback({ type: 'err', text: data?.error || 'Could not publish right now.' });
      } else {
        setFeedback({ type: 'ok', text: 'Published successfully.' });
      }
      void loadPublishState();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 animate-ui-enter">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-sky-600">
            Hope Clips Distribution
          </span>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-900">
            Publish &amp; Exports
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Download rendered MP4 exports or connect official OAuth accounts for YouTube Shorts, Instagram Reels, and TikTok.
          </p>
        </div>

        <div className="flex gap-1.5 rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setSubView('publish')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              subView === 'publish' ? 'bg-sky-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            Social Publish
          </button>
          <button
            type="button"
            onClick={() => setSubView('exports')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              subView === 'exports' ? 'bg-sky-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            Exports ({exportsList.length})
          </button>
        </div>
      </div>

      {subView === 'exports' ? (
        <div className="studio-canvas-dark rounded-2xl border border-slate-800 p-4">
          <ExportsView
            exportsList={exportsList}
            activeProject={activeProject}
            projects={projects}
            onBatchExportTop={onBatchExportTop}
            onDeleteExport={onDeleteExport}
          />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Official Platform OAuth Status */}
          <div className="grid gap-4 md:grid-cols-3">
            {platforms.map((p) => {
              const connected = accounts.find((a) => a.platform === p.id);
              return (
                <article
                  key={p.id}
                  className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-900">{p.name}</h2>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        connected
                          ? 'bg-emerald-50 text-emerald-700'
                          : p.configured
                          ? 'bg-sky-50 text-sky-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {connected ? 'Connected' : p.configured ? 'Ready' : 'Setup Needed'}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{p.description}</p>
                  {!p.configured && (
                    <p className="mt-3 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600">
                      Requires server env vars:{' '}
                      <span className="font-mono font-semibold text-slate-800">
                        {p.envVarsRequired.join(', ')}
                      </span>
                    </p>
                  )}
                  <p className="mt-2 flex-1 text-[11px] text-slate-500">{p.limitations}</p>
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    {connected ? (
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-800">@{connected.handle}</span>
                        <button
                          type="button"
                          onClick={() => void handleDisconnect(p.id)}
                          className="inline-flex items-center gap-1 text-rose-600 hover:underline"
                        >
                          <Unlink className="h-3 w-3" /> Disconnect
                        </button>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                        <ShieldCheck className="h-3.5 w-3.5 text-sky-600" />
                        Official OAuth only — passwords are never requested.
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Publish Composer */}
          <form
            onSubmit={handlePublish}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">Prepare Social Post</h2>
            {feedback && (
              <div
                className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                  feedback.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{feedback.text}</span>
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="pub-export" className="text-xs font-semibold text-slate-700">
                  Rendered Export
                </label>
                <select
                  id="pub-export"
                  value={selectedExportId}
                  onChange={(e) => setSelectedExportId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Select exported video...</option>
                  {exportsList.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.clipTitle || ex.projectTitle || ex.filename} ({ex.quality}, {ex.aspectRatio})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="pub-platform" className="text-xs font-semibold text-slate-700">
                  Destination Platform
                </label>
                <select
                  id="pub-platform"
                  value={selectedPlatform}
                  onChange={(e) => setSelectedPlatform(e.target.value as 'youtube' | 'instagram' | 'tiktok')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="youtube">YouTube Shorts</option>
                  <option value="instagram">Instagram Reels</option>
                  <option value="tiktok">TikTok</option>
                </select>
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="pub-title" className="text-xs font-semibold text-slate-700">
                  Video Title
                </label>
                <input
                  id="pub-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Catchy, accurate title..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="pub-caption" className="text-xs font-semibold text-slate-700">
                  Social Caption &amp; Hashtags
                </label>
                <input
                  id="pub-caption"
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="#shorts #hopeclips"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="pub-desc" className="text-xs font-semibold text-slate-700">
                Description
              </label>
              <textarea
                id="pub-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Context, links, credits..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="ui-btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                {submitting ? 'Checking OAuth...' : 'Publish Video'}
              </button>
            </div>
          </form>

          {/* Post History */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <History className="h-4 w-4 text-sky-600" />
              Publishing History
            </div>
            {history.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                No direct publish attempts yet. Exported MP4 files are available in the Exports tab.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {history.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                    <div>
                      <span className="font-semibold text-slate-900">{item.title || item.exportFilename || 'Untitled'}</span>
                      <span className="ml-2 uppercase text-slate-400">{item.platform}</span>
                      {item.error && <p className="text-[11px] text-amber-700">{item.error}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                        {item.status}
                      </span>
                      {item.platformUrl && (
                        <a
                          href={item.platformUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-600 hover:underline"
                        >
                          View <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
