import React from 'react';
import {
  Activity,
  Bot,
  Cpu,
  Gamepad2,
  Layers,
  Mic,
  RefreshCw,
  Sliders,
  Sparkles,
  User,
  Video,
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

const AI_MODES: Array<{ id: AiExecutionMode; label: string; desc: string }> = [
  { id: 'normal', label: 'Normal (Fast Auto)', desc: 'Fast low-latency cloud routing with smart fallbacks' },
  { id: 'resilient', label: 'Resilient Auto', desc: 'Balances fast transcription with top multi-provider fallbacks' },
  { id: 'pro', label: 'Pro Quality', desc: 'Prioritizes highest accuracy reasoning & vision models' },
  { id: 'offline', label: 'Offline Local', desc: 'Zero cloud API calls; deterministic local DSP heuristics' },
];

const CONTENT_TYPES: Array<{
  id: StudioContentType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'gaming', label: 'Gaming', icon: Gamepad2 },
  { id: 'podcast', label: 'Podcast', icon: Mic },
  { id: 'talking-head', label: 'Talking Head', icon: User },
  { id: 'general', label: 'General', icon: Video },
];

const VIDEO_MODES: Array<{ id: VideoMode; label: string; desc: string }> = [
  { id: 'standard', label: 'Standard Clip', desc: 'Single-frame vertical/landscape clip editing' },
  { id: 'streamer', label: 'Streamer Split', desc: 'Top facecam + bottom gameplay split framing' },
  { id: 'gaming-hook', label: 'Gaming Hook Bar', desc: 'Full canvas with top viral gaming hook banner' },
];

export const StudioSettingsModal: React.FC<StudioSettingsModalProps> = ({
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
}) => {
  if (!open) return null;

  return (
    <div
      className="animate-ui-backdrop fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Studio & AI Settings"
        onClick={(e) => e.stopPropagation()}
        className="animate-ui-modal w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#312C56] bg-[#110F22] shadow-2xl shadow-black/90"
      >
        <div className="sticky top-0 z-10 px-5 py-4 border-b border-[#252142] bg-[#110F22]/95 backdrop-blur flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-violet-600/20 border border-violet-500/35 text-violet-300 flex items-center justify-center">
              <Sliders className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-white">Studio & AI Settings</h2>
              <p className="text-[11px] text-slate-400">
                Configure AI routing, provider quota health, workflow layout, and project reanalysis.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-8 h-8 rounded-lg border border-[#262244] bg-[#181530] text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* AI Execution Mode */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Bot className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                AI Execution Mode
              </label>
              {onOpenAiUsage && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAiUsage();
                  }}
                  className="text-[11px] font-semibold text-violet-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <Activity className="w-3 h-3" aria-hidden="true" />
                  Open AI Quota &amp; Usage Dashboard
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {AI_MODES.map((m) => {
                const active = aiMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!onAiModeChange}
                    onClick={() => onAiModeChange?.(m.id)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-60 ${
                      active
                        ? 'border-violet-500 bg-violet-600/15 ring-1 ring-violet-500/40'
                        : 'border-[#252142] bg-[#16132B] hover:border-violet-400/45'
                    }`}
                  >
                    <div className="text-xs font-semibold text-white">{m.label}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{m.desc}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Preferred Model & Live Provider Health */}
          <section className="rounded-xl border border-[#252142] bg-[#16132B]/80 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Cpu className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                Model Routing &amp; Provider Health
              </div>
              {onProbeModels && (
                <button
                  type="button"
                  onClick={onProbeModels}
                  disabled={probingModels}
                  className="ui-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${probingModels ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {probingModels ? 'Probing Providers...' : 'Probe Models'}
                </button>
              )}
            </div>

            {aiModels.length > 0 && onAiModelChange && (
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-400">Preferred AI Model</label>
                <select
                  value={aiModel}
                  onChange={(e) => onAiModelChange(e.target.value)}
                  className="w-full h-9 rounded-lg border border-[#2B264E] bg-[#0F0D1D] px-3 text-xs text-slate-100 focus:outline-none focus:border-violet-500"
                >
                  <option value="auto">Auto Best Available</option>
                  {aiModels.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label} ({opt.provider}) — {opt.status}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {aiProviderStatus && (
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                {[
                  { label: 'Gemini', active: Boolean(aiProviderStatus.hasGeminiKey) },
                  { label: 'Groq LPU', active: Boolean(aiProviderStatus.hasGroqKey) },
                  { label: 'OpenAI', active: Boolean(aiProviderStatus.hasOpenAiKey) },
                ].map((p) => (
                  <div
                    key={p.label}
                    className="rounded-lg border border-[#262244] bg-[#0F0D1D] px-2.5 py-1.5 flex items-center justify-between"
                  >
                    <span className="text-slate-300 font-medium">{p.label}</span>
                    <span
                      className={`font-semibold ${
                        p.active ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {p.active ? 'Ready' : 'Off'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Video Layout Mode & Content Preset */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                Project Video Mode
              </label>
              <div className="space-y-1.5">
                {VIDEO_MODES.map((vm) => (
                  <button
                    key={vm.id}
                    type="button"
                    disabled={!onSwitchVideoMode}
                    onClick={() => onSwitchVideoMode?.(vm.id)}
                    className={`w-full px-3 py-2 rounded-lg border text-left transition-all cursor-pointer disabled:opacity-60 ${
                      videoMode === vm.id
                        ? 'border-violet-500 bg-violet-600/15'
                        : 'border-[#252142] bg-[#16132B] hover:border-violet-400/45'
                    }`}
                  >
                    <div className="text-xs font-semibold text-white">{vm.label}</div>
                    <div className="text-[10px] text-slate-400">{vm.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                Content Workflow Focus
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {CONTENT_TYPES.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onContentTypeChange(id)}
                    className={`px-2.5 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-all ${
                      contentType === id
                        ? 'border-violet-500 bg-violet-600/20 text-white'
                        : 'border-[#252142] bg-[#16132B] text-slate-300 hover:border-violet-400/45'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 text-violet-300 shrink-0" aria-hidden="true" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>

              <label className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[#252142] bg-[#16132B] px-3 py-2 cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-white">Show All Specialty Tools</div>
                  <div className="text-[10px] text-slate-400">
                    Expose streamer split, gaming banner, and phonk skull options regardless of workflow
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={showAllSpecialtyTools}
                  onChange={(e) => onToggleShowAllSpecialtyTools(e.target.checked)}
                  className="accent-violet-500 w-4 h-4 cursor-pointer shrink-0"
                />
              </label>
            </div>
          </section>

          {/* Reanalyze Footer */}
          <div className="pt-3 border-t border-[#252142] flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onReanalyzeProject}
              disabled={reanalyzing}
              className="ui-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${reanalyzing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {reanalyzing ? 'Re-analyzing Video...' : 'Re-analyze Full Video & Clips'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="ui-btn-primary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
