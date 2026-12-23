import React, { useRef, useState } from 'react';
import {
  BookmarkPlus,
  Image as ImageIcon,
  PenTool,
  Trash2,
  Type,
  Upload,
  Check,
} from 'lucide-react';
import type {
  SavedSignatureAsset,
  SignatureConfig,
  SignatureFontStyle,
  WatermarkPosition,
} from '../types';
import {
  DEFAULT_SIGNATURE_CONFIG,
  normalizeSignatureImageToPng,
  resolveSignatureCoordsPct,
  signatureFontClass,
} from '../lib/signatures';

interface SignaturePanelProps {
  signature?: SignatureConfig;
  clipDuration: number;
  savedSignatures: SavedSignatureAsset[];
  onChange: (next: SignatureConfig) => void;
  onSaveSignature: (asset: SavedSignatureAsset) => void;
  onDeleteSavedSignature: (id: string) => void;
  onApplyToAll?: (sig: SignatureConfig) => void;
}

const FONT_STYLES: Array<{ value: SignatureFontStyle; label: string }> = [
  { value: 'script', label: 'Script' },
  { value: 'serif', label: 'Serif' },
  { value: 'mono', label: 'Mono' },
  { value: 'bold', label: 'Bold' },
];

const POSITION_PRESETS: Array<{ value: WatermarkPosition; label: string }> = [
  { value: 'top-left', label: 'Top L' },
  { value: 'top-right', label: 'Top R' },
  { value: 'center', label: 'Center' },
  { value: 'bottom-left', label: 'Bot L' },
  { value: 'bottom-right', label: 'Bot R' },
  { value: 'custom', label: 'Custom' },
];

export const SignaturePanel: React.FC<SignaturePanelProps> = ({
  signature,
  clipDuration,
  savedSignatures,
  onChange,
  onSaveSignature,
  onDeleteSavedSignature,
  onApplyToAll,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saveName, setSaveName] = useState('');
  const [justAppliedAll, setJustAppliedAll] = useState(false);

  const current: SignatureConfig = {
    ...DEFAULT_SIGNATURE_CONFIG,
    ...(signature || {}),
  };

  const safeDur = Math.max(1, Number.isFinite(clipDuration) ? clipDuration : 15);
  const coords = resolveSignatureCoordsPct(current);

  const update = (patch: Partial<SignatureConfig>) => {
    onChange({ ...current, ...patch });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    if (!file.type.startsWith('image/')) {
      setUploadError('Please upload a PNG or image file.');
      return;
    }
    try {
      const pngDataUrl = await normalizeSignatureImageToPng(file, 900);
      update({
        enabled: true,
        type: 'image',
        imageDataUrl: pngDataUrl,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to load signature image.');
    }
  };

  const handleSaveCurrent = () => {
    const hasPayload =
      current.type === 'image' ? Boolean(current.imageDataUrl) : Boolean(current.text?.trim());
    if (!hasPayload) return;
    const label =
      saveName.trim() ||
      (current.type === 'text' ? current.text?.trim().slice(0, 24) : '') ||
      `Signature ${savedSignatures.length + 1}`;
    const asset: SavedSignatureAsset = {
      id: `sig_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: label,
      type: current.type,
      text: current.text,
      fontStyle: current.fontStyle,
      color: current.color,
      imageDataUrl: current.imageDataUrl,
      defaultOpacity: current.opacity,
      defaultScale: current.scale,
      defaultPosition: current.position,
      defaultX: current.x,
      defaultY: current.y,
      createdAt: new Date().toISOString(),
    };
    onSaveSignature(asset);
    update({ savedId: asset.id });
    setSaveName('');
  };

  const handleLoadSaved = (asset: SavedSignatureAsset) => {
    onChange({
      ...current,
      enabled: true,
      type: asset.type,
      text: asset.text || '',
      fontStyle: asset.fontStyle || 'script',
      color: asset.color || '#FFFFFF',
      imageDataUrl: asset.imageDataUrl,
      opacity: asset.defaultOpacity ?? 0.85,
      scale: asset.defaultScale ?? 1.0,
      position: asset.defaultPosition || 'bottom-right',
      x: asset.defaultX,
      y: asset.defaultY,
      savedId: asset.id,
    });
  };

  const canSave =
    current.type === 'image' ? Boolean(current.imageDataUrl) : Boolean(current.text?.trim());

  return (
    <div className="space-y-3">
      {/* Header + enable toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <PenTool className="w-3.5 h-3.5 text-[#1599D6] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#172033] truncate">Creator Signature</div>
            <div className="text-[10px] text-zinc-500">
              Separate from captions &amp; watermark
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => update({ enabled: !current.enabled })}
          className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
            current.enabled
              ? 'bg-[#1599D6] text-white'
              : 'bg-[#F5F8FC] text-zinc-400 hover:text-[#172033]'
          }`}
        >
          {current.enabled ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Mode toggle: Text vs Transparent PNG */}
      <div className="grid grid-cols-2 gap-1 bg-[#F5F8FC] p-1 rounded-lg">
        <button
          type="button"
          onClick={() => update({ type: 'text', enabled: true })}
          className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
            current.type === 'text'
              ? 'bg-[#1599D6] text-white'
              : 'text-zinc-400 hover:text-[#172033]'
          }`}
        >
          <Type className="w-3 h-3" />
          Text Sign
        </button>
        <button
          type="button"
          onClick={() => update({ type: 'image', enabled: true })}
          className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
            current.type === 'image'
              ? 'bg-[#1599D6] text-white'
              : 'text-zinc-400 hover:text-[#172033]'
          }`}
        >
          <ImageIcon className="w-3 h-3" />
          PNG Sign
        </button>
      </div>

      {/* Text signature editor */}
      {current.type === 'text' ? (
        <div className="space-y-2">
          <input
            type="text"
            value={current.text || ''}
            onChange={(e) => update({ text: e.target.value, enabled: true })}
            placeholder="e.g. @yourhandle or Vineet"
            maxLength={80}
            className="w-full bg-[#F5F8FC] border border-[#E3EAF1] rounded-lg px-2.5 py-1.5 text-xs text-[#172033] placeholder-zinc-500 focus:outline-none focus:border-[#1599D6]"
          />

          <div className="flex items-center gap-1.5">
            <div className="grid grid-cols-4 gap-1 flex-1">
              {FONT_STYLES.map((fs) => (
                <button
                  key={fs.value}
                  type="button"
                  onClick={() => update({ fontStyle: fs.value })}
                  className={`py-1 rounded text-[10px] border transition-colors cursor-pointer ${
                    current.fontStyle === fs.value
                      ? 'bg-[#E5F4FC] border-[#B9E0F4] text-[#172033]'
                      : 'bg-[#F5F8FC] border-[#E3EAF1] text-zinc-400 hover:text-[#172033]'
                  }`}
                >
                  {fs.label}
                </button>
              ))}
            </div>
            <input
              type="color"
              aria-label="Signature text color"
              value={current.color || '#FFFFFF'}
              onChange={(e) => update({ color: e.target.value })}
              className="w-7 h-7 rounded border border-[#E3EAF1] bg-transparent cursor-pointer shrink-0"
            />
          </div>

          {current.text?.trim() && (
            <div className="rounded-lg bg-black/40 border border-[#E3EAF1] py-2 px-3 text-center overflow-hidden">
              <span
                className={`text-lg ${signatureFontClass(current.fontStyle)}`}
                style={{ color: current.color || '#FFFFFF', opacity: current.opacity ?? 0.85 }}
              >
                {current.text}
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/webp,image/jpeg,image/gif"
            className="hidden"
            onChange={handleImageUpload}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border border-dashed border-[#B9E0F4] bg-[#E5F4FC] hover:bg-[#D4ECFA] text-xs text-[#1599D6] font-medium transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {current.imageDataUrl ? 'Replace Signature PNG' : 'Upload Transparent PNG'}
          </button>
          {uploadError && <p className="text-[10px] text-red-700">{uploadError}</p>}
          {current.imageDataUrl && (
            <div className="relative rounded-lg border border-[#E3EAF1] bg-[repeating-conic-gradient(#1f1a2e_0%_25%,#141021_0%_50%)] bg-[length:14px_14px] p-2 flex items-center justify-center">
              <img
                src={current.imageDataUrl}
                alt="Signature preview"
                className="max-h-14 object-contain"
                style={{ opacity: current.opacity ?? 0.85 }}
              />
              <button
                type="button"
                onClick={() => update({ imageDataUrl: undefined, enabled: false })}
                title="Remove signature image"
                className="absolute top-1 right-1 p-1 rounded bg-black/60 text-zinc-300 hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Position presets & manual X/Y */}
      <div className="space-y-1.5">
        <div className="text-[10px] text-zinc-400">Position (or drag on preview)</div>
        <div className="grid grid-cols-3 gap-1">
          {POSITION_PRESETS.map((pos) => (
            <button
              key={pos.value}
              type="button"
              onClick={() => {
                if (pos.value === 'custom') {
                  update({ position: 'custom', x: coords.xPct, y: coords.yPct });
                } else {
                  update({ position: pos.value });
                }
              }}
              className={`py-1 rounded text-[10px] border transition-colors cursor-pointer ${
                current.position === pos.value
                  ? 'bg-[#E5F4FC] border-[#B9E0F4] text-[#172033]'
                  : 'bg-[#F5F8FC] border-[#E3EAF1] text-zinc-400 hover:text-[#172033]'
              }`}
            >
              {pos.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <div>
            <div className="flex justify-between text-[10px] text-zinc-400">
              <span>X</span>
              <span>{Math.round(coords.xPct)}%</span>
            </div>
            <input
              type="range"
              min={4}
              max={96}
              value={Math.round(coords.xPct)}
              onChange={(e) =>
                update({ position: 'custom', x: Number(e.target.value), y: coords.yPct })
              }
              className="w-full accent-[#1599D6]"
            />
          </div>
          <div>
            <div className="flex justify-between text-[10px] text-zinc-400">
              <span>Y</span>
              <span>{Math.round(coords.yPct)}%</span>
            </div>
            <input
              type="range"
              min={4}
              max={96}
              value={Math.round(coords.yPct)}
              onChange={(e) =>
                update({ position: 'custom', x: coords.xPct, y: Number(e.target.value) })
              }
              className="w-full accent-[#1599D6]"
            />
          </div>
        </div>
      </div>

      {/* Scale & Opacity */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <div className="flex justify-between text-[10px] text-zinc-400">
            <span>Size</span>
            <span>{Math.round((current.scale ?? 1) * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.3}
            max={2.4}
            step={0.05}
            value={current.scale ?? 1}
            onChange={(e) => update({ scale: Number(e.target.value) })}
            className="w-full accent-[#1599D6]"
          />
        </div>
        <div>
          <div className="flex justify-between text-[10px] text-zinc-400">
            <span>Opacity</span>
            <span>{Math.round((current.opacity ?? 0.85) * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.15}
            max={1}
            step={0.05}
            value={current.opacity ?? 0.85}
            onChange={(e) => update({ opacity: Number(e.target.value) })}
            className="w-full accent-[#1599D6]"
          />
        </div>
      </div>

      {/* Timing */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[10px] text-zinc-400 mb-0.5">Start (s)</label>
          <input
            type="number"
            min={0}
            max={safeDur}
            step={0.1}
            value={current.startTime ?? 0}
            onChange={(e) =>
              update({ startTime: Math.max(0, Math.min(safeDur, Number(e.target.value) || 0)) })
            }
            className="w-full bg-[#F5F8FC] border border-[#E3EAF1] rounded px-2 py-1 text-[11px] text-[#172033]"
          />
        </div>
        <div>
          <label className="block text-[10px] text-zinc-400 mb-0.5">Duration (0 = full)</label>
          <input
            type="number"
            min={0}
            max={safeDur}
            step={0.1}
            value={current.duration ?? 0}
            onChange={(e) =>
              update({ duration: Math.max(0, Math.min(safeDur, Number(e.target.value) || 0)) })
            }
            className="w-full bg-[#F5F8FC] border border-[#E3EAF1] rounded px-2 py-1 text-[11px] text-[#172033]"
          />
        </div>
      </div>

      {/* Save & Apply Actions */}
      <div className="flex items-center gap-1.5 pt-1">
        <input
          type="text"
          value={saveName}
          onChange={(e) => setSaveName(e.target.value)}
          placeholder="Save name..."
          className="flex-1 min-w-0 bg-[#F5F8FC] border border-[#E3EAF1] rounded-lg px-2 py-1 text-[11px] text-[#172033] placeholder-zinc-500"
        />
        <button
          type="button"
          disabled={!canSave}
          onClick={handleSaveCurrent}
          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F5F8FC] hover:bg-[#E5F4FC] disabled:opacity-40 text-[11px] text-[#172033] font-medium cursor-pointer"
        >
          <BookmarkPlus className="w-3 h-3" />
          Save
        </button>
      </div>

      {onApplyToAll && canSave && (
        <button
          type="button"
          onClick={() => {
            onApplyToAll({ ...current, enabled: true });
            setJustAppliedAll(true);
            setTimeout(() => setJustAppliedAll(false), 1800);
          }}
          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-[#E5F4FC] hover:bg-[#D4ECFA] border border-[#B9E0F4] text-[11px] text-[#1599D6] font-medium transition-colors cursor-pointer"
        >
          {justAppliedAll ? (
            <>
              <Check className="w-3.5 h-3.5" /> Applied to All Clips
            </>
          ) : (
            'Apply Signature to All Clips'
          )}
        </button>
      )}

      {/* Saved Library */}
      {savedSignatures.length > 0 && (
        <div className="space-y-1 pt-1 border-t border-[#E3EAF1]">
          <div className="text-[10px] text-zinc-400">Saved Signatures ({savedSignatures.length})</div>
          <div className="space-y-1 max-h-32 overflow-y-auto pr-0.5">
            {savedSignatures.map((asset) => (
              <div
                key={asset.id}
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-[#F5F8FC] border border-[#E3EAF1] hover:bg-[#E5F4FC]"
              >
                <button
                  type="button"
                  onClick={() => handleLoadSaved(asset)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                >
                  {asset.type === 'image' && asset.imageDataUrl ? (
                    <img
                      src={asset.imageDataUrl}
                      alt={asset.name}
                      className="w-6 h-5 object-contain bg-black/40 rounded"
                    />
                  ) : (
                    <Type className="w-3.5 h-3.5 text-[#1599D6] shrink-0" />
                  )}
                  <span className="text-[11px] text-[#172033] truncate">{asset.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSavedSignature(asset.id)}
                  title="Delete saved signature"
                  className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
