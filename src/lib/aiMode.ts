import type { AiExecutionMode } from '../types';

export type PrimaryAiMode = 'hybrid' | 'offline';

export interface PrimaryAiModeOption {
  id: PrimaryAiMode;
  label: string;
  shortLabel: string;
  desc: string;
}

/**
 * The ONLY two user-selectable AI execution modes in Hope Clips.
 * AI Hunt works invisibly behind Hybrid AI to discover, rank, and benchmark
 * models while Hybrid retains final capacity, rate-limit, and budget authority.
 */
export const PRIMARY_AI_MODES: ReadonlyArray<PrimaryAiModeOption> = [
  {
    id: 'hybrid',
    label: 'Hybrid AI',
    shortLabel: 'Hybrid AI',
    desc: 'Automatically selects the best eligible models using live limits, budget caps, and background AI Hunt intelligence.',
  },
  {
    id: 'offline',
    label: 'Offline AI',
    shortLabel: 'Offline AI',
    desc: 'Runs locally with FFmpeg and deterministic tools only. Zero cloud requests or external data sharing.',
  },
];

/**
 * Normalizes any persisted or legacy AI execution mode value into one of the
 * two primary modes. Preserves 'offline'; maps all legacy cloud modes
 * ('normal', 'pro', 'resilient', 'ai_hunt', 'free_only', 'cheapest', 'fastest',
 * 'best_quality') to 'hybrid'.
 */
export function normalizePrimaryAiMode(raw: unknown): PrimaryAiMode {
  return raw === 'offline' ? 'offline' : 'hybrid';
}

export function formatPrimaryAiModeLabel(raw: AiExecutionMode | string | undefined): string {
  return raw === 'offline' ? 'Offline AI' : 'Hybrid AI';
}
