import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Plus,
  Trash2,
  SlidersHorizontal,
} from 'lucide-react';
import type { EffectLayer, EffectLayerPosition, EffectLayerType, FlashColor } from '../types';
import { EFFECT_LAYER_CATALOG, createEffectLayer } from '../lib/effectLayers';

interface EffectLayersPanelProps {
  layers: EffectLayer[];
  clipDuration: number;
  onChange: (nextLayers: EffectLayer[]) => void;
  compact?: boolean;
}

const POSITION_OPTIONS: Array<{ value: EffectLayerPosition; label: string }> = [
  { value: 'full', label: 'Full Frame' },
  { value: 'center', label: 'Center' },
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
];

const FLASH_COLOR_OPTIONS: Array<{ value: FlashColor; label: string }> = [
  { value: 'white', label: 'White' },
  { value: 'red', label: 'Red' },
  { value: 'blue', label: 'Blue' },
  { value: 'yellow', label: 'Yellow' },
  { value: 'green', label: 'Green' },
];

export const EffectLayersPanel: React.FC<EffectLayersPanelProps> = ({
  layers,
  clipDuration,
  onChange,
  compact = false,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(layers[0]?.id || null);
  const [selectedTypeToAdd, setSelectedTypeToAdd] = useState<EffectLayerType>('warm-cinematic');

  const safeDur = Math.max(1, Number.isFinite(clipDuration) ? clipDuration : 15);
  const activeCount = layers.filter((l) => l.enabled && l.intensity > 0).length;

  const handleAddLayer = (type: EffectLayerType) => {
    const newLayer = createEffectLayer(type, {
      startTime: 0,
      duration:
        type === 'impact-flash'
          ? Math.min(0.6, safeDur)
          : type === 'zoom-punch'
          ? Math.min(2.2, safeDur)
          : type === 'camera-shake'
          ? Math.min(1.4, safeDur)
          : 0,
    });
    const next = [...layers, newLayer];
    onChange(next);
    setExpandedId(newLayer.id);
  };

  const handleUpdate = (id: string, patch: Partial<EffectLayer>) => {
    onChange(layers.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const handleUpdateParam = (id: string, paramPatch: Partial<NonNullable<EffectLayer['params']>>) => {
    onChange(
      layers.map((l) =>
        l.id === id ? { ...l, params: { ...(l.params || {}), ...paramPatch } } : l
      )
    );
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= layers.length) return;
    const copy = [...layers];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChange(copy);
  };

  const handleDuplicate = (layer: EffectLayer) => {
    const dup: EffectLayer = {
      ...layer,
      id: `fx_${layer.type}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      label: `${layer.label} Copy`,
      params: layer.params ? { ...layer.params } : undefined,
    };
    onChange([...layers, dup]);
    setExpandedId(dup.id);
  };

  const handleDelete = (id: string) => {
    const next = layers.filter((l) => l.id !== id);
    onChange(next);
    if (expandedId === id) {
      setExpandedId(next[0]?.id || null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-3.5 h-3.5 text-[#1599D6] shrink-0" />
          <span className="text-xs font-semibold text-[#172033] truncate">
            Stacked Effect Layers
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#E5F4FC] text-[#1599D6] font-medium">
            {activeCount}/{layers.length} active
          </span>
        </div>
        {layers.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-[10px] text-zinc-400 hover:text-red-800 transition-colors cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      {/* Add new effect layer */}
      <div className="flex items-center gap-1.5">
        <select
          value={selectedTypeToAdd}
          onChange={(e) => setSelectedTypeToAdd(e.target.value as EffectLayerType)}
          aria-label="Effect layer type"
          className="flex-1 min-w-0 bg-[#F5F8FC] border border-[#E3EAF1] rounded-lg px-2 py-1.5 text-xs text-[#172033] focus:outline-none focus:border-[#1599D6]"
        >
          {EFFECT_LAYER_CATALOG.map((tpl) => (
            <option key={tpl.type} value={tpl.type} className="bg-[#F5F8FC] text-[#172033]">
              {tpl.label} — {tpl.description}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => handleAddLayer(selectedTypeToAdd)}
          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1599D6] hover:bg-[#1184BA] text-white text-xs font-medium transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </div>

      {/* Quick-add buttons for common stackables */}
      {!compact && (
        <div className="flex flex-wrap gap-1">
          {(['warm-cinematic', 'vignette', 'glow-pulse', 'zoom-punch', 'camera-shake', 'sharpen'] as EffectLayerType[]).map(
            (type) => {
              const tpl = EFFECT_LAYER_CATALOG.find((t) => t.type === type)!;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleAddLayer(type)}
                  className="text-[10px] px-2 py-1 rounded bg-[#F5F8FC] hover:bg-[#D4ECFA] border border-[#E3EAF1] text-zinc-300 hover:text-[#172033] transition-colors cursor-pointer"
                >
                  + {tpl.label}
                </button>
              );
            }
          )}
        </div>
      )}

      {/* Layer Stack */}
      {layers.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#E3EAF1] bg-[#F5F8FC] px-3 py-3 text-center">
          <p className="text-[11px] text-zinc-400">
            No stacked layers yet. Add effects to combine them with independent timing, intensity, and position.
          </p>
        </div>
      ) : (
        <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-0.5">
          {layers.map((layer, index) => {
            const isExpanded = expandedId === layer.id;
            const windowLabel =
              !layer.duration || layer.duration <= 0
                ? 'Full clip'
                : `${layer.startTime.toFixed(1)}s–${Math.min(safeDur, layer.startTime + layer.duration).toFixed(1)}s`;

            return (
              <div
                key={layer.id}
                className={`rounded-lg border transition-colors ${
                  layer.enabled
                    ? 'bg-[#F5F8FC] border-[#E3EAF1]'
                    : 'bg-white/[0.01] border-[#E3EAF1] opacity-60'
                }`}
              >
                {/* Header row */}
                <div className="flex items-center gap-1.5 px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => handleUpdate(layer.id, { enabled: !layer.enabled })}
                    title={layer.enabled ? 'Disable layer' : 'Enable layer'}
                    className={`p-1 rounded transition-colors cursor-pointer ${
                      layer.enabled ? 'text-[#1599D6] hover:bg-[#D4ECFA]' : 'text-zinc-500 hover:bg-[#E5F4FC]'
                    }`}
                  >
                    {layer.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : layer.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-[#172033] truncate">
                        {index + 1}. {layer.label}
                      </span>
                      <span className="text-[10px] text-zinc-400 shrink-0">
                        {layer.intensity}%
                      </span>
                    </div>
                    <div className="text-[10px] text-zinc-500 truncate">
                      {windowLabel} · {layer.position}
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => handleMove(index, -1)}
                      title="Move layer up"
                      className="p-1 rounded text-zinc-400 hover:text-[#172033] hover:bg-[#E5F4FC] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={index === layers.length - 1}
                      onClick={() => handleMove(index, 1)}
                      title="Move layer down"
                      className="p-1 rounded text-zinc-400 hover:text-[#172033] hover:bg-[#E5F4FC] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : layer.id)}
                      title="Configure layer"
                      className={`p-1 rounded cursor-pointer ${
                        isExpanded
                          ? 'text-[#1599D6] bg-[#E5F4FC]'
                          : 'text-zinc-400 hover:text-[#172033] hover:bg-[#E5F4FC]'
                      }`}
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(layer)}
                      title="Duplicate layer"
                      className="p-1 rounded text-zinc-400 hover:text-[#172033] hover:bg-[#E5F4FC] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(layer.id)}
                      title="Remove layer"
                      className="p-1 rounded text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Controls body */}
                {isExpanded && (
                  <div className="px-2.5 pb-2.5 pt-1 border-t border-[#E3EAF1] space-y-2">
                    <div>
                      <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                        <span>Intensity</span>
                        <span className="text-zinc-200">{layer.intensity}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={layer.intensity}
                        onChange={(e) =>
                          handleUpdate(layer.id, { intensity: Number(e.target.value) })
                        }
                        className="w-full accent-[#1599D6]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-0.5">
                          Start (s)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={safeDur}
                          step={0.1}
                          value={layer.startTime}
                          onChange={(e) =>
                            handleUpdate(layer.id, {
                              startTime: Math.max(0, Math.min(safeDur, Number(e.target.value) || 0)),
                            })
                          }
                          className="w-full bg-[#F5F8FC] border border-[#E3EAF1] rounded px-2 py-1 text-[11px] text-[#172033]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-0.5">
                          Duration (0 = full)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={safeDur}
                          step={0.1}
                          value={layer.duration}
                          onChange={(e) =>
                            handleUpdate(layer.id, {
                              duration: Math.max(0, Math.min(safeDur, Number(e.target.value) || 0)),
                            })
                          }
                          className="w-full bg-[#F5F8FC] border border-[#E3EAF1] rounded px-2 py-1 text-[11px] text-[#172033]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-0.5">
                          Position
                        </label>
                        <select
                          value={layer.position}
                          onChange={(e) =>
                            handleUpdate(layer.id, {
                              position: e.target.value as EffectLayerPosition,
                            })
                          }
                          className="w-full bg-[#F5F8FC] border border-[#E3EAF1] rounded px-2 py-1 text-[11px] text-[#172033]"
                        >
                          {POSITION_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value} className="bg-[#F5F8FC]">
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {(layer.type === 'warm-cinematic' ||
                        layer.type === 'cool-neon' ||
                        layer.type === 'glow-pulse') && (
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">
                            Tint Color
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={layer.params?.color || '#a855f7'}
                              onChange={(e) =>
                                handleUpdateParam(layer.id, { color: e.target.value })
                              }
                              className="w-7 h-6 rounded border border-[#E3EAF1] bg-transparent cursor-pointer"
                            />
                            <span className="text-[10px] text-zinc-400 font-mono">
                              {layer.params?.color || '#a855f7'}
                            </span>
                          </div>
                        </div>
                      )}

                      {layer.type === 'impact-flash' && (
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">
                            Flash Color
                          </label>
                          <select
                            value={layer.params?.flashColor || 'white'}
                            onChange={(e) =>
                              handleUpdateParam(layer.id, {
                                flashColor: e.target.value as FlashColor,
                              })
                            }
                            className="w-full bg-[#F5F8FC] border border-[#E3EAF1] rounded px-2 py-1 text-[11px] text-[#172033]"
                          >
                            {FLASH_COLOR_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value} className="bg-[#F5F8FC]">
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {layer.type === 'zoom-punch' && (
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">
                            Peak Zoom ({(layer.params?.zoomScale ?? 1.14).toFixed(2)}x)
                          </label>
                          <input
                            type="range"
                            min={1.02}
                            max={1.6}
                            step={0.02}
                            value={layer.params?.zoomScale ?? 1.14}
                            onChange={(e) =>
                              handleUpdateParam(layer.id, { zoomScale: Number(e.target.value) })
                            }
                            className="w-full accent-[#1599D6] mt-1"
                          />
                        </div>
                      )}

                      {layer.type === 'blur-focus' && (
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">
                            Blur ({(layer.params?.blurPx ?? 4).toFixed(1)}px)
                          </label>
                          <input
                            type="range"
                            min={0.5}
                            max={16}
                            step={0.5}
                            value={layer.params?.blurPx ?? 4}
                            onChange={(e) =>
                              handleUpdateParam(layer.id, { blurPx: Number(e.target.value) })
                            }
                            className="w-full accent-[#1599D6] mt-1"
                          />
                        </div>
                      )}
                    </div>

                    {layer.type === 'glow-pulse' && (
                      <div>
                        <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                          <span>Pulse Speed</span>
                          <span className="text-zinc-200">
                            {(layer.params?.pulseHz ?? 1.4).toFixed(2)} Hz
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.4}
                          max={3.5}
                          step={0.1}
                          value={layer.params?.pulseHz ?? 1.4}
                          onChange={(e) =>
                            handleUpdateParam(layer.id, { pulseHz: Number(e.target.value) })
                          }
                          className="w-full accent-[#1599D6]"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
