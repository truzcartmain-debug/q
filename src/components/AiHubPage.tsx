import React, { useEffect, useState } from 'react';
import {
  BrainCircuit,
  Trophy,
  Activity,
  HardDrive,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { AiExecutionMode } from '../types';
import { AiHuntDashboard } from './AiHuntDashboard';
import { AiRankingsPage } from './AiRankingsPage';
import { apiFetch, safeParseJson } from '../lib/api';

type AiHubSubTab = 'hunt' | 'rankings' | 'usage';

interface StorageHealth {
  backend: string;
  dataRoot: string;
  envVarUsed: string;
  isEphemeral: boolean;
  durable: boolean;
  s3Configured: boolean;
  migratedFromLegacy: boolean;
  warning: string | null;
}

interface AiHubPageProps {
  initialTab?: AiHubSubTab;
  aiMode: AiExecutionMode;
  onChangeAiMode: (mode: AiExecutionMode) => void;
  onOpenUsageModal: () => void;
  onBackHome: () => void;
}

export const AiHubPage: React.FC<AiHubPageProps> = ({
  initialTab = 'hunt',
  aiMode,
  onChangeAiMode,
  onOpenUsageModal,
  onBackHome,
}) => {
  const [subTab, setSubTab] = useState<AiHubSubTab>(initialTab);
  const [storage, setStorage] = useState<StorageHealth | null>(null);

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const res = await apiFetch('/api/storage/health');
      const data = await safeParseJson<{ ok?: boolean; storage?: StorageHealth }>(res);
      if (active && data?.ok && data.storage) setStorage(data.storage);
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 animate-ui-enter">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#1599D6]">
            Hope Clips Intelligence
          </span>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#172033]">
            AI Hub
          </h1>
          <p className="mt-1 text-sm text-[#718096]">
            Autonomous AI Hunt model discovery, global 3D rankings, execution mode routing, and storage health.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap lg:flex-nowrap gap-1.5 rounded-xl border border-[#E3EAF1] bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setSubTab('hunt')}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              subTab === 'hunt' ? 'bg-[#1599D6] text-white' : 'text-[#718096] hover:bg-[#E5F4FC] hover:text-[#1599D6]'
            }`}
          >
            <BrainCircuit className="h-4 w-4" />
            AI Hunt
          </button>
          <button
            type="button"
            onClick={() => setSubTab('rankings')}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              subTab === 'rankings' ? 'bg-[#1599D6] text-white' : 'text-[#718096] hover:bg-[#E5F4FC] hover:text-[#1599D6]'
            }`}
          >
            <Trophy className="h-4 w-4" />
            AI Rankings
          </button>
          <button
            type="button"
            onClick={() => setSubTab('usage')}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              subTab === 'usage' ? 'bg-[#1599D6] text-white' : 'text-[#718096] hover:bg-[#E5F4FC] hover:text-[#1599D6]'
            }`}
          >
            <Activity className="h-4 w-4" />
            AI Status &amp; Storage
          </button>
        </div>
      </div>

      {subTab === 'hunt' && (
        <div className="overflow-x-clip rounded-2xl border border-[#E3EAF1] bg-white p-2 sm:p-4 shadow-xs">
          <AiHuntDashboard />
        </div>
      )}

      {subTab === 'rankings' && (
        <div className="overflow-x-clip rounded-2xl border border-[#E3EAF1] bg-[#F5F8FC] shadow-xs">
          <AiRankingsPage
            onBackHome={onBackHome}
            onOpenAiHunt={() => setSubTab('hunt')}
          />
        </div>
      )}

      {subTab === 'usage' && (
        <div className="grid gap-5 md:grid-cols-2">
          <section className="rounded-2xl border border-[#E3EAF1] bg-white p-5 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-[#172033]">Active AI Routing Mode</h2>
            <p className="text-xs text-[#718096]">
              Choose how Hope Clips selects models across all tasks. AI Hunt uses persistent real-world performance memory.
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(
                [
                  { id: 'ai_hunt', label: 'AI Hunt' },
                  { id: 'normal', label: 'Auto' },
                  { id: 'free_only', label: 'Free Only' },
                  { id: 'pro', label: 'Pro' },
                  { id: 'fastest', label: 'Fastest' },
                  { id: 'offline', label: 'Offline' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeAiMode(m.id)}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition cursor-pointer ${
                    aiMode === m.id
                      ? 'border-[#1599D6] bg-[#1599D6] text-white'
                      : 'border-[#E3EAF1] bg-[#F5F8FC] text-[#172033] hover:border-[#B9E0F4]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onOpenUsageModal}
              className="ui-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold"
            >
              <Activity className="h-3.5 w-3.5" />
              Open Full Usage &amp; Quota Dashboard
            </button>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-sky-600" />
              <h2 className="text-base font-bold text-slate-900">Persistent Storage Health</h2>
            </div>
            {!storage ? (
              <p className="text-xs text-slate-500">Checking storage configuration...</p>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div
                  className={`flex items-start gap-2 rounded-lg border p-3 ${
                    storage.durable
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  {storage.durable ? (
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  )}
                  <div>
                    <p className="font-semibold">
                      {storage.durable ? 'Durable storage active' : 'Ephemeral storage warning'}
                    </p>
                    {storage.warning && <p className="mt-0.5 opacity-90">{storage.warning}</p>}
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-[11px]">
                  <dt className="text-slate-500">Backend</dt>
                  <dd className="font-mono font-semibold text-slate-800">{storage.backend}</dd>
                  <dt className="text-slate-500">Source Env</dt>
                  <dd className="font-mono font-semibold text-slate-800">{storage.envVarUsed}</dd>
                  <dt className="text-slate-500">Data Directory</dt>
                  <dd className="truncate font-mono text-slate-700" title={storage.dataRoot}>
                    {storage.dataRoot}
                  </dd>
                  <dt className="text-slate-500">S3 Configured</dt>
                  <dd className="font-semibold text-slate-800">{storage.s3Configured ? 'Yes' : 'No'}</dd>
                </dl>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
