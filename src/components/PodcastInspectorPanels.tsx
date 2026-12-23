import React, { useRef, useState } from 'react';
import {
  Camera,
  Captions,
  Check,
  Film,
  Image as ImageIcon,
  Loader2,
  Mic,
  Palette,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  Users,
  Volume2,
  Wand2,
} from 'lucide-react';
import type {
  AiExecutionMode,
  ColorGrade,
  PodcastBrandingPreset,
  PodcastBrollItem,
  PodcastCameraShotType,
  PodcastHighlightAnimation,
  PodcastShortProject,
  PodcastSpeaker,
  PodcastSubtitleFontFamily,
  PodcastTransitionType,
  PodcastWatermarkPlacement,
} from '../types';
import type { PodcastInspectorTabId, StudioToolItem } from '../lib/toolCatalog';
import { apiFetch, safeParseJson } from '../lib/api';
import { SFX_CATALOG } from '../data/sfxLibrary';
import { nextCinematicGlowColorSeed } from '../lib/cinematicGlow';
import { StudioToolSearchAndBrowser } from './StudioToolSystem';

export type PodcastInspectorTab = PodcastInspectorTabId;

interface PodcastInspectorPanelsProps {
  projectId: string;
  hasVideo: boolean;
  aiMode: AiExecutionMode;
  activeTab: PodcastInspectorTab;
  onTabChange: (tab: PodcastInspectorTab) => void;
  highlightedToolAnchor: string | null;
  onSelectCatalogTool: (tool: StudioToolItem) => void;
  speakers: PodcastSpeaker[];
  selectedSpeakerId: string;
  onSelectSpeaker: (id: string) => void;
  onUpdateSpeakers: (speakers: PodcastSpeaker[]) => void;
  onDetectFaces: () => void;
  detectingFaces: boolean;
  short: PodcastShortProject;
  currentTime: number;
  onUpdateShort: (patch: Partial<PodcastShortProject>) => void;
  selectedShotId: string | null;
  onSelectShot: (id: string | null) => void;
  selectedBrollId: string | null;
  onSelectBroll: (id: string | null) => void;
  selectedTurnId: string | null;
  onSelectTurn: (id: string | null) => void;
  brandingPresets: PodcastBrandingPreset[];
  onRefreshBrandingPresets: () => void;
  onNotifyError: (msg: string | null) => void;
}

interface StockSearchResultItem {
  id: string;
  title: string;
  provider: string;
  mediaKind: 'video' | 'image';
  previewThumbUrl: string;
  downloadUrl: string;
  attribution?: string;
}

const TABS: Array<{
  id: PodcastInspectorTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'speakers', label: 'Speakers', icon: Users },
  { id: 'camera', label: 'Camera', icon: Camera },
  { id: 'audio', label: 'Audio & FX', icon: Volume2 },
  { id: 'broll', label: 'B-Roll', icon: Film },
  { id: 'subtitles', label: 'Subtitles', icon: Captions },
  { id: 'branding', label: 'Brand & Copy', icon: Tag },
];

const COLOR_GRADES: Array<{ id: ColorGrade; label: string }> = [
  { id: 'none', label: 'Natural' },
  { id: 'studio-hd', label: 'Studio HD' },
  { id: 'ultra-4k', label: '4K Ultra' },
  { id: 'cinematic', label: 'Cinema' },
  { id: 'viral-hdr', label: 'HDR Pop' },
  { id: 'crisp-punch', label: 'Crisp' },
];

export const PodcastInspectorPanels: React.FC<PodcastInspectorPanelsProps> = ({
  projectId,
  hasVideo,
  aiMode,
  activeTab,
  onTabChange,
  highlightedToolAnchor,
  onSelectCatalogTool,
  speakers,
  selectedSpeakerId,
  onSelectSpeaker,
  onUpdateSpeakers,
  onDetectFaces,
  detectingFaces,
  short,
  currentTime,
  onUpdateShort,
  selectedShotId,
  onSelectShot,
  selectedBrollId,
  onSelectBroll,
  selectedTurnId,
  onSelectTurn,
  brandingPresets,
  onRefreshBrandingPresets,
  onNotifyError,
}) => {
  const [stockQuery, setStockQuery] = useState('');
  const [stockResults, setStockResults] = useState<StockSearchResultItem[]>([]);
  const [searchingStock, setSearchingStock] = useState(false);
  const [fetchingStockId, setFetchingStockId] = useState<string | null>(null);
  const [aiImagePrompt, setAiImagePrompt] = useState('');
  const [generatingImage, setGeneratingImage] = useState(false);
  const [uploadingBroll, setUploadingBroll] = useState(false);
  const [generatingMeta, setGeneratingMeta] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);

  const brollUploadRef = useRef<HTMLInputElement | null>(null);
  const logoUploadRef = useRef<HTMLInputElement | null>(null);

  const selectedSpeaker =
    speakers.find((s) => s.id === selectedSpeakerId) || speakers[0] || null;
  const selectedShot =
    short.shots.find((s) => s.id === selectedShotId) || short.shots[0] || null;
  const selectedBroll =
    short.broll.find((b) => b.id === selectedBrollId) || short.broll[0] || null;
  const selectedTurn =
    short.dialogue.find((d) => d.id === selectedTurnId) || short.dialogue[0] || null;

  const updateSpeaker = (id: string, patch: Partial<PodcastSpeaker>) => {
    onUpdateSpeakers(speakers.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const updateShot = (id: string, patch: Partial<PodcastShortProject['shots'][number]>) => {
    onUpdateShort({
      shots: short.shots.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const updateBrollItem = (id: string, patch: Partial<PodcastBrollItem>) => {
    onUpdateShort({
      broll: short.broll.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    });
  };

  const handleStockSearch = async () => {
    const q = stockQuery.trim();
    if (!q) return;
    setSearchingStock(true);
    onNotifyError(null);
    try {
      const res = await apiFetch(`/api/podcast/broll/search?q=${encodeURIComponent(q)}`);
      const data = await safeParseJson<{ items?: StockSearchResultItem[]; results?: StockSearchResultItem[]; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Stock search failed.');
      setStockResults(data.items || data.results || []);
    } catch (err) {
      onNotifyError(err instanceof Error ? err.message : 'Stock search failed.');
    } finally {
      setSearchingStock(false);
    }
  };

  const handleAttachStockItem = async (item: StockSearchResultItem) => {
    setFetchingStockId(item.id);
    onNotifyError(null);
    try {
      const res = await apiFetch(`/api/podcast/projects/${projectId}/broll/fetch-stock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          downloadUrl: item.downloadUrl,
          mediaKind: item.mediaKind,
        }),
      });
      const data = await safeParseJson<{ mediaUrl?: string; mediaKind?: 'video' | 'image'; error?: string }>(res);
      if (!res.ok || !data.mediaUrl) {
        throw new Error(data.error || 'Failed to download stock asset.');
      }
      const start = Number(Math.max(short.startTime, currentTime).toFixed(2));
      const end = Number(Math.min(short.endTime, start + 4).toFixed(2));
      const created: PodcastBrollItem = {
        id: `broll_${Date.now()}`,
        start,
        end: Math.max(start + 1.5, end),
        topic: item.title || stockQuery || 'B-Roll Cutaway',
        query: stockQuery || item.title,
        reason: `Added from ${item.provider}`,
        sourceType: 'stock',
        mediaUrl: data.mediaUrl,
        mediaKind: data.mediaKind || item.mediaKind,
        previewThumbUrl: item.previewThumbUrl,
        stockProvider: item.provider,
        attribution: item.attribution,
        transitionDuration: 0.25,
        enabled: true,
      };
      onUpdateShort({ broll: [...short.broll, created] });
      onSelectBroll(created.id);
    } catch (err) {
      onNotifyError(err instanceof Error ? err.message : 'Failed to attach stock media.');
    } finally {
      setFetchingStockId(null);
    }
  };

  const handleGenerateAiBroll = async () => {
    const prompt = aiImagePrompt.trim();
    if (!prompt) return;
    setGeneratingImage(true);
    onNotifyError(null);
    try {
      const res = await apiFetch(`/api/podcast/projects/${projectId}/broll/generate-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, aiMode }),
      });
      const data = await safeParseJson<{ mediaUrl?: string; error?: string }>(res);
      if (!res.ok || !data.mediaUrl) {
        throw new Error(data.error || 'AI B-Roll generation failed.');
      }
      const start = Number(Math.max(short.startTime, currentTime).toFixed(2));
      const created: PodcastBrollItem = {
        id: `broll_ai_${Date.now()}`,
        start,
        end: Number(Math.min(short.endTime, start + 4).toFixed(2)),
        topic: prompt.slice(0, 48),
        query: prompt,
        reason: 'AI generated 9:16 visual cutaway',
        sourceType: 'ai-image',
        mediaUrl: data.mediaUrl,
        mediaKind: 'image',
        transitionDuration: 0.3,
        enabled: true,
      };
      onUpdateShort({ broll: [...short.broll, created] });
      onSelectBroll(created.id);
      setAiImagePrompt('');
    } catch (err) {
      onNotifyError(err instanceof Error ? err.message : 'AI B-Roll generation failed.');
    } finally {
      setGeneratingImage(false);
    }
  };

  const handleUploadBrollFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingBroll(true);
    onNotifyError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiFetch(`/api/podcast/projects/${projectId}/broll/upload`, {
        method: 'POST',
        body: form,
      });
      const data = await safeParseJson<{ mediaUrl?: string; mediaKind?: 'video' | 'image'; error?: string }>(res);
      if (!res.ok || !data.mediaUrl) {
        throw new Error(data.error || 'B-roll upload failed.');
      }
      const start = Number(Math.max(short.startTime, currentTime).toFixed(2));
      const created: PodcastBrollItem = {
        id: `broll_up_${Date.now()}`,
        start,
        end: Number(Math.min(short.endTime, start + 4).toFixed(2)),
        topic: file.name.replace(/\.[^.]+$/, ''),
        query: file.name,
        reason: 'Uploaded custom B-roll',
        sourceType: 'uploaded',
        mediaUrl: data.mediaUrl,
        mediaKind: data.mediaKind || 'video',
        transitionDuration: 0.25,
        enabled: true,
      };
      onUpdateShort({ broll: [...short.broll, created] });
      onSelectBroll(created.id);
    } catch (err) {
      onNotifyError(err instanceof Error ? err.message : 'B-roll upload failed.');
    } finally {
      setUploadingBroll(false);
    }
  };

  const handleGenerateCopy = async () => {
    setGeneratingMeta(true);
    onNotifyError(null);
    try {
      const res = await apiFetch(`/api/podcast/projects/${projectId}/generate-metadata`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ short, aiMode }),
      });
      const data = await safeParseJson<{
        title?: string;
        hook?: string;
        socialCaption?: string;
        hashtags?: string[];
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Metadata generation failed.');
      onUpdateShort({
        ...(data.title ? { title: data.title } : {}),
        ...(data.hook ? { hook: data.hook } : {}),
        ...(data.socialCaption ? { socialCaption: data.socialCaption } : {}),
        ...(data.hashtags ? { hashtags: data.hashtags } : {}),
      });
    } catch (err) {
      onNotifyError(err instanceof Error ? err.message : 'Could not generate metadata.');
    } finally {
      setGeneratingMeta(false);
    }
  };

  const handleSaveBrandingPreset = async () => {
    const name = newPresetName.trim();
    if (!name) return;
    setSavingPreset(true);
    onNotifyError(null);
    try {
      const res = await apiFetch('/api/podcast/branding-presets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, watermark: short.watermark }),
      });
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Could not save branding preset.');
      setNewPresetName('');
      onRefreshBrandingPresets();
    } catch (err) {
      onNotifyError(err instanceof Error ? err.message : 'Failed to save branding preset.');
    } finally {
      setSavingPreset(false);
    }
  };

  const handleDeleteBrandingPreset = async (presetId: string) => {
    try {
      await apiFetch(`/api/podcast/branding-presets/${presetId}`, { method: 'DELETE' });
      onRefreshBrandingPresets();
    } catch {
      // ignore
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateShort({
          watermark: { ...short.watermark, enabled: true, logoDataUrl: reader.result },
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const ringClass = (anchorId: string) =>
    highlightedToolAnchor === anchorId
      ? 'border-[#1599D6] ring-2 ring-[#1599D6]/35 bg-[#FFFFFF]'
      : 'border-[#E3EAF1] bg-[#FFFFFF]';

  return (
    <div className="rounded-2xl border border-[#E3EAF1] bg-[#F5F8FC] p-4 space-y-4">
      {/* Top Row: Tool Search + Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E3EAF1] pb-3">
        <div className="flex flex-wrap gap-1">
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                  active
                    ? 'bg-[#1599D6] text-white shadow-sm'
                    : 'bg-[#FFFFFF] text-[#334155] hover:text-[#172033] border border-[#E3EAF1]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
        <div className="w-full sm:w-56">
          <StudioToolSearchAndBrowser
            studio="podcast"
            compact
            activeTabId={activeTab}
            onSelectTool={onSelectCatalogTool}
          />
        </div>
      </div>

      {/* TAB 1: SPEAKERS */}
      {activeTab === 'speakers' && (
        <div id="tool-podcast-speakers" className={`rounded-xl border p-4 space-y-4 ${ringClass('tool-podcast-speakers')}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-[#172033]">Speakers &amp; Stage Framing</h3>
              <p className="text-[11px] text-[#718096]">
                Tune anchor X/Y/Zoom close-ups for each host or guest.
              </p>
            </div>
            {hasVideo && (
              <button
                type="button"
                onClick={onDetectFaces}
                disabled={detectingFaces}
                className="ui-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {detectingFaces ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {detectingFaces ? 'Detecting Faces...' : 'Auto-Detect Speaker Faces'}
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {speakers.map((spk) => (
              <button
                key={spk.id}
                type="button"
                onClick={() => onSelectSpeaker(spk.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer flex items-center gap-1.5 ${
                  selectedSpeaker?.id === spk.id
                    ? 'bg-[#1599D6] border-[#1599D6] text-white'
                    : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: spk.accentColor || '#8B5CF6' }}
                />
                {spk.label}
              </button>
            ))}
          </div>

          {selectedSpeaker && (
            <div className="space-y-3 pt-2 border-t border-[#E3EAF1]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[#334155]">Speaker Label</span>
                  <input
                    type="text"
                    value={selectedSpeaker.label}
                    onChange={(e) => updateSpeaker(selectedSpeaker.id, { label: e.target.value })}
                    className="w-full h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 text-[#172033]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#334155]">Role</span>
                  <input
                    type="text"
                    value={selectedSpeaker.role || ''}
                    placeholder="Host / Guest"
                    onChange={(e) => updateSpeaker(selectedSpeaker.id, { role: e.target.value })}
                    className="w-full h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 text-[#172033]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="flex justify-between text-[#334155]">
                    <span>Anchor X</span>
                    <span className="font-mono text-[#1599D6]">
                      {Math.round(selectedSpeaker.regionX * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0.1}
                    max={0.9}
                    step={0.01}
                    value={selectedSpeaker.regionX}
                    onChange={(e) =>
                      updateSpeaker(selectedSpeaker.id, { regionX: Number(e.target.value) })
                    }
                    className="w-full accent-[#1599D6]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="flex justify-between text-[#334155]">
                    <span>Anchor Y</span>
                    <span className="font-mono text-[#1599D6]">
                      {Math.round(selectedSpeaker.regionY * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0.1}
                    max={0.9}
                    step={0.01}
                    value={selectedSpeaker.regionY}
                    onChange={(e) =>
                      updateSpeaker(selectedSpeaker.id, { regionY: Number(e.target.value) })
                    }
                    className="w-full accent-[#1599D6]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="flex justify-between text-[#334155]">
                    <span>Close-up Zoom</span>
                    <span className="font-mono text-[#1599D6]">
                      {selectedSpeaker.regionZoom.toFixed(2)}×
                    </span>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={3.2}
                    step={0.05}
                    value={selectedSpeaker.regionZoom}
                    onChange={(e) =>
                      updateSpeaker(selectedSpeaker.id, { regionZoom: Number(e.target.value) })
                    }
                    className="w-full accent-[#1599D6]"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CAMERA */}
      {activeTab === 'camera' && (
        <div className="space-y-3">
          <div id="tool-podcast-camera" className={`rounded-xl border p-4 space-y-3 ${ringClass('tool-podcast-camera')}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-[#172033]">Auto Camera Cuts &amp; Face Tracking</h3>
                <p className="text-[11px] text-[#718096]">
                  Control dynamic push-in zoom and camera shot transitions.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-[#172033] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(short.fx.faceTrackingZoom)}
                  onChange={(e) =>
                    onUpdateShort({ fx: { ...short.fx, faceTrackingZoom: e.target.checked } })
                  }
                  className="accent-[#1599D6] w-4 h-4"
                />
                Face-Track Push Zoom
              </label>
            </div>

            {short.fx.faceTrackingZoom && (
              <label className="block space-y-1 text-xs">
                <span className="flex justify-between text-[#334155]">
                  <span>Auto Zoom Intensity</span>
                  <span className="font-mono text-[#1599D6]">
                    {Math.round((short.fx.autoZoomIntensity ?? 0.12) * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={0.28}
                  step={0.01}
                  value={short.fx.autoZoomIntensity ?? 0.12}
                  onChange={(e) =>
                    onUpdateShort({
                      fx: { ...short.fx, autoZoomIntensity: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-[#1599D6]"
                />
              </label>
            )}
          </div>

          {selectedShot && (
            <div
              id="tool-podcast-shot-edit"
              className={`rounded-xl border p-4 space-y-3 ${ringClass('tool-podcast-shot-edit')}`}
            >
              <h4 className="text-xs font-bold text-[#172033]">Selected Camera Shot</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[#334155]">Shot Mode</span>
                  <select
                    value={selectedShot.shotType}
                    onChange={(e) =>
                      updateShot(selectedShot.id, {
                        shotType: e.target.value as PodcastCameraShotType,
                      })
                    }
                    className="w-full h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2 text-[#172033]"
                  >
                    <option value="single-closeup">Single Close-Up</option>
                    <option value="two-speaker">Two-Speaker Split</option>
                    <option value="alternating">Alternating</option>
                    <option value="full-frame">Full Frame</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[#334155]">Primary Speaker</span>
                  <select
                    value={selectedShot.primarySpeakerId}
                    onChange={(e) =>
                      updateShot(selectedShot.id, { primarySpeakerId: e.target.value })
                    }
                    className="w-full h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2 text-[#172033]"
                  >
                    {speakers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[#334155]">Transition</span>
                  <select
                    value={selectedShot.transition}
                    onChange={(e) =>
                      updateShot(selectedShot.id, {
                        transition: e.target.value as PodcastTransitionType,
                      })
                    }
                    className="w-full h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2 text-[#172033]"
                  >
                    <option value="cut">Hard Cut</option>
                    <option value="crossfade">Crossfade</option>
                    <option value="zoom-in">Zoom In</option>
                  </select>
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AUDIO & FX */}
      {activeTab === 'audio' && (
        <div className="space-y-3">
          <div
            id="tool-podcast-voice-polish"
            className={`rounded-xl border p-4 space-y-3 ${ringClass('tool-podcast-voice-polish')}`}
          >
            <h3 className="text-xs font-bold text-[#172033] flex items-center gap-1.5">
              <Mic className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
              Voice Polish, Silence Removal &amp; Leveling
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="flex justify-between text-[#334155]">
                  <span>Voice Gain</span>
                  <span className="font-mono text-[#1599D6]">
                    {Math.round((short.fx.audioGain ?? 1) * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  min={0.2}
                  max={2}
                  step={0.05}
                  value={short.fx.audioGain ?? 1}
                  onChange={(e) =>
                    onUpdateShort({ fx: { ...short.fx, audioGain: Number(e.target.value) } })
                  }
                  className="w-full accent-[#1599D6]"
                />
              </label>
              <label className="space-y-1">
                <span className="flex justify-between text-[#334155]">
                  <span>Noise Reduction</span>
                  <span className="font-mono text-[#1599D6]">
                    {Math.round((short.fx.noiseReduction ?? 0) * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={short.fx.noiseReduction ?? 0}
                  onChange={(e) =>
                    onUpdateShort({
                      fx: { ...short.fx, noiseReduction: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-[#1599D6]"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-3 text-xs">
              {[
                { key: 'voiceEnhance' as const, label: 'Voice Presence EQ' },
                { key: 'autoLevel' as const, label: 'Broadcast Auto-Level' },
                { key: 'removeSilence' as const, label: 'Auto Cut Dead Air' },
              ].map((opt) => (
                <label
                  key={opt.key}
                  className="inline-flex items-center gap-1.5 text-[#172033] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(short.fx[opt.key])}
                    onChange={(e) =>
                      onUpdateShort({ fx: { ...short.fx, [opt.key]: e.target.checked } })
                    }
                    className="accent-[#1599D6]"
                  />
                  {opt.label}
                </label>
              ))}
            </div>
          </div>

          <div
            id="tool-podcast-bgm"
            className={`rounded-xl border p-4 space-y-3 ${ringClass('tool-podcast-bgm')}`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#172033]">Background Music &amp; Ducking</span>
              <input
                type="checkbox"
                checked={Boolean(short.fx.backgroundMusicEnabled)}
                onChange={(e) =>
                  onUpdateShort({
                    fx: {
                      ...short.fx,
                      backgroundMusicEnabled: e.target.checked,
                      backgroundMusicTrack: e.target.checked ? 'joyful-chess' : 'none',
                    },
                  })
                }
                className="accent-[#1599D6] w-4 h-4"
              />
            </div>
            {short.fx.backgroundMusicEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="flex justify-between text-[#334155]">
                    <span>Music Volume</span>
                    <span className="font-mono text-[#1599D6]">
                      {Math.round((short.fx.backgroundMusicVolume ?? 0.18) * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0.05}
                    max={0.8}
                    step={0.02}
                    value={short.fx.backgroundMusicVolume ?? 0.18}
                    onChange={(e) =>
                      onUpdateShort({
                        fx: { ...short.fx, backgroundMusicVolume: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-[#1599D6]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="flex justify-between text-[#334155]">
                    <span>Voice Sidechain Ducking</span>
                    <span className="font-mono text-[#1599D6]">
                      {Math.round((short.fx.bgmDucking ?? 0.65) * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={short.fx.bgmDucking ?? 0.65}
                    onChange={(e) =>
                      onUpdateShort({
                        fx: { ...short.fx, bgmDucking: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-[#1599D6]"
                  />
                </label>
              </div>
            )}
          </div>

          <div
            id="tool-podcast-sfx"
            className={`rounded-xl border p-4 space-y-2.5 ${ringClass('tool-podcast-sfx')}`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#172033]">Sound Effects Timeline</span>
              <button
                type="button"
                onClick={() => {
                  const first = SFX_CATALOG[0];
                  const cue = {
                    id: `psfx_${Date.now()}`,
                    sfxId: first?.id || 'boom',
                    name: first?.label || 'Impact Boom',
                    start: Number(Math.max(short.startTime, currentTime).toFixed(2)),
                    volume: 0.9,
                  };
                  onUpdateShort({
                    fx: {
                      ...short.fx,
                      sfxEnabled: true,
                      sfxCues: [...(short.fx.sfxCues || []), cue],
                    },
                  });
                }}
                className="ui-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                Add SFX at Playhead
              </button>
            </div>
            {(short.fx.sfxCues || []).length > 0 && (
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {(short.fx.sfxCues || []).map((cue) => (
                  <div
                    key={cue.id}
                    className="flex items-center justify-between rounded-lg bg-[#F5F8FC] border border-[#E3EAF1] px-2.5 py-1 text-[11px]"
                  >
                    <span className="text-[#172033] truncate">
                      {cue.name} @ {cue.start.toFixed(1)}s
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShort({
                          fx: {
                            ...short.fx,
                            sfxCues: (short.fx.sfxCues || []).filter((c) => c.id !== cue.id),
                          },
                        })
                      }
                      className="text-[#718096] hover:text-red-800 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div
            id="tool-podcast-color"
            className={`rounded-xl border p-4 space-y-2.5 ${ringClass('tool-podcast-color')}`}
          >
            <h4 className="text-xs font-bold text-[#172033] flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
              Color Grading &amp; Clarity
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {COLOR_GRADES.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onUpdateShort({ fx: { ...short.fx, colorGrade: g.id } })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                    (short.fx.colorGrade || 'none') === g.id
                      ? 'bg-[#1599D6] border-[#1599D6] text-white'
                      : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: B-ROLL */}
      {activeTab === 'broll' && (
        <div
          id="tool-podcast-broll"
          className={`rounded-xl border p-4 space-y-4 ${ringClass('tool-podcast-broll')}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-[#172033]">B-Roll Cutaways &amp; Stock Search</h3>
              <p className="text-[11px] text-[#718096]">
                Search stock media, generate AI 9:16 images, or upload custom cutaways.
              </p>
            </div>
            <button
              type="button"
              onClick={() => brollUploadRef.current?.click()}
              disabled={uploadingBroll}
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {uploadingBroll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              Upload B-Roll
            </button>
            <input
              ref={brollUploadRef}
              type="file"
              accept="video/*,image/*"
              onChange={handleUploadBrollFile}
              className="hidden"
            />
          </div>

          {/* Stock Search */}
          <div className="flex gap-2">
            <div className="flex-1 flex items-center gap-2 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5">
              <Search className="w-3.5 h-3.5 text-[#718096]" aria-hidden="true" />
              <input
                type="text"
                value={stockQuery}
                onChange={(e) => setStockQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void handleStockSearch()}
                placeholder="Search Pexels, Pixabay, Wikimedia B-roll..."
                className="w-full h-8 bg-transparent text-xs text-[#172033] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleStockSearch()}
              disabled={searchingStock}
              className="ui-btn-primary px-3 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {searchingStock ? 'Searching...' : 'Search'}
            </button>
          </div>

          {stockResults.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
              {stockResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleAttachStockItem(item)}
                  disabled={Boolean(fetchingStockId)}
                  className="group relative rounded-lg overflow-hidden border border-[#E3EAF1] bg-[#F5F8FC] text-left cursor-pointer hover:border-[#1599D6]"
                >
                  <img
                    src={item.previewThumbUrl}
                    alt={item.title}
                    className="w-full h-20 object-cover opacity-80 group-hover:opacity-100"
                  />
                  <div className="p-1.5 text-[10px] text-[#172033] truncate">
                    {fetchingStockId === item.id ? 'Downloading...' : item.title || item.provider}
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* AI B-Roll Image */}
          <div className="flex gap-2">
            <input
              type="text"
              value={aiImagePrompt}
              onChange={(e) => setAiImagePrompt(e.target.value)}
              placeholder="Generate AI 9:16 visual prompt (e.g. neon recording studio)..."
              className="flex-1 h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 text-xs text-[#172033] focus:outline-none focus:border-[#1599D6]"
            />
            <button
              type="button"
              onClick={() => void handleGenerateAiBroll()}
              disabled={generatingImage || !aiImagePrompt.trim()}
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {generatingImage ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
              )}
              AI Image
            </button>
          </div>

          {selectedBroll && (
            <div className="rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="font-semibold text-[#172033] truncate">
                  Active B-Roll: {selectedBroll.topic}
                </div>
                <div className="text-[11px] font-mono text-[#718096]">
                  {selectedBroll.start.toFixed(1)}s → {selectedBroll.end.toFixed(1)}s
                </div>
              </div>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedBroll.enabled}
                  onChange={(e) =>
                    updateBrollItem(selectedBroll.id, { enabled: e.target.checked })
                  }
                  className="accent-[#1599D6]"
                />
                Enabled
              </label>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: SUBTITLES */}
      {activeTab === 'subtitles' && (
        <div
          id="tool-podcast-subtitles"
          className={`rounded-xl border p-4 space-y-3 ${ringClass('tool-podcast-subtitles')}`}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-[#172033]">Karaoke Subtitles &amp; Glow</h3>
            <label className="inline-flex items-center gap-1.5 text-xs text-[#172033] cursor-pointer">
              <input
                type="checkbox"
                checked={short.subtitles.enabled}
                onChange={(e) =>
                  onUpdateShort({
                    subtitles: { ...short.subtitles, enabled: e.target.checked },
                  })
                }
                className="accent-[#1599D6]"
              />
              Show Subtitles
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="text-[#334155]">Font Family</span>
              <select
                value={short.subtitles.fontFamily}
                onChange={(e) =>
                  onUpdateShort({
                    subtitles: {
                      ...short.subtitles,
                      fontFamily: e.target.value as PodcastSubtitleFontFamily,
                    },
                  })
                }
                className="w-full h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2 text-[#172033]"
              >
                <option value="Noto Sans">Noto Sans</option>
                <option value="Poppins">Poppins</option>
                <option value="Bebas Neue">Bebas Neue</option>
                <option value="Barlow Condensed">Barlow Condensed</option>
                <option value="Liberation Sans">Liberation Sans</option>
                <option value="Liberation Serif">Liberation Serif</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[#334155]">Highlight Motion</span>
              <select
                value={short.subtitles.highlightAnimation}
                onChange={(e) =>
                  onUpdateShort({
                    subtitles: {
                      ...short.subtitles,
                      highlightAnimation: e.target.value as PodcastHighlightAnimation,
                    },
                  })
                }
                className="w-full h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2 text-[#172033]"
              >
                <option value="karaoke-color">Karaoke Color</option>
                <option value="karaoke-pop">Karaoke Pop</option>
                <option value="karaoke-glow">Karaoke Glow</option>
                <option value="word-fill">Word Fill</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="flex justify-between text-[#334155]">
                <span>Vertical Y</span>
                <span className="font-mono text-[#1599D6]">
                  {Math.round(short.subtitles.verticalPosPct)}%
                </span>
              </span>
              <input
                type="range"
                min={14}
                max={88}
                step={1}
                value={short.subtitles.verticalPosPct}
                onChange={(e) =>
                  onUpdateShort({
                    subtitles: {
                      ...short.subtitles,
                      verticalPosPct: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-[#1599D6]"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateShort({
                  subtitles: {
                    ...short.subtitles,
                    glowEnabled: true,
                    dynamicWordColors: true,
                    colorSeed: nextCinematicGlowColorSeed(short.subtitles.colorSeed),
                    cinematicGlowMix: true,
                    newColorGlowMix: false,
                  },
                })
              }
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer"
            >
              <Wand2 className="w-3 h-3 text-[#1599D6]" aria-hidden="true" />
              Cinematic AE Glow
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateShort({
                  subtitles: {
                    ...short.subtitles,
                    glowEnabled: true,
                    dynamicWordColors: true,
                    colorSeed: nextCinematicGlowColorSeed(short.subtitles.colorSeed),
                    newColorGlowMix: true,
                    cinematicGlowMix: false,
                  },
                })
              }
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-amber-700" aria-hidden="true" />
              Dual-Color Glow Mix
            </button>
          </div>

          {selectedTurn && (
            <label className="block space-y-1 text-xs pt-2 border-t border-[#E3EAF1]">
              <span className="text-[#334155]">
                Edit Selected Dialogue Turn ({selectedTurn.start.toFixed(1)}s –{' '}
                {selectedTurn.end.toFixed(1)}s)
              </span>
              <textarea
                rows={2}
                value={selectedTurn.text}
                onChange={(e) => {
                  const nextText = e.target.value;
                  onUpdateShort({
                    dialogue: short.dialogue.map((d) =>
                      d.id === selectedTurn.id ? { ...d, text: nextText } : d
                    ),
                  });
                }}
                onSelect={() => onSelectTurn(selectedTurn.id)}
                className="w-full rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] p-2 text-xs text-[#172033] focus:outline-none focus:border-[#1599D6]"
              />
            </label>
          )}
        </div>
      )}

      {/* TAB 6: BRANDING & COPY */}
      {activeTab === 'branding' && (
        <div className="space-y-3">
          <div
            id="tool-podcast-ai-copy"
            className={`rounded-xl border p-4 space-y-3 ${ringClass('tool-podcast-ai-copy')}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#172033]">AI Title, Hook &amp; Social Copy</h3>
              <button
                type="button"
                onClick={() => void handleGenerateCopy()}
                disabled={generatingMeta}
                className="ui-btn-primary inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {generatingMeta ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {generatingMeta ? 'Writing...' : 'Generate AI Copy'}
              </button>
            </div>
            <input
              type="text"
              value={short.title}
              onChange={(e) => onUpdateShort({ title: e.target.value })}
              placeholder="Short title"
              className="w-full h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 text-xs text-[#172033]"
            />
            {short.socialCaption && (
              <textarea
                rows={2}
                value={short.socialCaption}
                onChange={(e) => onUpdateShort({ socialCaption: e.target.value })}
                className="w-full rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] p-2 text-xs text-[#172033]"
              />
            )}
          </div>

          <div
            id="tool-podcast-watermark"
            className={`rounded-xl border p-4 space-y-3 ${ringClass('tool-podcast-watermark')}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#172033]">Watermark &amp; Brand Kit</h3>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#172033] cursor-pointer">
                <input
                  type="checkbox"
                  checked={short.watermark.enabled}
                  onChange={(e) =>
                    onUpdateShort({
                      watermark: { ...short.watermark, enabled: e.target.checked },
                    })
                  }
                  className="accent-[#1599D6]"
                />
                Enable Watermark
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <input
                type="text"
                value={short.watermark.podcastName}
                onChange={(e) =>
                  onUpdateShort({
                    watermark: { ...short.watermark, podcastName: e.target.value },
                  })
                }
                placeholder="Show Name"
                className="h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 text-[#172033]"
              />
              <input
                type="text"
                value={short.watermark.socialHandle}
                onChange={(e) =>
                  onUpdateShort({
                    watermark: { ...short.watermark, socialHandle: e.target.value },
                  })
                }
                placeholder="@handle"
                className="h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 text-[#172033]"
              />
              <select
                value={short.watermark.position}
                onChange={(e) =>
                  onUpdateShort({
                    watermark: {
                      ...short.watermark,
                      position: e.target.value as PodcastWatermarkPlacement,
                    },
                  })
                }
                className="h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2 text-[#172033]"
              >
                <option value="above-subtitles">Above Subtitles</option>
                <option value="below-subtitles">Below Subtitles</option>
                <option value="bottom-center">Bottom Center</option>
                <option value="top-left">Top Left</option>
                <option value="top-right">Top Right</option>
                <option value="bottom-left">Bottom Left</option>
                <option value="bottom-right">Bottom Right</option>
                <option value="custom">Custom (X / Y)</option>
              </select>
            </div>

            {(() => {
              const fallbackPos = (() => {
                switch (short.watermark.position) {
                  case 'top-left':
                    return { x: 8, y: 6 };
                  case 'top-right':
                    return { x: 92, y: 6 };
                  case 'bottom-left':
                    return { x: 8, y: 94 };
                  case 'bottom-right':
                    return { x: 92, y: 94 };
                  case 'above-subtitles':
                    return { x: 50, y: Math.max(6, Math.round(short.subtitles.verticalPosPct - 6)) };
                  case 'below-subtitles':
                    return { x: 50, y: Math.min(94, Math.round(short.subtitles.verticalPosPct + 6)) };
                  default:
                    return { x: 50, y: 92 };
                }
              })();
              const wmX =
                typeof short.watermark.x === 'number'
                  ? Math.max(0, Math.min(100, short.watermark.x))
                  : fallbackPos.x;
              const wmY =
                typeof short.watermark.y === 'number'
                  ? Math.max(0, Math.min(100, short.watermark.y))
                  : fallbackPos.y;
              return (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#334155]">Position X</span>
                      <span className="font-mono tabular-nums text-[#718096]">{Math.round(wmX)}%</span>
                    </div>
                    <input
                      type="range"
                      aria-label="Podcast logo horizontal position X"
                      min={0}
                      max={100}
                      step={0.5}
                      value={wmX}
                      onChange={(e) =>
                        onUpdateShort({
                          watermark: {
                            ...short.watermark,
                            position: 'custom',
                            x: Number(e.target.value),
                            y: wmY,
                          },
                        })
                      }
                      className="w-full accent-[#1599D6] cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#334155]">Position Y</span>
                      <span className="font-mono tabular-nums text-[#718096]">{Math.round(wmY)}%</span>
                    </div>
                    <input
                      type="range"
                      aria-label="Podcast logo vertical position Y"
                      min={0}
                      max={100}
                      step={0.5}
                      value={wmY}
                      onChange={(e) =>
                        onUpdateShort({
                          watermark: {
                            ...short.watermark,
                            position: 'custom',
                            x: wmX,
                            y: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full accent-[#1599D6] cursor-pointer"
                    />
                  </div>
                </div>
              );
            })()}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => logoUploadRef.current?.click()}
                className="ui-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                {short.watermark.logoDataUrl ? 'Replace Logo PNG' : 'Upload Logo PNG'}
              </button>
              <input
                ref={logoUploadRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoUpload}
                className="hidden"
              />
              {short.watermark.logoDataUrl && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateShort({ watermark: { ...short.watermark, logoDataUrl: undefined } })
                  }
                  className="text-xs text-red-700 hover:text-red-800 cursor-pointer"
                >
                  Remove Logo
                </button>
              )}
            </div>

            {/* Saved Branding Presets */}
            <div className="pt-2 border-t border-[#E3EAF1] space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  placeholder="Save current branding as preset..."
                  className="flex-1 h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 text-xs text-[#172033]"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveBrandingPreset()}
                  disabled={savingPreset || !newPresetName.trim()}
                  className="ui-btn-secondary px-3 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingPreset ? 'Saving...' : 'Save Preset'}
                </button>
              </div>
              {brandingPresets.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {brandingPresets.map((bp) => (
                    <div
                      key={bp.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] px-2 py-1 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => onUpdateShort({ watermark: { ...bp.watermark } })}
                        className="text-[#172033] hover:text-[#172033] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3 h-3 text-[#1599D6]" aria-hidden="true" />
                        {bp.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteBrandingPreset(bp.id)}
                        className="text-[#718096] hover:text-red-800 cursor-pointer"
                        aria-label={`Delete ${bp.name}`}
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
