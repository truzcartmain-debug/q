import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Send,
  Mic,
  MicOff,
  Undo2,
  Redo2,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  Play,
  Code2,
} from 'lucide-react';
import { apiFetch, safeParseJson } from '../lib/api';
import {
  translateAiOperationToClipPatch,
  type ValidatedStudioAiOperation,
} from '../lib/aiEditingOps';
import {
  mergeEffectLayers,
  type CapabilityExtensionProposal,
  type CompositeEffectDefinition,
  type EffectVerificationReport,
} from '../lib/effectRegistry';
import type { AiExecutionMode, EffectLayer } from '../types';

type AssistantSubTab = 'assistant' | 'effects' | 'extensions';

interface AssistantMsg {
  role: 'user' | 'assistant';
  text: string;
  modeUsed?: string;
  modelUsed?: string;
  appliedCount?: number;
  planSteps?: string[];
  verification?: EffectVerificationReport | null;
  fallbackNotice?: string;
  proposalsCreated?: number;
}

interface StudioAiAssistantProps {
  clipSnapshot: Record<string, unknown> | null;
  aiMode: AiExecutionMode;
  canUndo: boolean;
  canRedo?: boolean;
  onApplyClipPatch: (patch: Record<string, unknown>, summary: string) => void;
  onUndo: () => void;
  onRedo?: () => void;
  onGenerateTitleDescription?: () => void;
  onOpenTemplates?: () => void;
}

const QUICK_PROMPTS = [
  'Create glowing yellow captions with hard shakes',
  'Neon cyberpunk glow pulse',
  'Audio-reactive beat zoom drop',
  'Add optical-flow motion blur',
];

export const StudioAiAssistant: React.FC<StudioAiAssistantProps> = ({
  clipSnapshot,
  aiMode,
  canUndo,
  canRedo = false,
  onApplyClipPatch,
  onUndo,
  onRedo,
  onGenerateTitleDescription,
  onOpenTemplates,
}) => {
  const [subTab, setSubTab] = useState<AssistantSubTab>('assistant');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<AssistantMsg[]>([]);
  const [busy, setBusy] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<ValidatedStudioAiOperation[] | null>(null);
  const [listening, setListening] = useState(false);
  const [savedEffects, setSavedEffects] = useState<CompositeEffectDefinition[]>([]);
  const [proposals, setProposals] = useState<CapabilityExtensionProposal[]>([]);
  const [registryError, setRegistryError] = useState<string | null>(null);
  const [expandedProposalId, setExpandedProposalId] = useState<string | null>(null);
  const [decidingProposalId, setDecidingProposalId] = useState<string | null>(null);
  const [appliedEffectNotice, setAppliedEffectNotice] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);

  const normalizedMode: 'hybrid' | 'offline' = aiMode === 'offline' ? 'offline' : 'hybrid';

  const loadCapabilities = useCallback(async () => {
    try {
      const res = await apiFetch('/api/ai/capabilities');
      const data = await safeParseJson<{
        ok?: boolean;
        effects?: CompositeEffectDefinition[];
        proposals?: CapabilityExtensionProposal[];
        error?: string;
      }>(res);
      if (data?.ok) {
        if (Array.isArray(data.effects)) setSavedEffects(data.effects);
        if (Array.isArray(data.proposals)) setProposals(data.proposals);
        setRegistryError(null);
      }
    } catch {
      setRegistryError('Could not load saved effects registry.');
    }
  }, []);

  useEffect(() => {
    loadCapabilities();
  }, [loadCapabilities]);

  const executeOperations = (ops: ValidatedStudioAiOperation[]) => {
    let applied = 0;
    const baseClip = clipSnapshot || {};
    for (const op of ops) {
      const { patch, sideEffect } = translateAiOperationToClipPatch(op, baseClip);
      if (sideEffect === 'undo') {
        onUndo();
        applied++;
      } else if (sideEffect === 'generate_title_description') {
        onGenerateTitleDescription?.();
        applied++;
      } else if (sideEffect === 'apply_template') {
        onOpenTemplates?.();
        applied++;
      } else if (Object.keys(patch).length > 0) {
        onApplyClipPatch(patch, op.summary);
        applied++;
      }
    }
    return applied;
  };

  const handleApplySavedEffect = async (effect: CompositeEffectDefinition) => {
    const existingLayers = Array.isArray(clipSnapshot?.effectLayers)
      ? (clipSnapshot?.effectLayers as EffectLayer[])
      : [];
    const existingGlow =
      clipSnapshot?.cinematicGlowConfig && typeof clipSnapshot.cinematicGlowConfig === 'object'
        ? (clipSnapshot.cinematicGlowConfig as Record<string, unknown>)
        : {};

    const patch: Record<string, unknown> = { ...effect.clipPatch };
    if (patch.cinematicGlowConfig && typeof patch.cinematicGlowConfig === 'object') {
      patch.cinematicGlowConfig = {
        ...existingGlow,
        ...(patch.cinematicGlowConfig as Record<string, unknown>),
      };
    }
    patch.effectLayers = mergeEffectLayers(existingLayers, effect.effectLayers);

    onApplyClipPatch(patch, `Apply saved effect "${effect.name}"`);
    setAppliedEffectNotice(`Applied "${effect.name}"`);
    setTimeout(() => setAppliedEffectNotice(null), 2600);

    try {
      const res = await apiFetch(`/api/ai/effects/${encodeURIComponent(effect.id)}/use`, {
        method: 'POST',
      });
      const data = await safeParseJson<{ ok?: boolean; effect?: CompositeEffectDefinition }>(res);
      if (data?.ok && data.effect) {
        setSavedEffects((prev) =>
          prev.map((item) => (item.id === effect.id ? data.effect! : item))
        );
      }
    } catch {
      // non-fatal telemetry update
    }
  };

  const handleDeleteSavedEffect = async (id: string) => {
    try {
      const res = await apiFetch(`/api/ai/effects/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await safeParseJson<{
        ok?: boolean;
        effects?: CompositeEffectDefinition[];
        error?: string;
      }>(res);
      if (data?.ok && Array.isArray(data.effects)) {
        setSavedEffects(data.effects);
      } else if (data?.error) {
        setRegistryError(data.error);
      }
    } catch {
      setRegistryError('Failed to delete saved effect.');
    }
  };

  const handleProposalDecision = async (id: string, decision: 'approve' | 'reject') => {
    setDecidingProposalId(id);
    setRegistryError(null);
    try {
      const res = await apiFetch(`/api/ai/extensions/${encodeURIComponent(id)}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      const data = await safeParseJson<{
        ok?: boolean;
        allProposals?: CapabilityExtensionProposal[];
        error?: string;
      }>(res);
      if (data?.ok && Array.isArray(data.allProposals)) {
        setProposals(data.allProposals);
      } else {
        setRegistryError(data?.error || 'Could not update proposal decision.');
      }
    } catch {
      setRegistryError('Network error updating proposal.');
    } finally {
      setDecidingProposalId(null);
    }
  };

  const handleSend = async (e?: React.FormEvent, overridePrompt?: string) => {
    if (e) e.preventDefault();
    const text = (overridePrompt ?? input).trim();
    if (!text || busy) return;
    if (!overridePrompt) setInput('');
    setBusy(true);
    const nextMsgs: AssistantMsg[] = [...messages, { role: 'user', text }];
    setMessages(nextMsgs);

    try {
      const res = await apiFetch('/api/ai/studio-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          aiMode: normalizedMode,
          clipSnapshot,
          history: nextMsgs.slice(-6),
        }),
      });
      const data = await safeParseJson<{
        ok?: boolean;
        reply?: string;
        modeUsed?: string;
        modelUsed?: string;
        planSteps?: string[];
        operations?: ValidatedStudioAiOperation[];
        verification?: EffectVerificationReport | null;
        extensionProposals?: CapabilityExtensionProposal[];
        savedEffects?: CompositeEffectDefinition[];
        fallbackNotice?: string;
        error?: string;
      }>(res);

      if (!data?.ok) {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', text: data?.error || 'Could not reach the Studio AI Assistant right now.' },
        ]);
        return;
      }

      if (Array.isArray(data.savedEffects)) {
        setSavedEffects(data.savedEffects);
      }
      const createdProposals = Array.isArray(data.extensionProposals) ? data.extensionProposals : [];
      if (createdProposals.length > 0) {
        setProposals((prev) => {
          const seen = new Set(createdProposals.map((p) => p.id));
          return [...createdProposals, ...prev.filter((p) => !seen.has(p.id))];
        });
      }

      const ops = Array.isArray(data.operations) ? data.operations : [];
      const needsConfirm = ops.some((o) => o.requiresConfirmation);
      if (needsConfirm) {
        setPendingConfirm(ops);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: data.reply || 'Please confirm before applying this bulk edit.',
            modeUsed: data.modeUsed,
            modelUsed: data.modelUsed,
            planSteps: data.planSteps,
            verification: data.verification,
            fallbackNotice: data.fallbackNotice,
            proposalsCreated: createdProposals.length,
          },
        ]);
      } else {
        const appliedCount = executeOperations(ops);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: data.reply || 'Applied your requested edits.',
            modeUsed: data.modeUsed,
            modelUsed: data.modelUsed,
            appliedCount,
            planSteps: data.planSteps,
            verification: data.verification,
            fallbackNotice: data.fallbackNotice,
            proposalsCreated: createdProposals.length,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: 'Network error reaching Studio AI Assistant.' },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const toggleVoice = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.onresult = (ev: any) => {
      const t = ev?.results?.[0]?.[0]?.transcript || '';
      if (t) setInput((p) => (p ? `${p} ${t}` : t));
      setListening(false);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const pendingProposalsCount = proposals.filter((p) => p.status === 'awaiting_approval').length;

  return (
    <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] p-3 text-[#172033] shadow-xs">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E3EAF1]">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="h-3.5 w-3.5 text-[#1599D6] shrink-0" />
          <span className="text-xs font-semibold text-[#172033] truncate">Studio AI Assistant</span>
          <span className="rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide border border-[#E3EAF1] bg-[#F5F8FC] text-[#475569] shrink-0">
            {normalizedMode === 'offline' ? 'Offline AI' : 'Hybrid AI'}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            className="inline-flex items-center gap-1 rounded border border-[#E3EAF1] bg-[#F5F8FC] px-1.5 py-0.5 text-[10px] font-semibold text-[#334155] hover:bg-[#EAF1F8] disabled:opacity-40 cursor-pointer"
            title="Undo last edit"
          >
            <Undo2 className="h-3 w-3" />
          </button>
          {onRedo && (
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              className="inline-flex items-center gap-1 rounded border border-[#E3EAF1] bg-[#F5F8FC] px-1.5 py-0.5 text-[10px] font-semibold text-[#334155] hover:bg-[#EAF1F8] disabled:opacity-40 cursor-pointer"
              title="Redo edit"
            >
              <Redo2 className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-[#F5F8FC] p-0.5 border border-[#E3EAF1]">
        {(
          [
            { id: 'assistant', label: 'Assistant' },
            { id: 'effects', label: `Effects (${savedEffects.length})` },
            {
              id: 'extensions',
              label: pendingProposalsCount > 0 ? `Drafts (${pendingProposalsCount})` : `Drafts (${proposals.length})`,
            },
          ] as const
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`rounded-md py-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#FFFFFF] text-[#1599D6] shadow-xs border border-[#E3EAF1]'
                  : 'text-[#64748B] hover:text-[#172033]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {registryError && (
        <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] text-rose-700">
          {registryError}
        </div>
      )}

      {appliedEffectNotice && (
        <div className="mt-2 flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-medium text-emerald-700">
          <CheckCircle2 className="h-3 w-3 shrink-0" />
          <span>{appliedEffectNotice}</span>
        </div>
      )}

      {/* TAB 1: ASSISTANT */}
      {subTab === 'assistant' && (
        <div className="mt-2">
          <div className="max-h-56 min-h-[104px] space-y-2 overflow-y-auto pr-0.5 text-xs">
            {messages.length === 0 ? (
              <div className="space-y-1.5 text-[11px] text-[#64748B]">
                <p>
                  Describe a look or multi-layer effect. I combine real timeline layers, verify preview/export parity, and save reusable effects.
                </p>
                <div className="flex flex-wrap gap-1">
                  {QUICK_PROMPTS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setInput(s)}
                      className="rounded-md border border-[#E3EAF1] bg-[#F5F8FC] px-2 py-1 text-[10px] font-medium text-[#334155] hover:border-[#1599D6] hover:text-[#1599D6] cursor-pointer text-left"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-lg px-2.5 py-2 text-[11px] ${
                    m.role === 'user'
                      ? 'ml-auto max-w-[88%] bg-[#1599D6] text-white'
                      : 'mr-auto max-w-[96%] border border-[#E3EAF1] bg-[#F5F8FC] text-[#1E293B]'
                  }`}
                >
                  <p>{m.text}</p>

                  {m.planSteps && m.planSteps.length > 0 && (
                    <ul className="mt-1.5 space-y-0.5 border-t border-[#E3EAF1] pt-1 text-[10px] text-[#475569]">
                      {m.planSteps.map((step, sIdx) => (
                        <li key={sIdx}>• {step}</li>
                      ))}
                    </ul>
                  )}

                  {m.verification && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[9px] font-semibold">
                      <span
                        className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 border ${
                          m.verification.exportCompatible
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-amber-200 bg-amber-50 text-amber-700'
                        }`}
                      >
                        <CheckCircle2 className="h-2.5 w-2.5" />
                        {m.verification.previewOverlayCount} overlay(s) · {m.verification.ffmpegFilterCount} FFmpeg filter(s)
                      </span>
                      <span className="text-[#64748B]">
                        parity: {m.verification.parity}
                      </span>
                    </div>
                  )}

                  {(m.appliedCount ?? 0) > 0 && (
                    <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-2.5 w-2.5" /> Applied {m.appliedCount} edit(s)
                    </span>
                  )}

                  {(m.proposalsCreated ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => setSubTab('extensions')}
                      className="mt-1 block text-[10px] font-semibold text-[#1599D6] hover:underline cursor-pointer"
                    >
                      Review {m.proposalsCreated} isolated extension draft(s) →
                    </button>
                  )}

                  {m.fallbackNotice && (
                    <span className="mt-1 block text-[9px] text-amber-700">
                      Local composer used ({m.fallbackNotice.slice(0, 90)})
                    </span>
                  )}

                  {m.modelUsed && (
                    <span className="mt-0.5 block text-[9px] text-[#64748B]">
                      {m.modeUsed === 'offline' ? 'Offline AI' : 'Hybrid AI'} · {m.modelUsed}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>

          {pendingConfirm && (
            <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                Confirm bulk change
              </div>
              <p className="mt-0.5 text-amber-800">
                {pendingConfirm.map((o) => o.summary).join(' · ')}
              </p>
              <div className="mt-2 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    executeOperations(pendingConfirm);
                    setPendingConfirm(null);
                  }}
                  className="rounded bg-amber-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-amber-700 cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                  className="rounded border border-amber-300 bg-white px-2.5 py-1 text-[10px] font-semibold text-amber-800 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <form onSubmit={(e) => handleSend(e)} className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleVoice}
              className={`rounded-lg border p-1.5 cursor-pointer ${
                listening
                  ? 'border-rose-400 bg-rose-50 text-rose-600'
                  : 'border-[#E3EAF1] bg-[#F5F8FC] text-[#475569] hover:text-[#172033]'
              }`}
              title="Voice command"
            >
              {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="e.g. glowing yellow captions + hard shake"
              className="min-w-0 flex-1 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 py-1.5 text-xs text-[#172033] placeholder:text-[#94A3B8] focus:border-[#1599D6] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="rounded-lg bg-[#1599D6] p-1.5 text-white hover:bg-[#1284BA] disabled:opacity-40 cursor-pointer"
              aria-label="Send command"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: PERSISTENT EFFECTS REGISTRY */}
      {subTab === 'effects' && (
        <div className="mt-2 max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
          {savedEffects.length === 0 ? (
            <p className="py-4 text-center text-[11px] text-[#64748B]">
              No saved effects yet. Create one in the Assistant tab.
            </p>
          ) : (
            savedEffects.map((effect) => (
              <div
                key={effect.id}
                className="rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] p-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Layers className="h-3 w-3 text-[#1599D6] shrink-0" />
                      <span className="text-[11px] font-semibold text-[#172033] truncate">
                        {effect.name}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-[#64748B] line-clamp-2">
                      {effect.description}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[9px] text-[#475569]">
                      <span>{effect.effectLayers.length} layer(s)</span>
                      <span>·</span>
                      <span>{effect.previewExportParity}</span>
                      <span>·</span>
                      <span>used {effect.useCount}×</span>
                      <span>·</span>
                      <span className={effect.validationStatus === 'validated' ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                        {effect.validationStatus}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleApplySavedEffect(effect)}
                      className="inline-flex items-center gap-0.5 rounded bg-[#1599D6] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#1284BA] cursor-pointer"
                      title="Apply effect while preserving manual layers"
                    >
                      <Play className="h-2.5 w-2.5" />
                      Apply
                    </button>
                    {effect.createdBy !== 'builtin' && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedEffect(effect.id)}
                        className="rounded border border-[#E3EAF1] bg-white p-1 text-[#64748B] hover:text-rose-600 cursor-pointer"
                        title="Delete saved effect"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: SANDBOXED EXTENSION PROPOSALS */}
      {subTab === 'extensions' && (
        <div className="mt-2 max-h-64 space-y-2 overflow-y-auto pr-0.5">
          <div className="rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2 py-1.5 text-[10px] text-[#475569]">
            Proposals are stored as isolated drafts in <code className="font-mono">extension_proposals/</code> and statically validated. Approved drafts remain isolated until integrated into a verified build.
          </div>

          {proposals.length === 0 ? (
            <p className="py-3 text-center text-[11px] text-[#64748B]">
              No missing engine capability drafts yet. Try asking for chroma key, optical-flow motion blur, particles, or FFT visualizer.
            </p>
          ) : (
            proposals.map((prop) => {
              const allSafe = prop.safetyChecks.every((c) => c.passed);
              const expanded = expandedProposalId === prop.id;
              return (
                <div
                  key={prop.id}
                  className="rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] p-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {allSafe ? (
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                        )}
                        <span className="text-[11px] font-semibold text-[#172033] truncate">
                          {prop.title}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-[#64748B]">{prop.missingCapability}</p>
                      <div className="mt-1 flex items-center gap-1.5 text-[9px] font-semibold uppercase">
                        <span
                          className={`rounded px-1.5 py-0.5 border ${
                            prop.status === 'approved'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : prop.status === 'rejected'
                              ? 'border-slate-200 bg-slate-100 text-slate-600'
                              : prop.status === 'awaiting_approval'
                              ? 'border-amber-200 bg-amber-50 text-amber-700'
                              : 'border-rose-200 bg-rose-50 text-rose-700'
                          }`}
                        >
                          {prop.status.replace('_', ' ')}
                        </span>
                        <span className="text-[#64748B] font-normal lowercase truncate">
                          {prop.isolatedArtifactPath}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandedProposalId(expanded ? null : prop.id)}
                      className="rounded border border-[#E3EAF1] bg-[#F5F8FC] p-1 text-[#475569] hover:text-[#172033] cursor-pointer shrink-0"
                      title={expanded ? 'Hide details' : 'View checks & draft code'}
                    >
                      {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </button>
                  </div>

                  {expanded && (
                    <div className="mt-2 space-y-1.5 border-t border-[#E3EAF1] pt-2 text-[10px]">
                      <div className="space-y-0.5">
                        <span className="font-semibold text-[#334155]">Safety checks</span>
                        {prop.safetyChecks.map((chk) => (
                          <div key={chk.id} className="flex items-center gap-1 text-[#475569]">
                            <span className={chk.passed ? 'text-emerald-600' : 'text-rose-600'}>
                              {chk.passed ? '✓' : '✕'}
                            </span>
                            <span>{chk.label}</span>
                          </div>
                        ))}
                      </div>
                      <div className="space-y-0.5">
                        <span className="font-semibold text-[#334155]">Compatibility checks</span>
                        {prop.compatibilityChecks.map((chk) => (
                          <div key={chk.id} className="flex items-center gap-1 text-[#475569]">
                            <span className={chk.passed ? 'text-emerald-600' : 'text-amber-600'}>
                              {chk.passed ? '✓' : '!'}
                            </span>
                            <span>{chk.label}</span>
                          </div>
                        ))}
                      </div>
                      <div>
                        <div className="flex items-center gap-1 font-semibold text-[#334155] mb-1">
                          <Code2 className="h-3 w-3" />
                          Isolated draft preview
                        </div>
                        <pre className="max-h-36 overflow-auto rounded border border-[#E3EAF1] bg-[#F5F8FC] p-2 text-[9px] font-mono text-[#1E293B] whitespace-pre-wrap">
                          {prop.codePreview}
                        </pre>
                      </div>
                    </div>
                  )}

                  {prop.status === 'awaiting_approval' && (
                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={decidingProposalId === prop.id || !allSafe}
                        onClick={() => handleProposalDecision(prop.id, 'approve')}
                        className="rounded bg-[#1599D6] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#1284BA] disabled:opacity-40 cursor-pointer"
                      >
                        Approve Draft
                      </button>
                      <button
                        type="button"
                        disabled={decidingProposalId === prop.id}
                        onClick={() => handleProposalDecision(prop.id, 'reject')}
                        className="rounded border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 py-1 text-[10px] font-semibold text-[#475569] hover:text-[#172033] disabled:opacity-40 cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  )}

                  {prop.decisionNote && (
                    <p className="mt-1.5 text-[9px] text-[#64748B] italic">{prop.decisionNote}</p>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
