import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { beforeEach, describe, it } from 'node:test';
import type { OAuth2Client } from 'google-auth-library';
import {
  type AuthUserRecord,
  type GoogleAuthStore,
  type VerifiedGoogleIdentity,
  buildGoogleAuthorizeUrl,
  checkAndRecordTokenReplay,
  completeGoogleAccountLinking,
  consumeGisNonce,
  consumeGoogleOAuthState,
  createGisNonce,
  createGoogleOAuthState,
  getGoogleAuthConfig,
  linkGoogleToSignedInUser,
  normalizeUserRecord,
  processVerifiedGoogleIdentity,
  renderGoogleOAuthCallbackHtml,
  resetReplayCachesForTest,
  sanitizeAvatarUrl,
  signLinkChallenge,
  toPublicAuthUser,
  unlinkGoogleFromUser,
  verifyGoogleIdToken,
} from './googleAuth.ts';

function createMemoryStore(initial: AuthUserRecord[] = []): GoogleAuthStore & {
  byId: Map<string, AuthUserRecord>;
  byEmail: Map<string, AuthUserRecord>;
  bySub: Map<string, AuthUserRecord>;
} {
  const byId = new Map<string, AuthUserRecord>();
  const byEmail = new Map<string, AuthUserRecord>();
  const bySub = new Map<string, AuthUserRecord>();
  for (const u of initial) {
    byId.set(u.id, u);
    byEmail.set(u.email, u);
    if (u.googleSub) bySub.set(u.googleSub, u);
  }
  return {
    byId,
    byEmail,
    bySub,
    getById: (id) => byId.get(id),
    getByEmail: (email) => byEmail.get(email.trim().toLowerCase()),
    getByGoogleSub: (sub) => bySub.get(sub.trim()),
    save: (user, previousSub) => {
      const prev = byId.get(user.id);
      if (prev && prev.email !== user.email) byEmail.delete(prev.email);
      if (previousSub && previousSub !== user.googleSub) bySub.delete(previousSub);
      if (prev?.googleSub && prev.googleSub !== user.googleSub) bySub.delete(prev.googleSub);
      byId.set(user.id, user);
      byEmail.set(user.email, user);
      if (user.googleSub) bySub.set(user.googleSub, user);
    },
    delete: (userId) => {
      const existing = byId.get(userId);
      if (!existing) return;
      byId.delete(existing.id);
      byEmail.delete(existing.email);
      if (existing.googleSub) bySub.delete(existing.googleSub);
    },
  };
}

function makeHash(pw: string): string {
  const salt = '0123456789abcdef';
  return `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}

function verifyHash(pw: string, stored: string): boolean {
  const [salt, hex] = stored.split(':');
  if (!salt || !hex) return false;
  const derived = crypto.scryptSync(pw, salt, 64);
  const expected = Buffer.from(hex, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

function makeIdentity(overrides: Partial<VerifiedGoogleIdentity> = {}): VerifiedGoogleIdentity {
  return {
    sub: 'google-sub-123',
    email: 'creator@example.com',
    emailVerified: true,
    name: 'Alex Creator',
    picture: 'https://lh3.googleusercontent.com/a/avatar.png',
    expMs: Date.now() + 60 * 60 * 1000,
    tokenDigest: crypto.randomBytes(16).toString('hex'),
    ...overrides,
  };
}

const TEST_SECRET = 'unit-test-session-secret-0123456789abcdef';

describe('Google Sign-In & Account Linking', () => {
  beforeEach(() => {
    resetReplayCachesForTest();
  });

  it('registers a new Google user cleanly and strips internal fields from public projection', () => {
    const store = createMemoryStore();
    const res = processVerifiedGoogleIdentity({
      identity: makeIdentity(),
      store,
      sessionSecret: TEST_SECRET,
      generateUserId: () => 'usr_new_1',
    });

    assert.equal(res.status, 'authenticated');
    if (res.status !== 'authenticated') return;
    assert.equal(res.isNewUser, true);
    assert.equal(res.user.id, 'usr_new_1');
    assert.equal(res.user.googleSub, 'google-sub-123');
    assert.deepEqual(res.user.authProviders, ['google']);
    assert.equal(res.user.passwordHash, undefined);

    const pub = toPublicAuthUser(res.user);
    assert.equal(pub.googleLinked, true);
    assert.equal(pub.hasPassword, false);
    assert.equal('googleSub' in pub, false);
    assert.equal('passwordHash' in pub, false);
    assert.equal('sessionVersion' in pub, false);
  });

  it('signs into existing Google user matched strictly by Google sub even if email changed', () => {
    const store = createMemoryStore();
    const first = processVerifiedGoogleIdentity({
      identity: makeIdentity({ sub: 'sub-stable-99', email: 'old@example.com', name: 'Original Name' }),
      store,
      sessionSecret: TEST_SECRET,
      generateUserId: () => 'usr_existing',
    });
    assert.equal(first.status, 'authenticated');

    const second = processVerifiedGoogleIdentity({
      identity: makeIdentity({ sub: 'sub-stable-99', email: 'renamed@example.com', name: 'New Google Name' }),
      store,
      sessionSecret: TEST_SECRET,
    });
    assert.equal(second.status, 'authenticated');
    if (second.status !== 'authenticated') return;
    assert.equal(second.isNewUser, false);
    assert.equal(second.user.id, 'usr_existing');
    // Keeps user's Hope Clips display name and avoids duplicate accounts
    assert.equal(second.user.name, 'Original Name');
    assert.equal(second.user.googleEmail, 'renamed@example.com');
    assert.equal(store.byId.size, 1);
  });

  it('requires explicit consent and password before linking matching email/password account', () => {
    const existing: AuthUserRecord = {
      id: 'usr_pw_1',
      name: 'Legacy User',
      email: 'creator@example.com',
      passwordHash: makeHash('StrongPass123!'),
      createdAt: '2025-01-01T00:00:00.000Z',
      authProviders: ['password'],
      sessionVersion: 0,
    };
    const store = createMemoryStore([existing]);

    // Step 1: Must NOT silently merge or create duplicate account
    const outcome = processVerifiedGoogleIdentity({
      identity: makeIdentity({ sub: 'sub-match-email', email: 'creator@example.com' }),
      store,
      sessionSecret: TEST_SECRET,
    });
    assert.equal(outcome.status, 'needs_linking');
    if (outcome.status !== 'needs_linking') return;
    assert.equal(store.byId.size, 1);
    assert.equal(store.getById('usr_pw_1')?.googleSub, undefined);

    // Step 2: Reject without consent
    const noConsent = completeGoogleAccountLinking({
      linkToken: outcome.linkToken,
      consent: false,
      password: 'StrongPass123!',
      sessionSecret: TEST_SECRET,
      store,
      verifyPasswordFn: verifyHash,
    });
    assert.equal(noConsent.ok, false);

    // Step 3: Fresh link challenge + wrong password rejected
    const challenge2 = signLinkChallenge(
      {
        targetUserId: 'usr_pw_1',
        email: 'creator@example.com',
        googleSub: 'sub-match-email',
        googleName: 'Alex Creator',
        googleEmailVerified: true,
      },
      TEST_SECRET
    );
    const wrongPw = completeGoogleAccountLinking({
      linkToken: challenge2,
      consent: true,
      password: 'WrongPassword!',
      sessionSecret: TEST_SECRET,
      store,
      verifyPasswordFn: verifyHash,
    });
    assert.equal(wrongPw.ok, false);

    // Step 4: Replay of consumed challenge rejected
    const replayAttempt = completeGoogleAccountLinking({
      linkToken: challenge2,
      consent: true,
      password: 'StrongPass123!',
      sessionSecret: TEST_SECRET,
      store,
      verifyPasswordFn: verifyHash,
    });
    assert.equal(replayAttempt.ok, false);

    // Step 5: Valid consent + password links cleanly & preserves existing data
    const challenge3 = signLinkChallenge(
      {
        targetUserId: 'usr_pw_1',
        email: 'creator@example.com',
        googleSub: 'sub-match-email',
        googleName: 'Alex Creator',
        googleEmailVerified: true,
      },
      TEST_SECRET
    );
    const linked = completeGoogleAccountLinking({
      linkToken: challenge3,
      consent: true,
      password: 'StrongPass123!',
      sessionSecret: TEST_SECRET,
      store,
      verifyPasswordFn: verifyHash,
    });
    assert.equal(linked.ok, true);
    if (!linked.ok) return;
    assert.equal(linked.user.id, 'usr_pw_1');
    assert.equal(linked.user.name, 'Legacy User');
    assert.equal(linked.user.googleSub, 'sub-match-email');
    assert.deepEqual(new Set(linked.user.authProviders), new Set(['password', 'google']));
    assert.equal(store.byId.size, 1);
  });

  it('rejects unverified Google email addresses and conflicting linked Google subs', () => {
    const store = createMemoryStore([
      {
        id: 'usr_1',
        name: 'Already Linked',
        email: 'taken@example.com',
        googleSub: 'sub-original',
        createdAt: '2025-01-01T00:00:00.000Z',
        authProviders: ['google'],
      },
    ]);

    const unverified = processVerifiedGoogleIdentity({
      identity: makeIdentity({ email: 'unverified@example.com', emailVerified: false }),
      store,
      sessionSecret: TEST_SECRET,
    });
    assert.equal(unverified.status, 'error');
    if (unverified.status === 'error') {
      assert.equal(unverified.code, 'EMAIL_NOT_VERIFIED');
      assert.equal(unverified.httpStatus, 403);
    }

    const conflict = processVerifiedGoogleIdentity({
      identity: makeIdentity({ sub: 'sub-attacker', email: 'taken@example.com', emailVerified: true }),
      store,
      sessionSecret: TEST_SECRET,
    });
    assert.equal(conflict.status, 'error');
    if (conflict.status === 'error') {
      assert.equal(conflict.code, 'DIFFERENT_GOOGLE_ACCOUNT');
      assert.equal(conflict.httpStatus, 409);
    }
  });

  it('prevents unlinking Google when user has no password set, and allows after adding password', () => {
    const googleOnly: AuthUserRecord = {
      id: 'usr_g_only',
      name: 'Google Creator',
      email: 'gonly@example.com',
      googleSub: 'sub-g-only',
      createdAt: '2025-01-01T00:00:00.000Z',
      authProviders: ['google'],
    };
    const store = createMemoryStore([googleOnly]);

    const blocked = unlinkGoogleFromUser({ user: googleOnly, store });
    assert.equal(blocked.ok, false);
    if (!blocked.ok) {
      assert.equal(blocked.httpStatus, 400);
    }

    const withPw: AuthUserRecord = {
      ...googleOnly,
      passwordHash: makeHash('NewPass123!'),
      authProviders: ['google', 'password'],
    };
    store.save(withPw, withPw.googleSub);

    const allowed = unlinkGoogleFromUser({ user: withPw, store });
    assert.equal(allowed.ok, true);
    if (allowed.ok) {
      assert.equal(allowed.user.googleSub, undefined);
      assert.deepEqual(allowed.user.authProviders, ['password']);
      assert.equal(store.getByGoogleSub('sub-g-only'), undefined);
    }
  });

  it('links Google to signed-in user and rejects linking a Google account owned by someone else', () => {
    const userA: AuthUserRecord = {
      id: 'usr_a',
      name: 'A',
      email: 'a@example.com',
      passwordHash: makeHash('PassA1234!'),
      createdAt: '2025-01-01T00:00:00.000Z',
    };
    const userB: AuthUserRecord = {
      id: 'usr_b',
      name: 'B',
      email: 'b@example.com',
      googleSub: 'sub-b',
      createdAt: '2025-01-01T00:00:00.000Z',
    };
    const store = createMemoryStore([userA, userB]);

    const stolen = linkGoogleToSignedInUser({
      user: userA,
      identity: makeIdentity({ sub: 'sub-b', email: 'b@example.com' }),
      store,
    });
    assert.equal(stolen.ok, false);

    const ok = linkGoogleToSignedInUser({
      user: userA,
      identity: makeIdentity({ sub: 'sub-a', email: 'a.gmail@example.com' }),
      store,
    });
    assert.equal(ok.ok, true);
    assert.equal(store.getByGoogleSub('sub-a')?.id, 'usr_a');
  });

  it('verifies Google ID token issuer, audience, expiry, nonce, and rejects malformed tokens', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const makeStubClient = (payload: Record<string, unknown> | null): OAuth2Client =>
      ({
        verifyIdToken: async () => ({
          getPayload: () => payload,
        }),
      }) as unknown as OAuth2Client;

    // Valid token
    const valid = await verifyGoogleIdToken({
      idToken: 'header.payload.signature',
      clientId: 'client-123.apps.googleusercontent.com',
      expectedNonce: 'nonce-abc',
      client: makeStubClient({
        iss: 'https://accounts.google.com',
        aud: 'client-123.apps.googleusercontent.com',
        exp: nowSec + 3600,
        sub: 'sub-ok',
        email: 'User@Example.com',
        email_verified: true,
        name: 'Valid User',
        nonce: 'nonce-abc',
      }),
    });
    assert.equal(valid.sub, 'sub-ok');
    assert.equal(valid.email, 'user@example.com');

    // Malformed format
    await assert.rejects(() =>
      verifyGoogleIdToken({
        idToken: 'not-a-jwt',
        clientId: 'client-123.apps.googleusercontent.com',
        client: makeStubClient(null),
      })
    );

    // Wrong issuer
    await assert.rejects(() =>
      verifyGoogleIdToken({
        idToken: 'a.b.c',
        clientId: 'client-123.apps.googleusercontent.com',
        client: makeStubClient({
          iss: 'https://evil.example.com',
          aud: 'client-123.apps.googleusercontent.com',
          exp: nowSec + 3600,
          sub: 'sub-1',
          email: 'u@example.com',
          email_verified: true,
        }),
      })
    );

    // Wrong audience
    await assert.rejects(() =>
      verifyGoogleIdToken({
        idToken: 'a.b.c',
        clientId: 'client-123.apps.googleusercontent.com',
        client: makeStubClient({
          iss: 'https://accounts.google.com',
          aud: 'other-client.apps.googleusercontent.com',
          exp: nowSec + 3600,
          sub: 'sub-1',
          email: 'u@example.com',
          email_verified: true,
        }),
      })
    );

    // Expired
    await assert.rejects(() =>
      verifyGoogleIdToken({
        idToken: 'a.b.c',
        clientId: 'client-123.apps.googleusercontent.com',
        client: makeStubClient({
          iss: 'https://accounts.google.com',
          aud: 'client-123.apps.googleusercontent.com',
          exp: nowSec - 10,
          sub: 'sub-1',
          email: 'u@example.com',
          email_verified: true,
        }),
      })
    );

    // Wrong nonce
    await assert.rejects(() =>
      verifyGoogleIdToken({
        idToken: 'a.b.c',
        clientId: 'client-123.apps.googleusercontent.com',
        expectedNonce: 'expected-nonce',
        client: makeStubClient({
          iss: 'https://accounts.google.com',
          aud: 'client-123.apps.googleusercontent.com',
          exp: nowSec + 3600,
          sub: 'sub-1',
          email: 'u@example.com',
          email_verified: true,
          nonce: 'attacker-nonce',
        }),
      })
    );
  });

  it('enforces single-use OAuth state, GIS nonce, and ID token replay protection', () => {
    const { state, browserNonce, oidcNonce } = createGoogleOAuthState({ mode: 'login' });
    assert.equal(consumeGoogleOAuthState(state, 'wrong-cookie').valid, false);

    const fresh = createGoogleOAuthState({ mode: 'link', linkUserId: 'usr_9' });
    const first = consumeGoogleOAuthState(fresh.state, fresh.browserNonce);
    assert.equal(first.valid, true);
    if (first.valid) {
      assert.equal(first.mode, 'link');
      assert.equal(first.linkUserId, 'usr_9');
      assert.ok(first.oidcNonce.length > 10);
    }
    assert.equal(consumeGoogleOAuthState(fresh.state, fresh.browserNonce).valid, false);
    assert.ok(oidcNonce.length > 0 && browserNonce.length > 0);

    const gis = createGisNonce();
    assert.equal(consumeGisNonce(gis.oidcNonce, 'bad'), false);
    const gis2 = createGisNonce();
    assert.equal(consumeGisNonce(gis2.oidcNonce, gis2.browserNonce), true);
    assert.equal(consumeGisNonce(gis2.oidcNonce, gis2.browserNonce), false);

    assert.equal(checkAndRecordTokenReplay('digest-1', Date.now() + 60_000), true);
    assert.equal(checkAndRecordTokenReplay('digest-1', Date.now() + 60_000), false);
  });

  it('migrates legacy users.json records, deletes accounts cleanly, and sanitizes avatars/HTML', () => {
    const migrated = normalizeUserRecord({
      id: 'usr_legacy',
      name: 'Legacy Creator',
      email: 'LEGACY@Example.com',
      passwordHash: makeHash('OldPass123!'),
      createdAt: '2024-06-01T00:00:00.000Z',
    });
    assert.ok(migrated);
    assert.equal(migrated.email, 'legacy@example.com');
    assert.deepEqual(migrated.authProviders, ['password']);
    assert.equal(migrated.sessionVersion, 0);

    const store = createMemoryStore([migrated]);
    store.delete('usr_legacy');
    assert.equal(store.byId.size, 0);
    assert.equal(store.byEmail.size, 0);

    assert.equal(sanitizeAvatarUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeAvatarUrl('http://insecure.example.com/a.png'), null);
    assert.equal(sanitizeAvatarUrl('data:image/svg+xml;base64,PHN2Zz4='), null);
    assert.equal(sanitizeAvatarUrl('https://lh3.googleusercontent.com/photo.jpg'), 'https://lh3.googleusercontent.com/photo.jpg');

    const html = renderGoogleOAuthCallbackHtml({
      type: 'OAUTH_AUTH_ERROR',
      error: '</script><script>alert(1)</script>',
    });
    assert.equal(html.includes('</script><script>'), false);
    assert.equal(html.includes('\\u003c/script>'), true);

    const missingCfg = getGoogleAuthConfig({});
    assert.equal(missingCfg.enabled, false);
    assert.equal(missingCfg.popupEnabled, false);
    assert.deepEqual(missingCfg.missingVars, ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']);

    const authUrl = buildGoogleAuthorizeUrl({
      clientId: 'cid.apps.googleusercontent.com',
      redirectUri: 'https://example.com/auth/google/callback',
      state: 'st123',
      nonce: 'nc456',
    });
    assert.ok(authUrl.startsWith('https://accounts.google.com/o/oauth2/v2/auth?'));
    assert.ok(authUrl.includes('prompt=select_account'));
    assert.ok(authUrl.includes('nonce=nc456'));
  });
});
