import test from "node:test";
import assert from "node:assert/strict";
import {
  CreditLimitError,
  EmergencySpendCapError,
  _resetUsagePolicyForTests,
  authenticateOwnerCredentials,
  claimFirstOwner,
  enforceAiCreditAndSpendGuard,
  getCustomerCreditSummary,
  getOwnerActivityReport,
  getPublicOwnerStatus,
  isOwnerModeFeatureEnabled,
  recordAiUsageOutcome,
  revokeOwnerSessionByJti,
  signOwnerSessionToken,
  verifyOwnerSessionToken,
  type RequestAccessContext,
} from "./usagePolicy.ts";

const SECRET = "test-secret-key-for-owner-mode-unit-tests";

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

test("first-run owner claim locks after initial setup and rejects non-owner attempts", () => {
  _resetUsagePolicyForTests();
  withEnv({ OWNER_PASSCODE: undefined, OWNER_EMAIL: undefined, OWNER_MODE_ENABLED: "true" }, () => {
    const first = claimFirstOwner({ email: "owner@example.com", passcode: "StrongPass!123" });
    assert.equal(first.ok, true);

    // Second claim must fail cleanly
    const second = claimFirstOwner({ email: "attacker@example.com", passcode: "HackPass!123" });
    assert.equal(second.ok, false);
    if (!second.ok) assert.equal(second.status, 409);

    // Wrong email rejected with 403
    const wrongEmail = authenticateOwnerCredentials({
      email: "user@example.com",
      passcode: "StrongPass!123",
    });
    assert.equal(wrongEmail.ok, false);
    if (!wrongEmail.ok) assert.equal(wrongEmail.status, 403);

    // Wrong passcode rejected with 401
    const wrongPass = authenticateOwnerCredentials({
      email: "owner@example.com",
      passcode: "WrongPass!999",
    });
    assert.equal(wrongPass.ok, false);
    if (!wrongPass.ok) assert.equal(wrongPass.status, 401);

    // Valid owner passes
    const valid = authenticateOwnerCredentials({
      email: "owner@example.com",
      passcode: "StrongPass!123",
    });
    assert.equal(valid.ok, true);
  });
});

test("env OWNER_PASSCODE and OWNER_EMAIL override claimed config and verify signed-in user identity", () => {
  _resetUsagePolicyForTests();
  withEnv(
    {
      OWNER_EMAIL: "boss@example.com",
      OWNER_PASSCODE: "EnvMaster#9876",
      OWNER_MODE_ENABLED: "true",
    },
    () => {
      // Signed-in normal user cannot claim or activate even if trying owner email while signed in as normal user
      const mismatchedUser = authenticateOwnerCredentials({
        email: "boss@example.com",
        passcode: "EnvMaster#9876",
        signedInUserEmail: "normal.customer@example.com",
      });
      assert.equal(mismatchedUser.ok, false);
      if (!mismatchedUser.ok) assert.equal(mismatchedUser.status, 403);

      const ok = authenticateOwnerCredentials({
        email: "boss@example.com",
        passcode: "EnvMaster#9876",
        signedInUserEmail: "boss@example.com",
      });
      assert.equal(ok.ok, true);
    }
  );
});

test("token revocation immediately terminates Owner Mode session", () => {
  _resetUsagePolicyForTests();
  withEnv({ OWNER_EMAIL: "owner@example.com", OWNER_PASSCODE: "EnvMaster#9876", OWNER_MODE_ENABLED: "true" }, () => {
    const signed = signOwnerSessionToken("owner@example.com", SECRET);
    const verified1 = verifyOwnerSessionToken(signed.token, SECRET);
    assert.ok(verified1);
    assert.equal(verified1.email, "owner@example.com");

    revokeOwnerSessionByJti(signed.jti);
    const verified2 = verifyOwnerSessionToken(signed.token, SECRET);
    assert.equal(verified2, null);
  });
});

test("normal users hit daily and monthly app credit limits while verified owner bypasses them and stays isolated", () => {
  _resetUsagePolicyForTests();
  withEnv(
    {
      OWNER_MODE_ENABLED: "true",
      OWNER_EMAIL: "owner@example.com",
      OWNER_PASSCODE: "EnvMaster#9876",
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
        actorKey: "usr:owner_1",
        userId: "owner_1",
        userEmail: "owner@example.com",
        userRole: "owner",
        isVerifiedOwner: true,
        ownerEmail: "owner@example.com",
      };

      // Day 1: Customer spends 10 credits -> ok; next 10 credits exceeds daily 12 -> CreditLimitError
      const day1 = Date.UTC(2026, 11, 13, 10, 0, 0);
      const guard1 = enforceAiCreditAndSpendGuard("video_analysis", 100, customerCtx, day1);
      assert.equal(guard1.bypassedCredits, false);
      recordAiUsageOutcome({ action: "video_analysis", estimatedTokens: 100, ctxOverride: customerCtx, now: day1 });

      assert.throws(
        () => enforceAiCreditAndSpendGuard("video_analysis", 100, customerCtx, day1),
        CreditLimitError
      );

      // Same moment: Verified owner bypasses daily/monthly limits cleanly (even for 5 calls = 50 credits)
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
      assert.equal(getCustomerCreditSummary("usr:owner_1", day1).dailyCreditsUsed, 0);

      const ownerReport = getOwnerActivityReport(day1);
      assert.equal(ownerReport.totals.dailyRequests, 5);
      assert.equal(ownerReport.totals.dailyCreditsBypassed, 50);
      assert.equal(ownerReport.entries.length, 5);

      // Day 2: Customer still only has 10 monthly credits used; doing one more succeeds (20 total), then hits monthly cap (20)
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
      OWNER_EMAIL: "owner@example.com",
      OWNER_PASSCODE: "EnvMaster#9876",
      APP_DAILY_CREDIT_LIMIT: "10",
      AI_EMERGENCY_DAILY_SPEND_USD: "0.025",
    },
    () => {
      const ownerCtx: RequestAccessContext = {
        actorKey: "usr:owner_1",
        userId: "owner_1",
        userEmail: "owner@example.com",
        userRole: "owner",
        isVerifiedOwner: true,
        ownerEmail: "owner@example.com",
      };
      // video_analysis estimates $0.015/call -> first succeeds ($0.015), second ($0.03 > $0.025) MUST throw EmergencySpendCapError even for owner
      enforceAiCreditAndSpendGuard("video_analysis", 100, ownerCtx);
      recordAiUsageOutcome({ action: "video_analysis", estimatedTokens: 100, ctxOverride: ownerCtx });

      assert.throws(
        () => enforceAiCreditAndSpendGuard("video_analysis", 100, ownerCtx),
        EmergencySpendCapError
      );
    }
  );
});

test("OWNER_MODE_ENABLED=false disables feature visibility, verification, and bypass immediately", () => {
  _resetUsagePolicyForTests();
  withEnv(
    {
      OWNER_MODE_ENABLED: "true",
      OWNER_EMAIL: "owner@example.com",
      OWNER_PASSCODE: "EnvMaster#9876",
    },
    () => {
      const signed = signOwnerSessionToken("owner@example.com", SECRET);
      assert.ok(verifyOwnerSessionToken(signed.token, SECRET));

      process.env.OWNER_MODE_ENABLED = "false";
      assert.equal(isOwnerModeFeatureEnabled(), false);
      assert.equal(verifyOwnerSessionToken(signed.token, SECRET), null);

      const forgedCtx: RequestAccessContext = {
        actorKey: "usr:owner_1",
        userId: "owner_1",
        userEmail: "owner@example.com",
        userRole: "owner",
        isVerifiedOwner: true,
        ownerEmail: "owner@example.com",
      };
      const status = getPublicOwnerStatus(forgedCtx);
      assert.equal(status.featureEnabled, false);
      assert.equal(status.active, false);
      assert.equal(status.creditsBypassed, false);

      const auth = authenticateOwnerCredentials({
        email: "owner@example.com",
        passcode: "EnvMaster#9876",
      });
      assert.equal(auth.ok, false);
      if (!auth.ok) assert.equal(auth.status, 403);
    }
  );
});
