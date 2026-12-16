import React from 'react';
import {
  Activity,
  Cpu,
  RefreshCw,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AiExecutionMode,
  AiModelOption,
  AiProviderStatus,
  StudioContentType,
  VideoMode,
} from '../../types';

interface StudioSettingsModalProps {
  open: boolean;
  onClose: () => void;
  aiMode: AiExecutionMode;
  onAiModeChange?: (mode: AiExecutionMode) => void;
  aiModels: AiModelOption[];
  aiModel: string;
  onAiModelChange?: (modelId: string) => void;
  aiProviderStatus?: AiProviderStatus;
  onProbeModels?: () => void;
  probingModels?: boolean;
  onOpenAiUsage?: () => void;
  videoMode: VideoMode;
  onSwitchVideoMode?: (mode: VideoMode) => void;
  contentType: StudioContentType;
  onContentTypeChange: (next: StudioContentType) => void;
  showAllSpecialtyTools: boolean;
  onToggleShowAllSpecialtyTools: (show: boolean) => void;
  onReanalyzeProject: () => void;
  reanalyzing: boolean;
}

const MODE_DESCRIPTIONS: Array<{
  id: AiExecutionMode;
  label: string;
  hint: string;
}> = [
  { id: 'normal', label: 'Normal', hint: 'Balanced speed & quality' },
  { id: 'pro', label: 'Pro', hint: 'Highest reasoning & hook depth' },
  { id: 'resilient', label: 'Hybrid', hint: 'Auto-fallback across healthy models' },
  { id: 'offline', label: 'Offline', hint: 'Local acoustic & heuristic only' },
];

export function StudioSettingsModal({
  open,
  onClose,
  aiMode,
  onAiModeChange,
  aiModels,
  aiModel,
  onAiModelChange,
  aiProviderStatus,
  onProbeModels,
  probingModels = false,
  onOpenAiUsage,
  videoMode,
  onSwitchVideoMode,
  contentType,
  onContentTypeChange,
  showAllSpecialtyTools,
  onToggleShowAllSpecialtyTools,
  onReanalyzeProject,
  reanalyzing,
}: StudioSettingsModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="studio-settings-modal-title"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[#2A2648] bg-[#100E1E] text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[#221E3D] bg-[#141227] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Sliders className="w-4 h-4 text-violet-400 shrink-0" aria-hidden="true" />
            <h2
              id="studio-settings-modal-title"
              className="text-sm font-semibold text-white truncate"
            >
              Studio &amp; AI Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close studio settings"
            className="p-1.5 rounded-lg border border-[#2B274B] bg-[#181531] text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto text-xs">
          {/* AI Execution Mode */}
          <div className="rounded-xl border border-[#221E3D] bg-[#141227] p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white inline-flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                <span>AI Execution Mode</span>
              </span>
              {aiProviderStatus?.activeBestModel && (
                <span className="text-[11px] font-mono text-emerald-300">
                  Best: {aiProviderStatus.activeBestModel}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {MODE_DESCRIPTIONS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onAiModeChange?.(m.id)}
                  className={`p-2 rounded-lg border text-left cursor-pointer transition-colors ${
                    aiMode === m.id
                      ? 'bg-violet-600/25 border-violet-400 text-white'
                      : 'bg-[#0E0C1D] border-[#262244] text-slate-300 hover:text-white'
                  }`}
                >
                  <p className="font-semibold text-xs">{m.label}</p>
                  <p className="text-[10px] text-slate-400 truncate">{m.hint}</p>
                </button>
              ))}
            </div>

            {/* AI Model Selection */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="studio-settings-ai-model"
                  className="text-[11px] font-medium text-slate-300"
                >
                  Preferred AI Model
                </label>
                {onProbeModels && (
                  <button
                    type="button"
                    disabled={probingModels}
                    onClick={onProbeModels}
                    className="text-[11px] text-violet-300 hover:text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${probingModels ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{probingModels ? 'Testing...' : 'Check Limits'}</span>
                  </button>
                )}
              </div>
              <select
                id="studio-settings-ai-model"
                value={aiModel}
                onChange={(e) => onAiModelChange?.(e.target.value)}
                className="w-full h-9 rounded-lg border border-[#2B274B] bg-[#0D0B1A] px-2.5 text-xs text-slate-100 focus:outline-none focus:border-violet-500 cursor-pointer"
              >
                <option value="auto">Auto (Healthy Priority Routing)</option>
                {aiModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.provider})
                    {m.status === 'limit_hit' ? ' · Rate Limited' : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Provider Health & Full Quota Dashboard */}
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-[#221E3D]">
              <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
                <span className={aiProviderStatus?.hasGeminiKey ? 'text-emerald-400' : 'text-slate-500'}>
                  Gemini {aiProviderStatus?.hasGeminiKey ? 'ON' : 'OFF'}
                </span>
                <span>·</span>
                <span className={aiProviderStatus?.hasOpenAiKey ? 'text-emerald-400' : 'text-slate-500'}>
                  OpenAI {aiProviderStatus?.hasOpenAiKey ? 'ON' : 'OFF'}
                </span>
                <span>·</span>
                <span className={aiProviderStatus?.hasGroqKey ? 'text-emerald-400' : 'text-slate-500'}>
                  Groq {aiProviderStatus?.hasGroqKey ? 'ON' : 'OFF'}
                </span>
              </div>

              {onOpenAiUsage && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAiUsage();
                  }}
                  className="h-7 px-2.5 rounded-md border border-[#2B274B] bg-[#181531] hover:border-violet-400/50 text-violet-200 hover:text-white inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer"
                >
                  <Activity className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                  <span>AI Usage &amp; Quotas</span>
                </button>
              )}
            </div>
          </div>

          {/* Workflow & Content Type Preferences */}
          <div className="rounded-xl border border-[#221E3D] bg-[#141227] p-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white">Content-Type Controls</span>
              <select
                aria-label="Content workflow type"
                value={contentType}
                onChange={(e) => onContentTypeChange(e.target.value as StudioContentType)}
                className="h-7 rounded-md border border-[#2B274B] bg-[#0D0B1A] px-2 text-xs text-slate-100 focus:outline-none focus:border-violet-500 cursor-pointer"
              >
                <option value="gaming">Gaming / Highlights</option>
                <option value="podcast">Podcast / Interviews</option>
                <option value="talking-head">Talking Head</option>
                <option value="general">General (Show All)</option>
              </select>
            </div>

            {onSwitchVideoMode && (
              <div className="flex items-center justify-between">
                <span className="text-slate-300">Project Engine Preset</span>
                <div className="flex items-center gap-1">
                  {([
                    { id: 'standard', label: 'Standard' },
                    { id: 'streamer', label: 'Streamer' },
                    { id: 'gaming-hook', label: 'Gaming' },
                  ] as Array<{ id: VideoMode; label: string }>).map((vm) => (
                    <button
                      key={vm.id}
                      type="button"
                      onClick={() => onSwitchVideoMode(vm.id)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer ${
                        videoMode === vm.id
                          ? 'bg-violet-600 border-violet-400 text-white'
                          : 'bg-[#0E0C1D] border-[#262244] text-slate-300 hover:text-white'
                      }`}
                    >
                      {vm.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer">
              <span className="text-slate-300">
                Always display specialty tools (Gaming Banners, Skull, Facecam Split)
              </span>
              <input
                type="checkbox"
                checked={showAllSpecialtyTools}
                onChange={(e) => onToggleShowAllSpecialtyTools(e.target.checked)}
                className="w-4 h-4 accent-violet-500 cursor-pointer"
              />
            </label>
          </div>

          {/* Project Re-Analysis */}
          <div className="flex items-center justify-between rounded-xl border border-[#221E3D] bg-[#141227] p-3">
            <div>
              <p className="font-semibold text-white">Re-run AI Clip Detection</p>
              <p className="text-[11px] text-slate-400">
                Re-scan the source video using the active AI mode and model.
              </p>
            </div>
            <button
              type="button"
              disabled={reanalyzing}
              onClick={() => {
                onReanalyzeProject();
                onClose();
              }}
              className="h-8 px-3 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{reanalyzing ? 'Scanning...' : 'Re-Analyze'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
