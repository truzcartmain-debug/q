import test from "node:test";
import assert from "node:assert/strict";
import {
  EmergencySpendCapError,
  _resetUsagePolicyForTests,
  enforceAiCreditAndSpendGuard,
  getEmergencySpendSummary,
  recordAiUsageOutcome,
  runWithUsageContext,
  getActiveUsageContext,
} from "./usagePolicy.ts";

function withEnv(patch: Record<string, string | undefined>, fn: () => void) {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(patch)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test("emergency spending cap tracks daily/monthly USD spend and blocks when exceeded", () => {
  _resetUsagePolicyForTests();
  withEnv(
    {
      AI_EMERGENCY_DAILY_SPEND_USD: "0.025",
      AI_EMERGENCY_MONTHLY_SPEND_USD: "0.04",
    },
    () => {
      const day1 = Date.UTC(2026, 11, 13, 10, 0, 0);
      const guard1 = enforceAiCreditAndSpendGuard("video_analysis", 100, undefined, day1);
      assert.equal(guard1.allowed, true);
      recordAiUsageOutcome({ action: "video_analysis", estimatedTokens: 100, now: day1 });

      assert.throws(
        () => enforceAiCreditAndSpendGuard("video_analysis", 100, undefined, day1),
        EmergencySpendCapError
      );

      // Day 2 resets daily cap while keeping monthly spend
      const day2 = Date.UTC(2026, 11, 14, 10, 0, 0);
      enforceAiCreditAndSpendGuard("video_analysis", 100, undefined, day2);
      recordAiUsageOutcome({ action: "video_analysis", estimatedTokens: 100, now: day2 });

      const summary = getEmergencySpendSummary(day2);
      assert.equal(summary.dailySpendUsd, 0.015);
      assert.equal(summary.monthlySpendUsd, 0.03);
      assert.equal(summary.capReached, false);

      // Next call pushes monthly spend to $0.045 > $0.04 monthly cap
      assert.throws(
        () => enforceAiCreditAndSpendGuard("video_analysis", 100, undefined, day2),
        EmergencySpendCapError
      );
    }
  );
});

test("usage context isolates request actor metadata via AsyncLocalStorage", () => {
  _resetUsagePolicyForTests();
  const result = runWithUsageContext(
    { actorKey: "usr:test_1", userId: "test_1", userEmail: "test@example.com" },
    () => getActiveUsageContext()
  );
  assert.equal(result.actorKey, "usr:test_1");
  assert.equal(result.userId, "test_1");
  assert.equal(getActiveUsageContext().actorKey, "system");
});
