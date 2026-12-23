import React, { useRef, useState } from 'react';
import {
  Sparkles,
  Send,
  Mic,
  MicOff,
  Undo2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch, safeParseJson } from '../lib/api';
import {
  translateAiOperationToClipPatch,
  type ValidatedStudioAiOperation,
} from '../lib/aiEditingOps';

interface AssistantMsg {
  role: 'user' | 'assistant';
  text: string;
  modelUsed?: string;
  appliedCount?: number;
}

interface StudioAiAssistantProps {
  clipSnapshot: Record<string, unknown> | null;
  canUndo: boolean;
  onApplyClipPatch: (patch: Record<string, unknown>, summary: string) => void;
  onUndo: () => void;
  onGenerateTitleDescription?: () => void;
  onOpenTemplates?: () => void;
}

export const StudioAiAssistant: React.FC<StudioAiAssistantProps> = ({
  clipSnapshot,
  canUndo,
  onApplyClipPatch,
  onUndo,
  onGenerateTitleDescription,
  onOpenTemplates,
}) => {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<AssistantMsg[]>([]);
  const [busy, setBusy] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<ValidatedStudioAiOperation[] | null>(null);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  const executeOperations = (ops: ValidatedStudioAiOperation[]) => {
    let applied = 0;
    for (const op of ops) {
      const { patch, sideEffect } = translateAiOperationToClipPatch(op, clipSnapshot || {});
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

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput('');
    setBusy(true);
    const nextMsgs: AssistantMsg[] = [...messages, { role: 'user', text }];
    setMessages(nextMsgs);

    try {
      const res = await apiFetch('/api/ai/studio-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          clipSnapshot,
          history: nextMsgs.slice(-6),
        }),
      });
      const data = await safeParseJson<{
        ok?: boolean;
        reply?: string;
        modelUsed?: string;
        operations?: ValidatedStudioAiOperation[];
        error?: string;
      }>(res);

      if (!data?.ok) {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', text: data?.error || 'Could not reach the Studio AI Assistant right now.' },
        ]);
        return;
      }

      const ops = Array.isArray(data.operations) ? data.operations : [];
      const needsConfirm = ops.some((o) => o.requiresConfirmation);
      if (needsConfirm) {
        setPendingConfirm(ops);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: data.reply || 'Please confirm before applying this wide-reaching edit.',
            modelUsed: data.modelUsed,
          },
        ]);
      } else {
        const appliedCount = executeOperations(ops);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: data.reply || 'Applied your requested edits.',
            modelUsed: data.modelUsed,
            appliedCount,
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

  return (
    <div className="flex flex-col rounded-xl border border-slate-700/80 bg-[#121826] p-3 text-slate-100">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
        <div className="flex items-center gap-1.5 text-sky-400">
          <Sparkles className="h-3.5 w-3.5" />
          <span className="text-xs font-semibold">Studio AI Assistant</span>
        </div>
        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/70 px-2 py-0.5 text-[10px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
        >
          <Undo2 className="h-3 w-3" />
          Undo
        </button>
      </div>

      <div className="my-2 max-h-48 min-h-[96px] space-y-2 overflow-y-auto pr-1 text-xs">
        {messages.length === 0 ? (
          <div className="space-y-1.5 text-[11px] text-slate-400">
            <p>Ask to adjust captions, flash, shake, zoom, audio, or metadata:</p>
            <div className="flex flex-wrap gap-1">
              {[
                'Make captions bigger & yellow',
                'Add subtle dark impact flash',
                'Enable smooth shake',
              ].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setInput(s)}
                  className="rounded border border-slate-700 bg-slate-800/80 px-2 py-1 text-[10px] text-slate-200 hover:border-sky-500/60"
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
              className={`rounded-lg px-2.5 py-1.5 ${
                m.role === 'user'
                  ? 'ml-auto max-w-[88%] bg-sky-600 text-white'
                  : 'mr-auto max-w-[94%] border border-slate-700 bg-slate-800/90 text-slate-200'
              }`}
            >
              <p>{m.text}</p>
              {(m.appliedCount ?? 0) > 0 && (
                <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-emerald-400">
                  <CheckCircle2 className="h-2.5 w-2.5" /> Applied {m.appliedCount} edit(s)
                </span>
              )}
              {m.modelUsed && (
                <span className="block text-[9px] text-slate-400">via {m.modelUsed}</span>
              )}
            </div>
          ))
        )}
      </div>

      {pendingConfirm && (
        <div className="mb-2 rounded-lg border border-amber-500/40 bg-amber-950/40 p-2 text-[11px] text-amber-100">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
            Confirm bulk change
          </div>
          <p className="mt-0.5 text-amber-200/80">
            {pendingConfirm.map((o) => o.summary).join(' · ')}
          </p>
          <div className="mt-2 flex gap-1.5">
            <button
              type="button"
              onClick={() => {
                executeOperations(pendingConfirm);
                setPendingConfirm(null);
              }}
              className="rounded bg-amber-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-amber-400"
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setPendingConfirm(null)}
              className="rounded border border-amber-500/40 px-2.5 py-1 font-medium text-amber-200"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSend} className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={toggleVoice}
          className={`rounded-lg border p-1.5 ${
            listening
              ? 'border-rose-500 bg-rose-500/20 text-rose-300'
              : 'border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
          }`}
          title="Voice command"
        >
          {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Tell Hope Clips what to change..."
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="rounded-lg bg-sky-600 p-1.5 text-white hover:bg-sky-500 disabled:opacity-40"
          aria-label="Send command"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
};
