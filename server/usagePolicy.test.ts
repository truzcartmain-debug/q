import test from "node:test";
import assert from "node:assert/strict";
import {
  CreditLimitError,
  EmergencySpendCapError,
  _resetUsagePolicyForTests,
  enforceAiCreditAndSpendGuard,
  getCustomerCreditSummary,
  getOwnerActivityReport,
  getPublicOwnerStatus,
  isOwnerModeFeatureEnabled,
  recordAiUsageOutcome,
  resolveRequestedAppMode,
  type RequestAccessContext,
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

test("Owner Mode is ON by default for anyone and only switches to Customer Mode when explicitly turned OFF", () => {
  _resetUsagePolicyForTests();
  withEnv({ OWNER_MODE_ENABLED: "true" }, () => {
    assert.equal(resolveRequestedAppMode({}), "owner");
    assert.equal(resolveRequestedAppMode({ headerValue: "owner" }), "owner");
    assert.equal(resolveRequestedAppMode({ cookieValue: "customer" }), "customer");
    assert.equal(resolveRequestedAppMode({ headerValue: "customer" }), "customer");
    // Explicit owner header overrides stale customer cookie
    assert.equal(
      resolveRequestedAppMode({ headerValue: "owner", cookieValue: "customer" }),
      "owner"
    );

    const openOwnerCtx: RequestAccessContext = {
      actorKey: "anon:visitor_1",
      userRole: "owner",
      isVerifiedOwner: true,
      ownerEmail: "Open Owner Mode",
    };
    const status = getPublicOwnerStatus(openOwnerCtx);
    assert.equal(status.active, true);
    assert.equal(status.mode, "owner");
    assert.equal(status.creditsBypassed, true);
  });
});

test("Customer Mode enforces daily & monthly app credit limits while Owner Mode bypasses them and isolates activity", () => {
  _resetUsagePolicyForTests();
  withEnv(
    {
      OWNER_MODE_ENABLED: "true",
      APP_DAILY_CREDIT_LIMIT: "12",
      APP_MONTHLY_CREDIT_LIMIT: "20",
      AI_EMERGENCY_DAILY_SPEND_USD: "50",
      AI_EMERGENCY_MONTHLY_SPEND_USD: "500",
    },
    () => {
      const customerCtx: RequestAccessContext = {
        actorKey: "usr:cust_1",
        userId: "cust_1",
        userEmail: "cust@example.com",
        userRole: "user",
        isVerifiedOwner: false,
      };
      const ownerCtx: RequestAccessContext = {
        actorKey: "anon:any_user",
        userRole: "owner",
        isVerifiedOwner: true,
        ownerEmail: "Open Owner Mode",
      };

      // Day 1: Customer Mode spends 10 credits -> ok; next 10 credits exceeds daily 12 -> CreditLimitError
      const day1 = Date.UTC(2026, 11, 13, 10, 0, 0);
      const guard1 = enforceAiCreditAndSpendGuard("video_analysis", 100, customerCtx, day1);
      assert.equal(guard1.bypassedCredits, false);
      recordAiUsageOutcome({ action: "video_analysis", estimatedTokens: 100, ctxOverride: customerCtx, now: day1 });

      assert.throws(
        () => enforceAiCreditAndSpendGuard("video_analysis", 100, customerCtx, day1),
        CreditLimitError
      );

      // Same moment: Owner Mode bypasses daily/monthly limits cleanly (even for 5 calls = 50 credits)
      for (let i = 0; i < 5; i++) {
        const ownerGuard = enforceAiCreditAndSpendGuard("video_analysis", 100, ownerCtx, day1);
        assert.equal(ownerGuard.bypassedCredits, true);
        recordAiUsageOutcome({
          action: "video_analysis",
          estimatedTokens: 100,
          modelUsed: "gemini-4-hydrogen",
          providerUsed: "gemini",
          ctxOverride: ownerCtx,
          now: day1,
        });
      }

      // Customer ledger must NOT contain any owner activity, and owner customer bucket must stay 0
      assert.equal(getCustomerCreditSummary("usr:cust_1", day1).dailyCreditsUsed, 10);
      assert.equal(getCustomerCreditSummary("anon:any_user", day1).dailyCreditsUsed, 0);

      const ownerReport = getOwnerActivityReport(day1);
      assert.equal(ownerReport.totals.dailyRequests, 5);
      assert.equal(ownerReport.totals.dailyCreditsBypassed, 50);
      assert.equal(ownerReport.entries.length, 5);

      // Day 2: Customer Mode still only has 10 monthly credits used; doing one more succeeds (20 total), then hits monthly cap (20)
      const day2 = Date.UTC(2026, 11, 14, 10, 0, 0);
      enforceAiCreditAndSpendGuard("video_analysis", 100, customerCtx, day2);
      recordAiUsageOutcome({ action: "video_analysis", estimatedTokens: 100, ctxOverride: customerCtx, now: day2 });
      assert.throws(
        () => enforceAiCreditAndSpendGuard("text_generation", 100, customerCtx, day2),
        CreditLimitError
      );
    }
  );
});

test("emergency spending cap remains enforced even when Owner Mode is active", () => {
  _resetUsagePolicyForTests();
  withEnv(
    {
      OWNER_MODE_ENABLED: "true",
      APP_DAILY_CREDIT_LIMIT: "10",
      AI_EMERGENCY_DAILY_SPEND_USD: "0.025",
    },
    () => {
      const ownerCtx: RequestAccessContext = {
        actorKey: "anon:any_user",
        userRole: "owner",
        isVerifiedOwner: true,
        ownerEmail: "Open Owner Mode",
      };
      // video_analysis estimates $0.015/call -> first succeeds ($0.015), second ($0.03 > $0.025) MUST throw EmergencySpendCapError
      enforceAiCreditAndSpendGuard("video_analysis", 100, ownerCtx);
      recordAiUsageOutcome({ action: "video_analysis", estimatedTokens: 100, ctxOverride: ownerCtx });

      assert.throws(
        () => enforceAiCreditAndSpendGuard("video_analysis", 100, ownerCtx),
        EmergencySpendCapError
      );
    }
  );
});

test("OWNER_MODE_ENABLED=false disables Owner Mode and falls back to Customer Mode for everyone", () => {
  _resetUsagePolicyForTests();
  withEnv({ OWNER_MODE_ENABLED: "false" }, () => {
    assert.equal(isOwnerModeFeatureEnabled(), false);
    assert.equal(resolveRequestedAppMode({ headerValue: "owner" }), "customer");

    const ctx: RequestAccessContext = {
      actorKey: "anon:any_user",
      userRole: "owner",
      isVerifiedOwner: true,
      ownerEmail: "Open Owner Mode",
    };
    const status = getPublicOwnerStatus(ctx);
    assert.equal(status.featureEnabled, false);
    assert.equal(status.active, false);
    assert.equal(status.mode, "customer");
    assert.equal(status.creditsBypassed, false);
  });
});

