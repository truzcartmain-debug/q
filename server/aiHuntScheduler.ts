import { getAiHuntSettings } from "./aiHuntMemory.ts";
import { runAiHuntDiscovery } from "./aiHuntDiscovery.ts";

let discoveryTimer: ReturnType<typeof setInterval> | null = null;
let lastSchedulerTickAt: string | null = null;
let running = false;

export function startAiHuntScheduler(): void {
  stopAiHuntScheduler();
  const checkMs = 5 * 60 * 1000; // Check every 5 min; actual scan honors discoveryIntervalMinutes
  let lastDiscoveryRunMs = 0;

  discoveryTimer = setInterval(() => {
    const settings = getAiHuntSettings();
    lastSchedulerTickAt = new Date().toISOString();
    if (settings.paused || !settings.autoDiscoveryEnabled || running) return;

    const intervalMs = Math.max(15, settings.discoveryIntervalMinutes) * 60 * 1000;
    if (Date.now() - lastDiscoveryRunMs < intervalMs) return;

    running = true;
    lastDiscoveryRunMs = Date.now();
    void runAiHuntDiscovery()
      .catch(() => undefined)
      .finally(() => {
        running = false;
      });
  }, checkMs);

  if (typeof discoveryTimer.unref === "function") {
    discoveryTimer.unref();
  }
}

export function stopAiHuntScheduler(): void {
  if (discoveryTimer) {
    clearInterval(discoveryTimer);
    discoveryTimer = null;
  }
}

export function getSchedulerStatus() {
  const settings = getAiHuntSettings();
  return {
    active: Boolean(discoveryTimer),
    paused: settings.paused,
    autoDiscoveryEnabled: settings.autoDiscoveryEnabled,
    discoveryIntervalMinutes: settings.discoveryIntervalMinutes,
    autoBenchmarkEnabled: settings.autoBenchmarkEnabled,
    lastSchedulerTickAt,
    jobRunning: running,
  };
}
