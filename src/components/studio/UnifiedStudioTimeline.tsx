import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Captions,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  Layers,
  Lock,
  Magnet,
  Music,
  Pause,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  Scissors,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
  Volume2,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AiEditDecision,
  CaptionBeat,
  ClipCandidate,
  OnScreenTextItem,
  SfxCue,
  SfxId,
  StudioSelectedElement,
  StudioTimelineItemRef,
  StudioTimelineTrackId,
  VideoProject,
} from '../../types';
import { mediaUrl } from '../../lib/api';
import { formatTimecode, snapTimeToStep } from '../../utils/format';
import {
  getEffectiveHookScore,
  getEffectiveHookWindow,
  isPriorityHook,
} from '../../lib/hookRanking';
import { AI_EDIT_EVENT_LABELS } from '../../lib/autoEditTimeline';
import { BACKGROUND_MUSIC_TRACKS } from '../../lib/backgroundMusic';
import { SFX_BY_ID } from '../../data/sfxLibrary';

export interface UnifiedStudioTimelineProps {
  project: VideoProject;
  clip: ClipCandidate;
  currentTime: number;
  clipDuration: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSeekTo: (time: number) => void;
  onUpdateClip: (patch: Partial<ClipCandidate>) => void;
  onOpenExportModal: () => void;
  isExporting?: boolean;
  exportLabel?: string;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  snapEnabled: boolean;
  onToggleSnap: () => void;
  audioWaveformBars: Array<{ idx: number; pct: number; t: number }>;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onDuplicate: () => void;
  onSplitClipAtTime?: (splitTime: number) => void;
  onDeleteClip: () => void;
  canDeleteClip: boolean;
  isMuted: boolean;
  trackVisibility: Record<StudioTimelineTrackId, boolean>;
  trackLocks: Record<StudioTimelineTrackId, boolean>;
  onToggleTrackVisibility: (track: StudioTimelineTrackId) => void;
  onToggleTrackLock: (track: StudioTimelineTrackId) => void;
  selectedElement: StudioSelectedElement;
  onSelectElement: (el: StudioSelectedElement) => void;
  selectedDecisionId: string | null;
  onSelectDecision: (id: string | null) => void;
  onPreviewSfx: (sfxId: SfxId) => void;
  onSyncCaptions: () => void;
  isSyncingCaptions?: boolean;
  onTriggerSubtitleUpload?: () => void;
}

type DragOperation =
  | { kind: 'playhead' }
  | { kind: 'clip-start' }
  | { kind: 'clip-end' }
  | {
      kind: 'caption';
      id: string;
      mode: 'move' | 'start' | 'end';
      startClientX: number;
      origStart: number;
      origEnd: number;
    }
  | {
      kind: 'overlay';
      id: string;
      mode: 'move' | 'start' | 'end';
      startClientX: number;
      origStart: number;
      origEnd: number;
    }
  | {
      kind: 'decision';
      id: string;
      mode: 'move' | 'start' | 'end';
      startClientX: number;
      origStart: number;
      origEnd: number;
    }
  | {
      kind: 'sfx';
      id: string;
      startClientX: number;
      origTime: number;
    };

function rescaleBeatWords(
  beat: CaptionBeat,
  nextStart: number,
  nextEnd: number
): CaptionBeat['words'] {
  if (!Array.isArray(beat.words) || beat.words.length === 0) return undefined;
  const oldSpan = Math.max(0.05, beat.end - beat.start);
  const newSpan = Math.max(0.05, nextEnd - nextStart);
  return beat.words.map((w) => {
    const rStart = (w.start - beat.start) / oldSpan;
    const rEnd = (w.end - beat.start) / oldSpan;
    const ws = Number(
      Math.max(nextStart, Math.min(nextEnd - 0.04, nextStart + rStart * newSpan)).toFixed(3)
    );
    const we = Number(
      Math.max(ws + 0.04, Math.min(nextEnd, nextStart + rEnd * newSpan)).toFixed(3)
    );
    return { ...w, start: ws, end: we };
  });
}

function sameItemRef(a: StudioTimelineItemRef, b: StudioTimelineItemRef): boolean {
  return a.track === b.track && a.id === b.id;
}

export function UnifiedStudioTimeline({
  project,
  clip,
  currentTime,
  clipDuration,
  isPlaying,
  onTogglePlay,
  onSeekTo,
  onUpdateClip,
  onOpenExportModal,
  isExporting = false,
  exportLabel,
  zoom,
  onZoomChange,
  snapEnabled,
  onToggleSnap,
  audioWaveformBars,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onDuplicate,
  onSplitClipAtTime,
  onDeleteClip,
  canDeleteClip,
  isMuted,
  trackVisibility,
  trackLocks,
  onToggleTrackVisibility,
  onToggleTrackLock,
  selectedElement,
  onSelectElement,
  selectedDecisionId,
  onSelectDecision,
  onPreviewSfx,
  onSyncCaptions,
  isSyncingCaptions = false,
  onTriggerSubtitleUpload,
}: UnifiedStudioTimelineProps) {
  const trackLaneRef = useRef<HTMLDivElement | null>(null);
  const [dragOp, setDragOp] = useState<DragOperation | null>(null);
  const [selectedItems, setSelectedItems] = useState<StudioTimelineItemRef[]>([]);
  const [collapsed, setCollapsed] = useState(false);

  const projectDur = Math.max(0.5, project.duration || clip.endTime || 10);
  const clipStart = clip.startTime;
  const clipEnd = Math.max(clipStart + 0.5, clip.endTime);
  const startPct = (clipStart / projectDur) * 100;
  const endPct = (clipEnd / projectDur) * 100;
  const playheadPct = Math.max(0, Math.min(100, (currentTime / projectDur) * 100));

  const sortedCaptions = useMemo(
    () => [...clip.captions].sort((a, b) => a.start - b.start),
    [clip.captions]
  );
  const sortedOverlays = useMemo(
    () => [...(clip.onScreenTexts || [])].sort((a, b) => a.start - b.start),
    [clip.onScreenTexts]
  );
  const sortedDecisions = useMemo(
    () => [...(clip.aiEditDecisions || [])].sort((a, b) => a.startTime - b.startTime),
    [clip.aiEditDecisions]
  );
  const sortedSfx = useMemo(
    () => [...(clip.sfxCues || [])].sort((a, b) => a.time - b.time),
    [clip.sfxCues]
  );

  // Clear stale selection when clip changes
  useEffect(() => {
    setSelectedItems([]);
  }, [clip.id]);

  const timelineTicks = useMemo(() => {
    const tickCount = Math.max(6, Math.round(8 * zoom));
    return Array.from({ length: tickCount + 1 }, (_, idx) => {
      const ratio = idx / tickCount;
      return {
        pct: ratio * 100,
        label: formatTimecode(ratio * projectDur),
      };
    });
  }, [projectDur, zoom]);

  const toProjectTimeFromClientX = (clientX: number): number => {
    const lane = trackLaneRef.current;
    if (!lane) return currentTime;
    const rect = lane.getBoundingClientRect();
    if (rect.width <= 0) return currentTime;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const raw = ratio * projectDur;
    return snapEnabled ? snapTimeToStep(raw, 0.25, 0, projectDur) : Number(raw.toFixed(2));
  };

  // Unified pointer move/up drag handler across all 7 tracks
  useEffect(() => {
    if (!dragOp) return;

    const onMove = (ev: PointerEvent) => {
      const lane = trackLaneRef.current;
      if (!lane) return;
      const rect = lane.getBoundingClientRect();
      if (rect.width <= 0) return;

      if (dragOp.kind === 'playhead') {
        onSeekTo(toProjectTimeFromClientX(ev.clientX));
        return;
      }

      if (dragOp.kind === 'clip-start') {
        if (trackLocks.V1) return;
        const t = toProjectTimeFromClientX(ev.clientX);
        const clamped = Number(Math.max(0, Math.min(clipEnd - 1.5, t)).toFixed(2));
        onUpdateClip({ startTime: clamped });
        return;
      }

      if (dragOp.kind === 'clip-end') {
        if (trackLocks.V1) return;
        const t = toProjectTimeFromClientX(ev.clientX);
        const clamped = Number(Math.min(projectDur, Math.max(clipStart + 1.5, t)).toFixed(2));
        onUpdateClip({ endTime: clamped });
        return;
      }

      const rawDeltaSec = ((ev.clientX - dragOp.startClientX) / rect.width) * projectDur;
      const deltaSec = snapEnabled
        ? Math.round(rawDeltaSec / 0.25) * 0.25
        : rawDeltaSec;

      if (dragOp.kind === 'caption') {
        if (trackLocks.T1) return;
        const minDur = 0.15;
        const nextCaptions = clip.captions.map((c) => {
          if (c.id !== dragOp.id) return c;
          let ns = dragOp.origStart;
          let ne = dragOp.origEnd;
          if (dragOp.mode === 'move') {
            const span = Math.max(minDur, dragOp.origEnd - dragOp.origStart);
            ns = Math.max(clipStart, Math.min(clipEnd - span, dragOp.origStart + deltaSec));
            ne = Math.min(clipEnd, ns + span);
          } else if (dragOp.mode === 'start') {
            ns = Math.max(clipStart, Math.min(dragOp.origEnd - minDur, dragOp.origStart + deltaSec));
          } else {
            ne = Math.min(clipEnd, Math.max(dragOp.origStart + minDur, dragOp.origEnd + deltaSec));
          }
          ns = Number(ns.toFixed(2));
          ne = Number(ne.toFixed(2));
          return {
            ...c,
            start: ns,
            end: ne,
            words: rescaleBeatWords(c, ns, ne),
          };
        });
        onUpdateClip({ captions: nextCaptions });
      } else if (dragOp.kind === 'overlay') {
        if (trackLocks.T2) return;
        const minDur = 0.2;
        const nextOverlays = (clip.onScreenTexts || []).map((item) => {
          if (item.id !== dragOp.id) return item;
          let ns = dragOp.origStart;
          let ne = dragOp.origEnd;
          if (dragOp.mode === 'move') {
            const span = Math.max(minDur, dragOp.origEnd - dragOp.origStart);
            ns = Math.max(clipStart, Math.min(clipEnd - span, dragOp.origStart + deltaSec));
            ne = Math.min(clipEnd, ns + span);
          } else if (dragOp.mode === 'start') {
            ns = Math.max(clipStart, Math.min(dragOp.origEnd - minDur, dragOp.origStart + deltaSec));
          } else {
            ne = Math.min(clipEnd, Math.max(dragOp.origStart + minDur, dragOp.origEnd + deltaSec));
          }
          return {
            ...item,
            start: Number(ns.toFixed(2)),
            end: Number(ne.toFixed(2)),
          };
        });
        onUpdateClip({ onScreenTexts: nextOverlays });
      } else if (dragOp.kind === 'decision') {
        if (trackLocks.V2) return;
        const minDur = 0.25;
        const nextDecisions = (clip.aiEditDecisions || []).map((dec) => {
          if (dec.id !== dragOp.id) return dec;
          let ns = dragOp.origStart;
          let ne = dragOp.origEnd;
          if (dragOp.mode === 'move') {
            const span = Math.max(minDur, dragOp.origEnd - dragOp.origStart);
            ns = Math.max(clipStart, Math.min(clipEnd - span, dragOp.origStart + deltaSec));
            ne = Math.min(clipEnd, ns + span);
          } else if (dragOp.mode === 'start') {
            ns = Math.max(clipStart, Math.min(dragOp.origEnd - minDur, dragOp.origStart + deltaSec));
          } else {
            ne = Math.min(clipEnd, Math.max(dragOp.origStart + minDur, dragOp.origEnd + deltaSec));
          }
          return {
            ...dec,
            startTime: Number(ns.toFixed(2)),
            endTime: Number(ne.toFixed(2)),
          };
        });
        onUpdateClip({ aiEditDecisions: nextDecisions });
      } else if (dragOp.kind === 'sfx') {
        if (trackLocks.A3) return;
        const nextT = Number(
          Math.max(clipStart, Math.min(clipEnd - 0.05, dragOp.origTime + deltaSec)).toFixed(2)
        );
        const nextSfx = (clip.sfxCues || [])
          .map((cue) => (cue.id === dragOp.id ? { ...cue, time: nextT } : cue))
          .sort((a, b) => a.time - b.time);
        onUpdateClip({ sfxCues: nextSfx });
      }
    };

    const onUp = () => setDragOp(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [
    dragOp,
    projectDur,
    clipStart,
    clipEnd,
    clip.captions,
    clip.onScreenTexts,
    clip.aiEditDecisions,
    clip.sfxCues,
    snapEnabled,
    trackLocks,
    onSeekTo,
    onUpdateClip,
  ]);

  const toggleSelectItem = (ref: StudioTimelineItemRef, multi: boolean) => {
    setSelectedItems((prev) => {
      if (!multi) {
        return [ref];
      }
      const exists = prev.some((p) => sameItemRef(p, ref));
      return exists ? prev.filter((p) => !sameItemRef(p, ref)) : [...prev, ref];
    });
    if (ref.track === 'T1') onSelectElement('caption');
    if (ref.track === 'T2') onSelectElement('overlay');
    if (ref.track === 'V1' || ref.track === 'V2') onSelectElement('clip');
    if (ref.track === 'A1' || ref.track === 'A2' || ref.track === 'A3') onSelectElement('audio');
    if (ref.track === 'V2') onSelectDecision(ref.id);
  };

  const isSelectedItem = (track: StudioTimelineTrackId, id: string) =>
    selectedItems.some((item) => item.track === track && item.id === id);

  const deleteSelectedItems = () => {
    if (selectedItems.length === 0) {
      if (canDeleteClip) onDeleteClip();
      return;
    }
    const patch: Partial<ClipCandidate> = {};
    const t1Ids = new Set(selectedItems.filter((i) => i.track === 'T1').map((i) => i.id));
    const t2Ids = new Set(selectedItems.filter((i) => i.track === 'T2').map((i) => i.id));
    const v2Ids = new Set(selectedItems.filter((i) => i.track === 'V2').map((i) => i.id));
    const a3Ids = new Set(selectedItems.filter((i) => i.track === 'A3').map((i) => i.id));

    if (t1Ids.size > 0 && !trackLocks.T1) {
      patch.captions = clip.captions.filter((c) => !t1Ids.has(c.id));
    }
    if (t2Ids.size > 0 && !trackLocks.T2) {
      patch.onScreenTexts = (clip.onScreenTexts || []).filter((o) => !t2Ids.has(o.id));
    }
    if (v2Ids.size > 0 && !trackLocks.V2) {
      patch.aiEditDecisions = (clip.aiEditDecisions || []).filter((d) => !v2Ids.has(d.id));
      if (selectedDecisionId && v2Ids.has(selectedDecisionId)) onSelectDecision(null);
    }
    if (a3Ids.size > 0 && !trackLocks.A3) {
      patch.sfxCues = (clip.sfxCues || []).filter((s) => !a3Ids.has(s.id));
    }
    if (Object.keys(patch).length > 0) {
      onUpdateClip(patch);
      setSelectedItems([]);
    }
  };

  // Keyboard Delete / Backspace removes selected timeline items
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (selectedItems.length === 0) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelectedItems();
      } else if (e.key === 'Escape') {
        setSelectedItems([]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Smart Split: split selected caption/overlay/decision under playhead if applicable, else split clip V1
  const canSplitClipV1 = Boolean(
    onSplitClipAtTime &&
      !trackLocks.V1 &&
      currentTime > clipStart + 1.0 &&
      currentTime < clipEnd - 1.0
  );

  const singleSelected = selectedItems.length === 1 ? selectedItems[0] : null;

  const singleCaptionBeat =
    singleSelected?.track === 'T1'
      ? sortedCaptions.find((c) => c.id === singleSelected.id) || null
      : null;
  const singleOverlayItem =
    singleSelected?.track === 'T2'
      ? sortedOverlays.find((o) => o.id === singleSelected.id) || null
      : null;
  const singleDecisionItem =
    singleSelected?.track === 'V2'
      ? sortedDecisions.find((d) => d.id === singleSelected.id) || null
      : null;
  const singleSfxItem =
    singleSelected?.track === 'A3'
      ? sortedSfx.find((s) => s.id === singleSelected.id) || null
      : null;

  const canSplitItemAtPlayhead = Boolean(
    (singleCaptionBeat &&
      !trackLocks.T1 &&
      currentTime > singleCaptionBeat.start + 0.12 &&
      currentTime < singleCaptionBeat.end - 0.12) ||
      (singleOverlayItem &&
        !trackLocks.T2 &&
        currentTime > singleOverlayItem.start + 0.15 &&
        currentTime < singleOverlayItem.end - 0.15) ||
      (singleDecisionItem &&
        !trackLocks.V2 &&
        currentTime > singleDecisionItem.startTime + 0.2 &&
        currentTime < singleDecisionItem.endTime - 0.2)
  );

  const handleSmartSplit = () => {
    if (singleCaptionBeat && !trackLocks.T1) {
      if (currentTime > singleCaptionBeat.start + 0.12 && currentTime < singleCaptionBeat.end - 0.12) {
        const splitT = Number(currentTime.toFixed(2));
        const words = singleCaptionBeat.text.trim().split(/\s+/).filter(Boolean);
        const mid = Math.max(1, Math.floor(words.length / 2));
        const leftText = words.length > 1 ? words.slice(0, mid).join(' ') : singleCaptionBeat.text;
        const rightText = words.length > 1 ? words.slice(mid).join(' ') : singleCaptionBeat.text;
        const first: CaptionBeat = {
          ...singleCaptionBeat,
          end: splitT,
          text: leftText,
          words: undefined,
        };
        const second: CaptionBeat = {
          ...singleCaptionBeat,
          id: `${singleCaptionBeat.id}_b_${Date.now().toString(36)}`,
          start: splitT,
          text: rightText,
          words: undefined,
        };
        onUpdateClip({
          captions: [
            ...clip.captions.filter((c) => c.id !== singleCaptionBeat.id),
            first,
            second,
          ].sort((a, b) => a.start - b.start),
        });
        setSelectedItems([{ track: 'T1', id: second.id }]);
        return;
      }
    }

    if (singleOverlayItem && !trackLocks.T2) {
      if (currentTime > singleOverlayItem.start + 0.15 && currentTime < singleOverlayItem.end - 0.15) {
        const splitT = Number(currentTime.toFixed(2));
        const first: OnScreenTextItem = { ...singleOverlayItem, end: splitT };
        const second: OnScreenTextItem = {
          ...singleOverlayItem,
          id: `${singleOverlayItem.id}_b_${Date.now().toString(36)}`,
          start: splitT,
        };
        onUpdateClip({
          onScreenTexts: [
            ...(clip.onScreenTexts || []).filter((o) => o.id !== singleOverlayItem.id),
            first,
            second,
          ].sort((a, b) => a.start - b.start),
        });
        setSelectedItems([{ track: 'T2', id: second.id }]);
        return;
      }
    }

    if (singleDecisionItem && !trackLocks.V2) {
      if (
        currentTime > singleDecisionItem.startTime + 0.2 &&
        currentTime < singleDecisionItem.endTime - 0.2
      ) {
        const splitT = Number(currentTime.toFixed(2));
        const first: AiEditDecision = { ...singleDecisionItem, endTime: splitT };
        const second: AiEditDecision = {
          ...singleDecisionItem,
          id: `${singleDecisionItem.id}_b_${Date.now().toString(36)}`,
          startTime: splitT,
        };
        onUpdateClip({
          aiEditDecisions: [
            ...(clip.aiEditDecisions || []).filter((d) => d.id !== singleDecisionItem.id),
            first,
            second,
          ].sort((a, b) => a.startTime - b.startTime),
        });
        setSelectedItems([{ track: 'V2', id: second.id }]);
        return;
      }
    }

    if (canSplitClipV1 && onSplitClipAtTime) {
      onSplitClipAtTime(currentTime);
    }
  };

  // Quick Add helpers per track
  const addCaptionAtPlayhead = () => {
    if (trackLocks.T1) return;
    const t = Number(Math.max(clipStart, Math.min(clipEnd - 0.4, currentTime)).toFixed(2));
    const newBeat: CaptionBeat = {
      id: `cap_man_${Date.now().toString(36)}`,
      start: t,
      end: Number(Math.min(clipEnd, t + 1.8).toFixed(2)),
      text: 'New subtitle line',
    };
    onUpdateClip({
      captions: [...clip.captions, newBeat].sort((a, b) => a.start - b.start),
      captionStyle: clip.captionStyle === 'none' ? 'hormozi' : clip.captionStyle,
    });
    setSelectedItems([{ track: 'T1', id: newBeat.id }]);
    onSelectElement('caption');
  };

  const addOverlayTextAtPlayhead = () => {
    if (trackLocks.T2) return;
    const t = Number(Math.max(clipStart, Math.min(clipEnd - 0.5, currentTime)).toFixed(2));
    const newItem: OnScreenTextItem = {
      id: `ost_${Date.now().toString(36)}`,
      start: t,
      end: Number(Math.min(clipEnd, t + 2.4).toFixed(2)),
      text: 'WAIT FOR THIS',
    };
    onUpdateClip({
      onScreenTextEnabled: true,
      onScreenTexts: [...(clip.onScreenTexts || []), newItem].sort((a, b) => a.start - b.start),
    });
    setSelectedItems([{ track: 'T2', id: newItem.id }]);
    onSelectElement('overlay');
  };

  const addCutDecisionAtPlayhead = () => {
    if (trackLocks.V2) return;
    const t = Number(Math.max(clipStart, Math.min(clipEnd - 0.6, currentTime)).toFixed(2));
    const dec: AiEditDecision = {
      id: `dec_${Date.now().toString(36)}`,
      type: 'punch-in',
      startTime: t,
      endTime: Number(Math.min(clipEnd, t + 1.4).toFixed(2)),
      label: 'Punch Zoom',
      reason: 'Added on V2 timeline',
      zoomScale: 1.18,
      enabled: true,
    };
    onUpdateClip({
      aiEditDecisions: [...(clip.aiEditDecisions || []), dec].sort(
        (a, b) => a.startTime - b.startTime
      ),
    });
    setSelectedItems([{ track: 'V2', id: dec.id }]);
    onSelectDecision(dec.id);
    onSelectElement('clip');
  };

  const addSfxCueAtPlayhead = () => {
    if (trackLocks.A3) return;
    const t = Number(Math.max(clipStart, Math.min(clipEnd - 0.1, currentTime)).toFixed(2));
    const cue: SfxCue = {
      id: `sfx_${Date.now().toString(36)}`,
      sfxId: 'boom',
      time: t,
      volume: 0.9,
    };
    onPreviewSfx('boom');
    onUpdateClip({
      sfxEnabled: true,
      sfxCues: [...(clip.sfxCues || []), cue].sort((a, b) => a.time - b.time),
    });
    setSelectedItems([{ track: 'A3', id: cue.id }]);
    onSelectElement('audio');
  };

  const activeBgmMeta =
    clip.backgroundMusicTrack === 'joyful-chess'
      ? BACKGROUND_MUSIC_TRACKS['joyful-chess']
      : clip.backgroundMusicTrack === 'none'
      ? undefined
      : BACKGROUND_MUSIC_TRACKS['joyful-chess'];
  const bgmLabel =
    clip.uploadedAudioName || activeBgmMeta?.label || 'Music Bed';

  const trackRowMeta: Array<{
    id: StudioTimelineTrackId;
    label: string;
    shortTitle: string;
    accentText: string;
    icon: React.ReactNode;
    heightClass: string;
    onAdd?: () => void;
    addTitle?: string;
  }> = [
    {
      id: 'V1',
      label: 'V1',
      shortTitle: 'Main Video',
      accentText: 'text-sky-400',
      icon: <Film className="w-3 h-3 shrink-0" aria-hidden="true" />,
      heightClass: 'h-[44px] shrink-0 box-border',
    },
    {
      id: 'V2',
      label: 'V2',
      shortTitle: 'Cuts / B-Roll',
      accentText: 'text-sky-300',
      icon: <Layers className="w-3 h-3 shrink-0" aria-hidden="true" />,
      heightClass: 'h-[32px] shrink-0 box-border',
      onAdd: addCutDecisionAtPlayhead,
      addTitle: 'Add AI Cut / Zoom marker at playhead',
    },
    {
      id: 'T1',
      label: 'T1',
      shortTitle: 'Captions',
      accentText: 'text-amber-300',
      icon: <Captions className="w-3 h-3 shrink-0" aria-hidden="true" />,
      heightClass: 'h-[32px] shrink-0 box-border',
      onAdd: addCaptionAtPlayhead,
      addTitle: 'Add subtitle beat at playhead',
    },
    {
      id: 'T2',
      label: 'T2',
      shortTitle: 'Text & Hooks',
      accentText: 'text-sky-300',
      icon: <Type className="w-3 h-3 shrink-0" aria-hidden="true" />,
      heightClass: 'h-[32px] shrink-0 box-border',
      onAdd: addOverlayTextAtPlayhead,
      addTitle: 'Add on-screen text at playhead',
    },
    {
      id: 'A1',
      label: 'A1',
      shortTitle: 'Original Audio',
      accentText: 'text-emerald-400',
      icon: <Volume2 className="w-3 h-3 shrink-0" aria-hidden="true" />,
      heightClass: 'h-[36px] shrink-0 box-border',
    },
    {
      id: 'A2',
      label: 'A2',
      shortTitle: 'Bg Music',
      accentText: 'text-teal-300',
      icon: <Music className="w-3 h-3 shrink-0" aria-hidden="true" />,
      heightClass: 'h-[28px] shrink-0 box-border',
    },
    {
      id: 'A3',
      label: 'A3',
      shortTitle: 'SFX Cues',
      accentText: 'text-orange-300',
      icon: <Zap className="w-3 h-3 shrink-0" aria-hidden="true" />,
      heightClass: 'h-[28px] shrink-0 box-border',
      onAdd: addSfxCueAtPlayhead,
      addTitle: 'Add Whoosh SFX cue at playhead',
    },
  ];

  const hookStartRatio =
    typeof clip.hookScore === 'number' || Boolean(clip.hookAnalysis)
      ? getEffectiveHookWindow(clip)
      : null;

  return (
    <section
      aria-label="Unified 7-track timeline"
      className="w-full rounded-xl border border-[#1D283A] bg-[#111827] overflow-hidden shadow-lg shadow-black/45 flex flex-col"
    >
      {/* Unified NLE Action Toolbar */}
      <div className="px-2.5 py-1.5 border-b border-[#1D283A] bg-[#161F2E] flex flex-wrap items-center justify-between gap-2">
        {/* Left Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePlay}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="w-7 h-7 rounded-md bg-[#1599D6] hover:bg-[#1184BA] text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="w-7 h-7 rounded-md border border-[#2A364B] bg-[#111827] hover:border-[#1599D6] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            className="w-7 h-7 rounded-md border border-[#2A364B] bg-[#111827] hover:border-[#1599D6] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <div className="h-4 w-px bg-[#1D283A] mx-0.5 hidden sm:block" aria-hidden="true" />

          <button
            type="button"
            disabled={!canSplitItemAtPlayhead && !canSplitClipV1}
            onClick={handleSmartSplit}
            title={
              canSplitItemAtPlayhead
                ? 'Split selected timeline item at playhead'
                : canSplitClipV1
                ? 'Split video clip into 2 parts at playhead'
                : 'Select a block or place playhead inside clip to split'
            }
            className="h-7 px-2 rounded-md border border-[#2A364B] bg-[#111827] hover:border-[#1599D6] text-slate-200 hover:text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
          >
            <Scissors className="w-3 h-3 text-sky-300 shrink-0" aria-hidden="true" />
            <span>Split</span>
          </button>

          <button
            type="button"
            onClick={onDuplicate}
            title="Duplicate active clip"
            className="h-7 px-2 rounded-md border border-[#2A364B] bg-[#111827] hover:border-[#1599D6] text-slate-200 hover:text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Copy className="w-3 h-3 text-slate-300 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">Duplicate</span>
          </button>

          <button
            type="button"
            disabled={selectedItems.length === 0 && !canDeleteClip}
            onClick={deleteSelectedItems}
            title={
              selectedItems.length > 0
                ? `Delete ${selectedItems.length} selected timeline item(s) (Del)`
                : 'Delete clip'
            }
            className={`h-7 px-2 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap transition-colors ${
              selectedItems.length > 0
                ? 'border-red-500/60 bg-red-950/40 text-red-200 hover:bg-red-900/50'
                : 'border-[#2A364B] bg-[#111827] text-slate-300 hover:border-red-500/50 hover:text-red-300'
            }`}
          >
            <Trash2 className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{selectedItems.length > 0 ? `Delete (${selectedItems.length})` : 'Delete'}</span>
          </button>

          <div className="h-4 w-px bg-[#1D283A] mx-0.5 hidden lg:block" aria-hidden="true" />

          <button
            type="button"
            disabled={trackLocks.V1}
            onClick={() =>
              onUpdateClip({
                startTime: Number(Math.max(0, Math.min(clipEnd - 1.5, currentTime)).toFixed(2)),
              })
            }
            title="Set clip In point to current playhead"
            className="hidden sm:inline-flex h-7 px-2 rounded-md border border-[#2A364B] bg-[#111827] hover:border-[#1599D6] text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            Set In
          </button>
          <button
            type="button"
            disabled={trackLocks.V1}
            onClick={() =>
              onUpdateClip({
                endTime: Number(Math.min(projectDur, Math.max(clipStart + 1.5, currentTime)).toFixed(2)),
              })
            }
            title="Set clip Out point to current playhead"
            className="hidden sm:inline-flex h-7 px-2 rounded-md border border-[#2A364B] bg-[#111827] hover:border-[#1599D6] text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            Set Out
          </button>

          {selectedItems.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedItems([])}
              className="h-7 px-2 rounded-md border border-[#1599D6]/50 bg-[#1599D6]/20 text-[11px] font-medium text-sky-300 hover:text-white cursor-pointer whitespace-nowrap"
            >
              Clear ({selectedItems.length})
            </button>
          )}
        </div>

        {/* Center Info */}
        <div className="hidden xl:flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-300">
          <span className="text-sky-300 font-semibold">{formatTimecode(currentTime, true)}</span>
          <span className="text-slate-600">/</span>
          <span>{formatTimecode(clipDuration, true)}</span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-400">
            In {formatTimecode(clipStart)} – Out {formatTimecode(clipEnd)}
          </span>
        </div>

        {/* Right Zoom / Snap / Export */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={snapEnabled}
            onClick={onToggleSnap}
            title={snapEnabled ? 'Snap grid ON (0.25s)' : 'Snap grid OFF'}
            className={`h-7 px-2 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
              snapEnabled
                ? 'border-[#1599D6]/70 bg-[#1599D6]/20 text-sky-200'
                : 'border-[#2A364B] bg-[#111827] text-slate-400 hover:text-white'
            }`}
          >
            <Magnet className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>Snap</span>
          </button>

          <div className="flex items-center gap-1 rounded-md border border-[#2A364B] bg-[#111827] px-1.5 h-7">
            <button
              type="button"
              onClick={() => onZoomChange(1)}
              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                zoom === 1 ? 'bg-[#1599D6] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Fit
            </button>
            <button
              type="button"
              aria-label="Zoom out timeline"
              onClick={() => onZoomChange(Math.max(1, Number((zoom - 0.5).toFixed(1))))}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <ZoomOut className="w-3 h-3" aria-hidden="true" />
            </button>
            <input
              type="range"
              aria-label="Timeline zoom"
              min={1}
              max={4}
              step={0.5}
              value={zoom}
              onChange={(e) => onZoomChange(Number(e.target.value))}
              className="w-12 accent-[#1599D6] cursor-pointer hidden sm:block"
            />
            <button
              type="button"
              aria-label="Zoom in timeline"
              onClick={() => onZoomChange(Math.min(4, Number((zoom + 0.5).toFixed(1))))}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <ZoomIn className="w-3 h-3" aria-hidden="true" />
            </button>
            <span className="text-[10px] font-mono tabular-nums text-slate-400 w-7 text-right">
              {zoom}x
            </span>
          </div>

          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="h-7 px-2 rounded-md border border-[#2A364B] bg-[#111827] text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
          >
            {collapsed ? 'Expand' : 'Compact'}
          </button>

          <button
            type="button"
            onClick={onOpenExportModal}
            className="h-7 px-2.5 rounded-md bg-[#1599D6] hover:bg-[#1184BA] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-sm shadow-black/40"
          >
            <Download className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{isExporting ? exportLabel || 'Exporting...' : 'Export'}</span>
          </button>
        </div>
      </div>

      {/* Synchronized 7-Track Multitrack Timeline Area */}
      {!collapsed && (
        <div className="flex w-full min-w-0 bg-[#111827]">
          {/* Sticky Left Track Headers */}
          <div className="w-28 sm:w-32 shrink-0 border-r border-[#1D283A] bg-[#111827] select-none">
            {/* Ruler spacer */}
            <div className="h-6 px-2 border-b border-[#1D283A] flex items-center justify-between text-[10px] font-mono text-slate-400">
              <span>TRACKS (7)</span>
              <span className="text-sky-300">TIMECODE</span>
            </div>

            {trackRowMeta.map((tr) => {
              const vis = tr.id === 'A1' ? !isMuted && trackVisibility.A1 : trackVisibility[tr.id];
              const locked = trackLocks[tr.id];
              return (
                <div
                  key={tr.id}
                  className={`${tr.heightClass} px-1.5 border-b border-[#161F2E] flex items-center justify-between gap-1`}
                >
                  <div className="flex items-center gap-1 min-w-0">
                    <span className={`text-[10px] font-mono font-bold ${tr.accentText} w-4 shrink-0`}>
                      {tr.label}
                    </span>
                    <span
                      className={`text-[10px] font-medium truncate ${
                        vis ? 'text-slate-200' : 'text-slate-600 line-through'
                      }`}
                      title={tr.shortTitle}
                    >
                      {tr.shortTitle}
                    </span>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {tr.onAdd && (
                      <button
                        type="button"
                        disabled={locked}
                        onClick={tr.onAdd}
                        title={tr.addTitle}
                        className="w-4 h-4 rounded text-slate-400 hover:text-white hover:bg-[#1D283A] flex items-center justify-center cursor-pointer disabled:opacity-30"
                      >
                        <Plus className="w-2.5 h-2.5" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleTrackVisibility(tr.id)}
                      title={vis ? `Mute/Hide ${tr.shortTitle}` : `Show ${tr.shortTitle}`}
                      aria-label={vis ? `Hide ${tr.shortTitle}` : `Show ${tr.shortTitle}`}
                      className={`w-4 h-4 rounded flex items-center justify-center cursor-pointer ${
                        vis ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-400'
                      }`}
                    >
                      {vis ? (
                        <Eye className="w-2.5 h-2.5" aria-hidden="true" />
                      ) : (
                        <EyeOff className="w-2.5 h-2.5" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleTrackLock(tr.id)}
                      title={locked ? `Unlock ${tr.shortTitle}` : `Lock ${tr.shortTitle}`}
                      aria-label={locked ? `Unlock ${tr.shortTitle}` : `Lock ${tr.shortTitle}`}
                      className={`w-4 h-4 rounded flex items-center justify-center cursor-pointer ${
                        locked ? 'text-amber-400' : 'text-slate-500 hover:text-slate-200'
                      }`}
                    >
                      {locked ? (
                        <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                      ) : (
                        <Unlock className="w-2.5 h-2.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Synchronized Horizontally Scrollable Lanes */}
          <div className="flex-1 min-w-0 overflow-x-auto no-scrollbar">
            <div ref={trackLaneRef} style={{ width: `${zoom * 100}%` }} className="relative select-none">
              {/* Time Ruler */}
              <div
                onPointerDown={(e) => {
                  onSeekTo(toProjectTimeFromClientX(e.clientX));
                  setDragOp({ kind: 'playhead' });
                }}
                className="relative h-6 border-b border-[#1D283A] bg-[#111827] cursor-ew-resize"
              >
                {timelineTicks.map((tk, i) => (
                  <div
                    key={i}
                    style={{ left: `${tk.pct}%` }}
                    className={`absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none ${
                      i === timelineTicks.length - 1 ? '-translate-x-full items-end' : ''
                    }`}
                  >
                    <span className="h-1.5 w-px bg-[#2A364B]" />
                    <span className="text-[9px] font-mono tabular-nums text-slate-400 px-1 leading-none pb-0.5">
                      {tk.label}
                    </span>
                  </div>
                ))}

                {/* Playhead Cap */}
                <div
                  style={{ left: `${playheadPct}%` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-[#1599D6] pointer-events-none z-30"
                >
                  <span className="absolute -top-0.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-sm bg-[#1599D6] rotate-45 shadow" />
                </div>
              </div>

              {/* Track V1: Main Video Filmstrip & Trim Handles */}
              <div
                onPointerDown={(e) => {
                  onSelectElement('clip');
                  onSeekTo(toProjectTimeFromClientX(e.clientX));
                  setDragOp({ kind: 'playhead' });
                }}
                className={`relative h-[44px] shrink-0 box-border border-b border-[#1D283A] bg-[#070A11] overflow-hidden cursor-pointer ${
                  trackVisibility.V1 ? 'opacity-100' : 'opacity-35'
                } ${selectedElement === 'clip' ? 'ring-1 ring-inset ring-[#1599D6]/60' : ''}`}
              >
                <div className="grid grid-cols-8 h-full w-full opacity-80 pointer-events-none">
                  {Array.from({ length: project.thumbnailCount || 8 }).map((_, idx) => (
                    <img
                      key={idx}
                      src={mediaUrl(`/api/videos/${project.id}/thumbnail/${idx}`)}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.opacity = '0';
                      }}
                    />
                  ))}
                </div>
                <div
                  className="absolute inset-y-0 left-0 bg-black/75 pointer-events-none"
                  style={{ width: `${startPct}%` }}
                />
                <div
                  className="absolute inset-y-0 right-0 bg-black/75 pointer-events-none"
                  style={{ width: `${Math.max(0, 100 - endPct)}%` }}
                />
                <div
                  className="absolute inset-y-0 border-y-2 border-[#1599D6] bg-[#1599D6]/20 pointer-events-none"
                  style={{ left: `${startPct}%`, width: `${Math.max(0.5, endPct - startPct)}%` }}
                />

                {/* 2s Opening Hook Bar */}
                {hookStartRatio && (() => {
                  const leftPct = (hookStartRatio.hookTimestampStart / projectDur) * 100;
                  const widthPct = Math.max(
                    0.6,
                    ((hookStartRatio.hookTimestampEnd - hookStartRatio.hookTimestampStart) / projectDur) *
                      100
                  );
                  const priority = isPriorityHook(clip);
                  const hScore = getEffectiveHookScore(clip);
                  return (
                    <div
                      title={`2s Hook (${hScore}/100${clip.hookType ? ` · ${clip.hookType}` : ''})`}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      className={`absolute top-0 h-1.5 z-20 pointer-events-none ${
                        priority
                          ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]'
                          : 'bg-[#1599D6]'
                      }`}
                    />
                  );
                })()}

                {/* Trim Start Handle */}
                <div
                  role="slider"
                  aria-label="Clip start handle"
                  aria-valuemin={0}
                  aria-valuemax={clipEnd}
                  aria-valuenow={clipStart}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectElement('clip');
                    if (trackLocks.V1) return;
                    setDragOp({ kind: 'clip-start' });
                  }}
                  style={{ left: `calc(${startPct}% - 5px)` }}
                  className={`absolute inset-y-0 w-2.5 bg-sky-300 z-20 flex items-center justify-center rounded-l-sm ${
                    trackLocks.V1 ? 'opacity-45 cursor-not-allowed' : 'hover:bg-white cursor-ew-resize'
                  }`}
                >
                  <span className="w-0.5 h-4 bg-[#161F2E] rounded-full" />
                </div>

                {/* Trim End Handle */}
                <div
                  role="slider"
                  aria-label="Clip end handle"
                  aria-valuemin={clipStart}
                  aria-valuemax={projectDur}
                  aria-valuenow={clipEnd}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectElement('clip');
                    if (trackLocks.V1) return;
                    setDragOp({ kind: 'clip-end' });
                  }}
                  style={{ left: `calc(${endPct}% - 5px)` }}
                  className={`absolute inset-y-0 w-2.5 bg-sky-300 z-20 flex items-center justify-center rounded-r-sm ${
                    trackLocks.V1 ? 'opacity-45 cursor-not-allowed' : 'hover:bg-white cursor-ew-resize'
                  }`}
                >
                  <span className="w-0.5 h-4 bg-[#161F2E] rounded-full" />
                </div>
              </div>

              {/* Track V2: Secondary Video / Split B-Roll / AI Edit Decisions */}
              <div
                onPointerDown={(e) => {
                  onSelectElement('clip');
                  onSeekTo(toProjectTimeFromClientX(e.clientX));
                }}
                className={`relative h-[32px] shrink-0 box-border border-b border-[#1D283A] bg-[#111827] overflow-hidden cursor-pointer ${
                  trackVisibility.V2 ? 'opacity-100' : 'opacity-35'
                }`}
              >
                {clip.cropMode === 'split' && clip.splitSecondaryProjectId && (
                  <div
                    style={{ left: `${startPct}%`, width: `${Math.max(1.5, endPct - startPct)}%` }}
                    className="absolute inset-y-1 rounded bg-[#1599D6]/20 border border-[#1599D6]/50 px-1.5 flex items-center text-[9px] text-sky-300 truncate pointer-events-none"
                  >
                    Split B-Roll Feed
                  </div>
                )}

                {sortedDecisions.map((dec) => {
                  const leftPct = (dec.startTime / projectDur) * 100;
                  const widthPct = Math.max(0.8, ((dec.endTime - dec.startTime) / projectDur) * 100);
                  const active = isSelectedItem('V2', dec.id) || selectedDecisionId === dec.id;
                  const enabled = dec.enabled !== false;
                  return (
                    <div
                      key={dec.id}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        toggleSelectItem({ track: 'V2', id: dec.id }, e.shiftKey || e.metaKey || e.ctrlKey);
                        if (trackLocks.V2) return;
                        setDragOp({
                          kind: 'decision',
                          id: dec.id,
                          mode: 'move',
                          startClientX: e.clientX,
                          origStart: dec.startTime,
                          origEnd: dec.endTime,
                        });
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSeekTo(dec.startTime);
                      }}
                      title={`${AI_EDIT_EVENT_LABELS[dec.type]}: ${dec.label}`}
                      className={`group absolute inset-y-1 rounded px-1.5 flex items-center text-[9px] font-medium truncate border cursor-grab active:cursor-grabbing ${
                        active
                          ? 'bg-[#1599D6] border-white text-white z-20'
                          : enabled
                          ? 'bg-[#1D283A] border-[#1599D6]/50 text-sky-200 hover:border-[#1599D6] z-10'
                          : 'bg-slate-900/60 border-slate-700/50 text-slate-500 line-through z-10'
                      }`}
                    >
                      <span
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (trackLocks.V2) return;
                          setDragOp({
                            kind: 'decision',
                            id: dec.id,
                            mode: 'start',
                            startClientX: e.clientX,
                            origStart: dec.startTime,
                            origEnd: dec.endTime,
                          });
                        }}
                        className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize hover:bg-white/60 rounded-l"
                      />
                      <span className="truncate">{dec.label || AI_EDIT_EVENT_LABELS[dec.type]}</span>
                      <span
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (trackLocks.V2) return;
                          setDragOp({
                            kind: 'decision',
                            id: dec.id,
                            mode: 'end',
                            startClientX: e.clientX,
                            origStart: dec.startTime,
                            origEnd: dec.endTime,
                          });
                        }}
                        className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize hover:bg-white/60 rounded-r"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Track T1: Captions / Subtitles */}
              <div
                onPointerDown={(e) => {
                  onSelectElement('caption');
                  onSeekTo(toProjectTimeFromClientX(e.clientX));
                }}
                className={`relative h-[32px] shrink-0 box-border border-b border-[#1D283A] bg-[#111827] overflow-hidden cursor-pointer ${
                  trackVisibility.T1 ? 'opacity-100' : 'opacity-35'
                }`}
              >
                {sortedCaptions.map((beat) => {
                  const leftPct = (beat.start / projectDur) * 100;
                  const widthPct = Math.max(0.7, ((beat.end - beat.start) / projectDur) * 100);
                  const active = isSelectedItem('T1', beat.id);
                  const isLiveNow = currentTime >= beat.start && currentTime <= beat.end;
                  return (
                    <div
                      key={beat.id}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        toggleSelectItem({ track: 'T1', id: beat.id }, e.shiftKey || e.metaKey || e.ctrlKey);
                        if (trackLocks.T1) return;
                        setDragOp({
                          kind: 'caption',
                          id: beat.id,
                          mode: 'move',
                          startClientX: e.clientX,
                          origStart: beat.start,
                          origEnd: beat.end,
                        });
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSeekTo(beat.start);
                      }}
                      title={`${beat.text} (${formatTimecode(beat.start, true)}–${formatTimecode(beat.end, true)})`}
                      className={`absolute inset-y-1 rounded px-1.5 flex items-center text-[9px] font-semibold truncate border cursor-grab active:cursor-grabbing ${
                        active
                          ? 'bg-[#1599D6] border-white text-white z-20'
                          : isLiveNow
                          ? 'bg-[#1184BA] border-sky-300/60 text-white z-15'
                          : 'bg-[#1D283A] border-[#1599D6]/50 text-sky-200 hover:border-[#1599D6] z-10'
                      }`}
                    >
                      <span
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (trackLocks.T1) return;
                          setDragOp({
                            kind: 'caption',
                            id: beat.id,
                            mode: 'start',
                            startClientX: e.clientX,
                            origStart: beat.start,
                            origEnd: beat.end,
                          });
                        }}
                        className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize hover:bg-white/60 rounded-l"
                      />
                      <span className="truncate">{beat.text}</span>
                      <span
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (trackLocks.T1) return;
                          setDragOp({
                            kind: 'caption',
                            id: beat.id,
                            mode: 'end',
                            startClientX: e.clientX,
                            origStart: beat.start,
                            origEnd: beat.end,
                          });
                        }}
                        className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize hover:bg-white/60 rounded-r"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Track T2: Text & Hook Banners */}
              <div
                onPointerDown={(e) => {
                  onSelectElement('overlay');
                  onSeekTo(toProjectTimeFromClientX(e.clientX));
                }}
                className={`relative h-[32px] shrink-0 box-border border-b border-[#1D283A] bg-[#111827] overflow-hidden cursor-pointer ${
                  trackVisibility.T2 ? 'opacity-100' : 'opacity-35'
                }`}
              >
                {clip.gamingHookBanner?.enabled && (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectElement('overlay');
                      onSeekTo(clipStart);
                    }}
                    style={{ left: `${startPct}%`, width: `${Math.max(1.2, endPct - startPct)}%` }}
                    title={`Hook Banner: ${(clip.gamingHookBanner.text || '').replace(/\n/g, ' / ')}`}
                    className="absolute top-0.5 h-2 rounded-sm bg-cyan-500/45 border border-cyan-300/60 px-1 flex items-center text-[8px] font-bold text-cyan-100 truncate z-10"
                  >
                    HOOK: {(clip.gamingHookBanner.text || 'Banner').split('\n')[0]}
                  </div>
                )}

                {clip.onScreenTextEnabled &&
                  sortedOverlays.map((item) => {
                    const leftPct = (item.start / projectDur) * 100;
                    const widthPct = Math.max(0.8, ((item.end - item.start) / projectDur) * 100);
                    const active = isSelectedItem('T2', item.id);
                    return (
                      <div
                        key={item.id}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          toggleSelectItem(
                            { track: 'T2', id: item.id },
                            e.shiftKey || e.metaKey || e.ctrlKey
                          );
                          if (trackLocks.T2) return;
                          setDragOp({
                            kind: 'overlay',
                            id: item.id,
                            mode: 'move',
                            startClientX: e.clientX,
                            origStart: item.start,
                            origEnd: item.end,
                          });
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSeekTo(item.start);
                        }}
                        title={`${item.text} (${formatTimecode(item.start)}–${formatTimecode(item.end)})`}
                        className={`absolute bottom-0.5 top-2 rounded px-1.5 flex items-center text-[9px] font-semibold truncate border cursor-grab active:cursor-grabbing ${
                          active
                            ? 'bg-sky-600 border-white text-white z-20'
                            : 'bg-sky-950/80 border-sky-400/55 text-sky-100 hover:border-sky-300 z-15'
                        }`}
                      >
                        <span
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            if (trackLocks.T2) return;
                            setDragOp({
                              kind: 'overlay',
                              id: item.id,
                              mode: 'start',
                              startClientX: e.clientX,
                              origStart: item.start,
                              origEnd: item.end,
                            });
                          }}
                          className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize hover:bg-white/60 rounded-l"
                        />
                        <span className="truncate">{item.text}</span>
                        <span
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            if (trackLocks.T2) return;
                            setDragOp({
                              kind: 'overlay',
                              id: item.id,
                              mode: 'end',
                              startClientX: e.clientX,
                              origStart: item.start,
                              origEnd: item.end,
                            });
                          }}
                          className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize hover:bg-white/60 rounded-r"
                        />
                      </div>
                    );
                  })}
              </div>

              {/* Track A1: Original Audio Waveform */}
              <div
                onPointerDown={(e) => {
                  onSelectElement('audio');
                  onSeekTo(toProjectTimeFromClientX(e.clientX));
                }}
                className={`relative h-[36px] shrink-0 box-border border-b border-[#1D283A] bg-[#111827] px-1 flex items-center gap-[2px] overflow-hidden cursor-pointer ${
                  !isMuted && trackVisibility.A1 ? 'opacity-100' : 'opacity-35'
                } ${selectedElement === 'audio' ? 'ring-1 ring-inset ring-emerald-400/45' : ''}`}
              >
                {audioWaveformBars.map((bar) => {
                  const inClip = bar.t >= clipStart && bar.t <= clipEnd;
                  return (
                    <span
                      key={bar.idx}
                      style={{ height: `${bar.pct}%` }}
                      className={`flex-1 min-w-[1px] rounded-full ${
                        inClip
                          ? 'bg-gradient-to-t from-emerald-600/80 via-teal-400/85 to-emerald-300/90'
                          : 'bg-slate-700/30'
                      }`}
                    />
                  );
                })}
                {(clip.audioFadeInSec || 0) > 0 && (
                  <span
                    style={{ left: `${startPct}%` }}
                    className="absolute top-0.5 px-1 rounded bg-emerald-950/85 text-[8px] font-mono text-emerald-300 pointer-events-none"
                  >
                    In {clip.audioFadeInSec}s
                  </span>
                )}
                {(clip.audioFadeOutSec || 0) > 0 && (
                  <span
                    style={{ left: `${endPct}%` }}
                    className="absolute top-0.5 -translate-x-full px-1 rounded bg-emerald-950/85 text-[8px] font-mono text-emerald-300 pointer-events-none"
                  >
                    Out {clip.audioFadeOutSec}s
                  </span>
                )}
              </div>

              {/* Track A2: Background Music Bed */}
              <div
                onPointerDown={(e) => {
                  onSelectElement('audio');
                  onSeekTo(toProjectTimeFromClientX(e.clientX));
                }}
                className={`relative h-[28px] shrink-0 box-border border-b border-[#1D283A] bg-[#111827] overflow-hidden cursor-pointer ${
                  trackVisibility.A2 ? 'opacity-100' : 'opacity-35'
                }`}
              >
                {clip.backgroundMusicEnabled ? (
                  <div
                    style={{ left: `${startPct}%`, width: `${Math.max(1.5, endPct - startPct)}%` }}
                    className="absolute inset-y-0.5 rounded bg-teal-950/80 border border-teal-400/50 px-1.5 flex items-center justify-between gap-2 text-[9px] text-teal-100 truncate"
                  >
                    <span className="truncate font-medium">♪ {bgmLabel}</span>
                    <span className="font-mono text-[8px] text-teal-300 shrink-0">
                      {Math.round((clip.backgroundMusicVolume ?? 0.25) * 100)}%
                    </span>
                  </div>
                ) : (
                  <span className="px-2 text-[9px] text-slate-600 leading-6 pointer-events-none">
                    No background music active
                  </span>
                )}
              </div>

              {/* Track A3: Sound Effects Cues */}
              <div
                onPointerDown={(e) => {
                  onSelectElement('audio');
                  onSeekTo(toProjectTimeFromClientX(e.clientX));
                }}
                className={`relative h-[28px] shrink-0 box-border bg-[#111827] overflow-hidden cursor-pointer ${
                  trackVisibility.A3 ? 'opacity-100' : 'opacity-35'
                }`}
              >
                {sortedSfx.map((cue) => {
                  const pct = (cue.time / projectDur) * 100;
                  const active = isSelectedItem('A3', cue.id);
                  const sfxLabel = SFX_BY_ID[cue.sfxId]?.label || cue.sfxId;
                  return (
                    <button
                      key={cue.id}
                      type="button"
                      style={{ left: `${pct}%` }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        toggleSelectItem(
                          { track: 'A3', id: cue.id },
                          e.shiftKey || e.metaKey || e.ctrlKey
                        );
                        onPreviewSfx(cue.sfxId);
                        if (trackLocks.A3) return;
                        setDragOp({
                          kind: 'sfx',
                          id: cue.id,
                          startClientX: e.clientX,
                          origTime: cue.time,
                        });
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSeekTo(cue.time);
                      }}
                      title={`SFX ${sfxLabel} @ ${formatTimecode(cue.time, true)}`}
                      className={`absolute top-0.5 bottom-0.5 -translate-x-1/2 px-1.5 rounded border text-[8px] font-semibold whitespace-nowrap cursor-grab active:cursor-grabbing ${
                        active
                          ? 'bg-amber-500 border-white text-slate-950 z-20'
                          : 'bg-amber-950/85 border-amber-400/60 text-amber-200 hover:border-amber-200 z-10'
                      }`}
                    >
                      {sfxLabel}
                    </button>
                  );
                })}
              </div>

              {/* Global Vertical Playhead Hairline across all 7 lanes */}
              <div
                style={{ left: `${playheadPct}%` }}
                className="absolute top-6 bottom-0 w-0.5 bg-white/95 shadow-[0_0_8px_rgba(167,139,250,0.9)] z-30 pointer-events-none"
              />
            </div>
          </div>
        </div>
      )}

      {/* Selected Item Inline Editor / Quick Subtitle Strip */}
      <div className="px-2.5 py-1.5 border-t border-[#1D283A] bg-[#111827] flex flex-wrap items-center justify-between gap-2 text-[11px]">
        {singleCaptionBeat ? (
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            <span className="text-[10px] font-mono font-bold text-sky-300 shrink-0">
              T1 CAPTION
            </span>
            <input
              type="text"
              value={singleCaptionBeat.text}
              disabled={trackLocks.T1}
              onChange={(e) =>
                onUpdateClip({
                  captions: clip.captions.map((c) =>
                    c.id === singleCaptionBeat.id
                      ? { ...c, text: e.target.value, words: undefined }
                      : c
                  ),
                })
              }
              className="flex-1 min-w-[160px] h-7 rounded-md border border-[#2A364B] bg-[#111827] px-2 text-xs text-slate-100"
            />
            <input
              type="text"
              value={singleCaptionBeat.emphasisWord || ''}
              disabled={trackLocks.T1}
              placeholder="Highlight word"
              onChange={(e) =>
                onUpdateClip({
                  captions: clip.captions.map((c) =>
                    c.id === singleCaptionBeat.id
                      ? { ...c, emphasisWord: e.target.value || undefined }
                      : c
                  ),
                })
              }
              className="w-28 h-7 rounded-md border border-[#2A364B] bg-[#111827] px-2 text-xs text-amber-200"
            />
            <span className="text-[10px] font-mono tabular-nums text-slate-400">
              {formatTimecode(singleCaptionBeat.start, true)}–
              {formatTimecode(singleCaptionBeat.end, true)}
            </span>
          </div>
        ) : singleOverlayItem ? (
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            <span className="text-[10px] font-mono font-bold text-sky-300 shrink-0">T2 TEXT</span>
            <input
              type="text"
              value={singleOverlayItem.text}
              disabled={trackLocks.T2}
              onChange={(e) =>
                onUpdateClip({
                  onScreenTexts: (clip.onScreenTexts || []).map((o) =>
                    o.id === singleOverlayItem.id ? { ...o, text: e.target.value } : o
                  ),
                })
              }
              className="flex-1 min-w-[160px] h-7 rounded-md border border-[#2A364B] bg-[#111827] px-2 text-xs text-slate-100"
            />
            <span className="text-[10px] font-mono tabular-nums text-slate-400">
              {formatTimecode(singleOverlayItem.start, true)}–
              {formatTimecode(singleOverlayItem.end, true)}
            </span>
          </div>
        ) : singleDecisionItem ? (
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            <span className="text-[10px] font-mono font-bold text-sky-300 shrink-0">
              V2 AI CUT
            </span>
            <span className="text-xs font-medium text-slate-200 truncate">
              {AI_EDIT_EVENT_LABELS[singleDecisionItem.type]} — {singleDecisionItem.label}
            </span>
            <button
              type="button"
              disabled={trackLocks.V2}
              onClick={() =>
                onUpdateClip({
                  aiEditDecisions: (clip.aiEditDecisions || []).map((d) =>
                    d.id === singleDecisionItem.id
                      ? { ...d, enabled: d.enabled === false }
                      : d
                  ),
                })
              }
              className="h-6 px-2 rounded border border-[#2A364B] bg-[#161F2E] text-[10px] text-slate-200 hover:text-white cursor-pointer"
            >
              {singleDecisionItem.enabled === false ? 'Enable' : 'Disable'}
            </button>
          </div>
        ) : singleSfxItem ? (
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            <span className="text-[10px] font-mono font-bold text-amber-300 shrink-0">
              A3 SFX CUE
            </span>
            <span className="text-xs font-medium text-slate-200">
              {SFX_BY_ID[singleSfxItem.sfxId]?.label || singleSfxItem.sfxId} @{' '}
              {formatTimecode(singleSfxItem.time, true)}
            </span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={singleSfxItem.volume}
              disabled={trackLocks.A3}
              onChange={(e) =>
                onUpdateClip({
                  sfxCues: (clip.sfxCues || []).map((s) =>
                    s.id === singleSfxItem.id ? { ...s, volume: Number(e.target.value) } : s
                  ),
                })
              }
              className="w-24 accent-amber-400 cursor-pointer"
            />
          </div>
        ) : (
          <div className="flex items-center gap-2 text-slate-400 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {sortedCaptions.length} captions · {sortedOverlays.length} overlays ·{' '}
              {sortedDecisions.length} AI cuts · {sortedSfx.length} SFX cues (Shift+Click multi-select,
              Del removes)
            </span>
          </div>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          {onTriggerSubtitleUpload && (
            <button
              type="button"
              onClick={onTriggerSubtitleUpload}
              className="h-7 px-2 rounded-md border border-[#2A364B] bg-[#161F2E] hover:border-[#1599D6] text-slate-200 hover:text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3 h-3" aria-hidden="true" />
              <span>Import SRT</span>
            </button>
          )}
          <button
            type="button"
            disabled={isSyncingCaptions}
            onClick={onSyncCaptions}
            className="h-7 px-2.5 rounded-md bg-[#1599D6] hover:bg-[#1184BA] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3 h-3 ${isSyncingCaptions ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isSyncingCaptions ? 'Syncing...' : 'Auto Sync'}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
