import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  _resetQuotaStoreForTests,
  checkQuotaPreFlight,
  clearQuotaCooldowns,
  extractHeaderRateLimitSnapshot,
  flushQuotaPersistSync,
  getModelQuotaSnapshot,
  getPersistedHealth,
  getQuotaStatsSummary,
  ingestProviderResponseHeaders,
  initQuotaStore,
  parseRateLimitDurationMs,
  recordActualTokenUsage,
  recordRequestDispatch,
  runWithDedupAndCache,
} from "./aiQuota.ts";

const savedEnv: Record<string, string | undefined> = {};

function setTestEnv(patch: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in savedEnv)) savedEnv[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

beforeEach(() => {
  _resetQuotaStoreForTests();
  setTestEnv({
    GEMINI_API_KEY: "test-gemini-key-A",
    OPENAI_API_KEY: "test-openai-key-A",
    GROQ_API_KEY: "test-groq-key-A",
    GROQ_ORG_ID: "org_shared_alpha",
  });
});

afterEach(() => {
  _resetQuotaStoreForTests();
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  for (const k of Object.keys(savedEnv)) delete savedEnv[k];
});

test("parseRateLimitDurationMs handles seconds, compound durations, ms, and HTTP dates", () => {
  const now = Date.UTC(2026, 9, 21, 7, 27, 0);
  assert.equal(parseRateLimitDurationMs("45", now), 45_000);
  assert.equal(parseRateLimitDurationMs("1.5", now), 1_500);
  assert.equal(parseRateLimitDurationMs("250ms", now), 250);
  assert.equal(parseRateLimitDurationMs("1m30s", now), 90_000);
  assert.equal(parseRateLimitDurationMs("1h2m3s", now), 3_723_000);
  assert.equal(parseRateLimitDurationMs("Wed, 21 Oct 2026 07:28:00 GMT", now), 60_000);
  assert.equal(parseRateLimitDurationMs("", now), undefined);
});

test("extractHeaderRateLimitSnapshot + ingestProviderResponseHeaders apply 429 cooldown from headers", () => {
  const now = 1_700_000_000_000;
  const snap = extractHeaderRateLimitSnapshot(
    {
      "x-ratelimit-limit-requests": "30",
      "x-ratelimit-remaining-requests": "0",
      "x-ratelimit-reset-requests": "1m15s",
      "x-ratelimit-limit-tokens": "12000",
      "x-ratelimit-remaining-tokens": "9500",
      "retry-after": "75",
      "x-groq-org": "org_header_observed",
    },
    now
  );

  assert.ok(snap);
  assert.equal(snap.limitRequests, 30);
  assert.equal(snap.remainingRequests, 0);
  assert.equal(snap.retryAfterUntil, now + 75_000);

  ingestProviderResponseHeaders(
    "groq",
    "llama-3.3-70b-versatile",
    {
      "x-ratelimit-limit-requests": "30",
      "x-ratelimit-remaining-requests": "0",
      "x-ratelimit-reset-requests": "1m15s",
      "retry-after": "75",
    },
    429,
    now
  );

  const gate = checkQuotaPreFlight("groq", "llama-3.3-70b-versatile", 100, now + 5_000);
  assert.equal(gate.allowed, false);
  assert.equal(gate.retryAt, now + 75_000);

  clearQuotaCooldowns({ modelId: "llama-3.3-70b-versatile" });
  const h = getPersistedHealth("llama-3.3-70b-versatile");
  assert.equal(h.limitHitUntil, 0);
});

test("shared accountScope quota is enforced even if a second API key on the same account is swapped in", () => {
  const now = Date.now();
  // Limit requests via headers to RPM = 2 on org_shared_alpha
  ingestProviderResponseHeaders(
    "groq",
    "llama-3.3-70b-versatile",
    {
      "x-ratelimit-limit-requests": "2",
      "x-ratelimit-remaining-requests": "2",
      "x-ratelimit-reset-requests": "30s",
    },
    200,
    now
  );

  recordRequestDispatch("groq", "llama-3.3-70b-versatile", 500, now + 100);
  recordRequestDispatch("groq", "llama-3.3-70b-versatile", 500, now + 200);

  // Swap to a second key while staying in the same accountScope (org_shared_alpha)
  setTestEnv({ GROQ_API_KEY: "test-groq-key-B" });
  const gate = checkQuotaPreFlight("groq", "llama-3.3-70b-versatile", 200, now + 300);
  assert.equal(gate.allowed, false);
  assert.match(gate.reason || "", /org_shared_alpha/);
});

test("TPM limit and actual token reconciliation block requests exceeding TPM budget", () => {
  const now = Date.now();
  ingestProviderResponseHeaders(
    "groq",
    "llama-3.1-8b-instant",
    {
      "x-ratelimit-limit-tokens": "6000",
      "x-ratelimit-limit-requests": "100",
    },
    200,
    now
  );

  recordRequestDispatch("groq", "llama-3.1-8b-instant", 1500, now + 50);
  recordActualTokenUsage("groq", "llama-3.1-8b-instant", 5200, 1500, now + 100);

  const gate = checkQuotaPreFlight("groq", "llama-3.1-8b-instant", 1000, now + 200);
  assert.equal(gate.allowed, false);
  assert.match(gate.reason || "", /TPM/i);

  const snap = getModelQuotaSnapshot("groq", "llama-3.1-8b-instant", now + 200);
  assert.equal(snap.tpmUsed, 5200);
  assert.equal(snap.rpdUsed, 1);
});

test("runWithDedupAndCache coalesces concurrent duplicate calls and serves cached TTL responses", async () => {
  let runs = 0;
  const work = async () => {
    runs += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { answer: 42 };
  };

  const [a, b] = await Promise.all([
    runWithDedupAndCache("task:abc", 5000, work),
    runWithDedupAndCache("task:abc", 5000, work),
  ]);

  assert.equal(runs, 1);
  assert.deepEqual(a.value, { answer: 42 });
  assert.deepEqual(b.value, { answer: 42 });
  assert.equal(a.deduped || b.deduped, true);

  const c = await runWithDedupAndCache("task:abc", 5000, work);
  assert.equal(runs, 1);
  assert.equal(c.cached, true);

  const stats = getQuotaStatsSummary();
  assert.equal(stats.dedupHits, 1);
  assert.equal(stats.cacheHits, 1);
});

test("initQuotaStore + flushQuotaPersistSync persists and reloads usage snapshots across restarts", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "klipcut-quota-"));
  try {
    initQuotaStore(tmpDir);
    recordRequestDispatch("gemini", "gemini-4-hydrogen", 1234, Date.now());
    flushQuotaPersistSync();

    const filePath = path.join(tmpDir, "ai_quota_state.json");
    assert.equal(fs.existsSync(filePath), true);

    _resetQuotaStoreForTests();
    initQuotaStore(tmpDir);
    const snap = getModelQuotaSnapshot("gemini", "gemini-4-hydrogen", Date.now());
    assert.equal(snap.totalRequestsLifetime, 1);
    assert.equal(snap.totalTokensLifetime, 1234);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
