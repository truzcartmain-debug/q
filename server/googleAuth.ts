import crypto from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';

export type AuthProviderId = 'password' | 'google' | 'supabase';

export interface AuthUserRecord {
  id: string;
  name: string;
  email: string;
  /** Optional for accounts registered solely with Google Sign-In. */
  passwordHash?: string;
  createdAt: string;
  updatedAt?: string;
  /** Stable unique Google account identifier (`sub` claim). Never use email alone as key. */
  googleSub?: string;
  googleEmail?: string;
  googlePicture?: string;
  googleEmailVerified?: boolean;
  /** User-customized profile picture URL or safe raster data URI. */
  customPicture?: string;
  authProviders?: AuthProviderId[];
  /** Incremented on sign-out-all, password change, or deletion to invalidate older tokens. */
  sessionVersion?: number;
}

export interface PublicAuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  updatedAt?: string;
  picture?: string;
  customPicture?: string;
  googleLinked: boolean;
  googleEmail?: string;
  googlePicture?: string;
  googleEmailVerified?: boolean;
  hasPassword: boolean;
  authProviders: AuthProviderId[];
}

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture?: string;
  jti?: string;
  expMs: number;
  nonce?: string;
  tokenDigest: string;
}

export interface GoogleAuthConfigStatus {
  enabled: boolean;
  popupEnabled: boolean;
  oneTapEnabled: boolean;
  clientId: string | null;
  callbackUrl: string;
  missingVars: string[];
}

export interface GoogleAuthStore {
  getById(id: string): AuthUserRecord | undefined;
  getByEmail(email: string): AuthUserRecord | undefined;
  getByGoogleSub(sub: string): AuthUserRecord | undefined;
  save(user: AuthUserRecord, previousGoogleSub?: string): void;
  delete(userId: string): void;
}

export type GoogleIdentityOutcome =
  | {
      status: 'authenticated';
      isNewUser: boolean;
      user: AuthUserRecord;
    }
  | {
      status: 'needs_linking';
      email: string;
      existingName: string;
      googleName: string;
      googlePicture?: string;
      linkToken: string;
      hasPassword: boolean;
    }
  | {
      status: 'error';
      code:
        | 'EMAIL_NOT_VERIFIED'
        | 'DIFFERENT_GOOGLE_ACCOUNT'
        | 'INVALID_IDENTITY'
        | 'ACCOUNT_CONFLICT';
      httpStatus: number;
      message: string;
    };

export interface LinkChallengePayload {
  nonce: string;
  targetUserId: string;
  email: string;
  googleSub: string;
  googleName: string;
  googlePicture?: string;
  googleEmailVerified: boolean;
  exp: number;
}

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const LINK_CHALLENGE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_REPLAY_ENTRIES = 5000;
const VALID_GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const MAX_AVATAR_DATA_URI_BYTES = 350 * 1024;

export const GOOGLE_STATE_COOKIE_NAME = 'hopeclips_google_state';
export const GOOGLE_NONCE_COOKIE_NAME = 'hopeclips_google_nonce';
export const GOOGLE_CALLBACK_PATH = '/auth/google/callback';

interface PendingOAuthState {
  nonceHash: string;
  oidcNonce: string;
  mode: 'login' | 'link';
  linkUserId?: string;
  expiresAt: number;
}

interface PendingGisNonce {
  browserNonceHash: string;
  oidcNonce: string;
  expiresAt: number;
}

const globalAuthStore = globalThis as typeof globalThis & {
  __hopeclipsGoogleStates?: Map<string, PendingOAuthState>;
  __hopeclipsGoogleGisNonces?: Map<string, PendingGisNonce>;
  __hopeclipsGoogleReplayedTokens?: Map<string, number>;
  __hopeclipsGoogleConsumedLinks?: Map<string, number>;
};

const pendingOAuthStates = (globalAuthStore.__hopeclipsGoogleStates ??= new Map());
const pendingGisNonces = (globalAuthStore.__hopeclipsGoogleGisNonces ??= new Map());
const replayedTokenDigests = (globalAuthStore.__hopeclipsGoogleReplayedTokens ??= new Map());
const consumedLinkNonces = (globalAuthStore.__hopeclipsGoogleConsumedLinks ??= new Map());

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function pruneExpiredMap<T extends { expiresAt: number } | number>(
  map: Map<string, T>,
  maxEntries: number,
  now = Date.now()
): void {
  for (const [k, v] of map.entries()) {
    const exp = typeof v === 'number' ? v : v.expiresAt;
    if (exp <= now) map.delete(k);
  }
  while (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value;
    if (!oldestKey) break;
    map.delete(oldestKey);
  }
}

export function getAppBaseUrl(): string {
  const raw = (process.env['APP_URL'] || 'http://localhost:3000').trim();
  return raw.replace(/\/+$/, '');
}

export function getExpectedAppOrigin(): string | null {
  try {
    return new URL(getAppBaseUrl()).origin;
  } catch {
    return null;
  }
}

export function getGoogleCallbackUrl(): string {
  return `${getAppBaseUrl()}${GOOGLE_CALLBACK_PATH}`;
}

export function getGoogleAuthConfig(env: NodeJS.ProcessEnv = process.env): GoogleAuthConfigStatus {
  const clientId = (env['GOOGLE_CLIENT_ID'] || '').trim() || null;
  const clientSecret = (env['GOOGLE_CLIENT_SECRET'] || '').trim() || null;
  const missingVars: string[] = [];
  if (!clientId) missingVars.push('GOOGLE_CLIENT_ID');
  if (!clientSecret) missingVars.push('GOOGLE_CLIENT_SECRET');

  return {
    enabled: Boolean(clientId),
    popupEnabled: Boolean(clientId && clientSecret),
    oneTapEnabled: Boolean(clientId),
    clientId,
    callbackUrl: getGoogleCallbackUrl(),
    missingVars,
  };
}

export function getResolvedAuthProviders(user: AuthUserRecord): AuthProviderId[] {
  const providers = new Set<AuthProviderId>();
  if (user.passwordHash && user.passwordHash.trim().length > 0) {
    providers.add('password');
  }
  if (user.googleSub && user.googleSub.trim().length > 0) {
    providers.add('google');
  }
  if (Array.isArray(user.authProviders)) {
    for (const p of user.authProviders) {
      if (p === 'password' && user.passwordHash) providers.add('password');
      if (p === 'google' && user.googleSub) providers.add('google');
    }
  }
  return Array.from(providers);
}

export function normalizeUserRecord(raw: Partial<AuthUserRecord>): AuthUserRecord | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (typeof raw.email !== 'string' || !raw.email.trim()) return null;
  const email = raw.email.trim().toLowerCase();
  const hasPassword = typeof raw.passwordHash === 'string' && raw.passwordHash.length > 0;
  const hasGoogle = typeof raw.googleSub === 'string' && raw.googleSub.trim().length > 0;
  if (!hasPassword && !hasGoogle) return null;

  const user: AuthUserRecord = {
    id: raw.id.trim(),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : email.split('@')[0],
    email,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date().toISOString(),
    sessionVersion: typeof raw.sessionVersion === 'number' && Number.isFinite(raw.sessionVersion) ? raw.sessionVersion : 0,
  };
  if (hasPassword) user.passwordHash = raw.passwordHash;
  if (hasGoogle) user.googleSub = raw.googleSub!.trim();
  if (typeof raw.googleEmail === 'string' && raw.googleEmail.trim()) {
    user.googleEmail = raw.googleEmail.trim().toLowerCase();
  }
  if (typeof raw.googlePicture === 'string' && raw.googlePicture.trim()) {
    const clean = sanitizeAvatarUrl(raw.googlePicture);
    if (clean) user.googlePicture = clean;
  }
  if (typeof raw.googleEmailVerified === 'boolean') {
    user.googleEmailVerified = raw.googleEmailVerified;
  }
  if (typeof raw.customPicture === 'string' && raw.customPicture.trim()) {
    const clean = sanitizeAvatarUrl(raw.customPicture);
    if (clean) user.customPicture = clean;
  }
  if (typeof raw.updatedAt === 'string' && raw.updatedAt) {
    user.updatedAt = raw.updatedAt;
  }
  user.authProviders = getResolvedAuthProviders(user);
  return user;
}

export function toPublicAuthUser(user: AuthUserRecord): PublicAuthUser {
  const providers = getResolvedAuthProviders(user);
  const picture = user.customPicture || user.googlePicture || undefined;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    picture,
    customPicture: user.customPicture,
    googleLinked: Boolean(user.googleSub),
    googleEmail: user.googleEmail,
    googlePicture: user.googlePicture,
    googleEmailVerified: user.googleEmailVerified,
    hasPassword: Boolean(user.passwordHash && user.passwordHash.length > 0),
    authProviders: providers,
  };
}

export function sanitizeAvatarUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    const approxBytes = Math.floor((trimmed.length * 3) / 4);
    if (approxBytes > MAX_AVATAR_DATA_URI_BYTES) return null;
    return trimmed;
  }
  if (trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function createGoogleOAuthState(options?: {
  mode?: 'login' | 'link';
  linkUserId?: string;
}): { state: string; browserNonce: string; oidcNonce: string } {
  const now = Date.now();
  pruneExpiredMap(pendingOAuthStates, MAX_PENDING_STATES, now);
  const state = crypto.randomBytes(32).toString('hex');
  const browserNonce = crypto.randomBytes(32).toString('hex');
  const oidcNonce = crypto.randomBytes(24).toString('hex');
  pendingOAuthStates.set(state, {
    nonceHash: sha256Hex(browserNonce),
    oidcNonce,
    mode: options?.mode === 'link' ? 'link' : 'login',
    linkUserId: options?.linkUserId,
    expiresAt: now + OAUTH_STATE_TTL_MS,
  });
  return { state, browserNonce, oidcNonce };
}

export function consumeGoogleOAuthState(
  incomingState: string | undefined,
  browserNonceCookie: string | undefined,
  now = Date.now()
): { valid: true; oidcNonce: string; mode: 'login' | 'link'; linkUserId?: string } | { valid: false } {
  if (!incomingState || !browserNonceCookie) return { valid: false };
  const entry = pendingOAuthStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingOAuthStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= now) return { valid: false };
  if (!timingSafeHexEqual(entry.nonceHash, sha256Hex(browserNonceCookie))) {
    return { valid: false };
  }
  return {
    valid: true,
    oidcNonce: entry.oidcNonce,
    mode: entry.mode,
    linkUserId: entry.linkUserId,
  };
}

export function createGisNonce(): { browserNonce: string; oidcNonce: string } {
  const now = Date.now();
  pruneExpiredMap(pendingGisNonces, MAX_PENDING_STATES, now);
  const browserNonce = crypto.randomBytes(24).toString('hex');
  const oidcNonce = crypto.randomBytes(24).toString('hex');
  pendingGisNonces.set(oidcNonce, {
    browserNonceHash: sha256Hex(browserNonce),
    oidcNonce,
    expiresAt: now + OAUTH_STATE_TTL_MS,
  });
  return { browserNonce, oidcNonce };
}

export function consumeGisNonce(
  oidcNonce: string | undefined,
  browserNonceCookie: string | undefined,
  now = Date.now()
): boolean {
  if (!oidcNonce || !browserNonceCookie) return false;
  const entry = pendingGisNonces.get(oidcNonce);
  if (!entry) return false;
  pendingGisNonces.delete(oidcNonce); // Single-use
  if (entry.expiresAt <= now) return false;
  return timingSafeHexEqual(entry.browserNonceHash, sha256Hex(browserNonceCookie));
}

export function checkAndRecordTokenReplay(
  digest: string,
  expMs: number,
  now = Date.now()
): boolean {
  pruneExpiredMap(replayedTokenDigests, MAX_REPLAY_ENTRIES, now);
  if (!digest) return false;
  if (replayedTokenDigests.has(digest)) return false;
  const expiry = Math.max(now + 60_000, Math.min(expMs, now + 24 * 60 * 60 * 1000));
  replayedTokenDigests.set(digest, expiry);
  return true;
}

export function resetReplayCachesForTest(): void {
  pendingOAuthStates.clear();
  pendingGisNonces.clear();
  replayedTokenDigests.clear();
  consumedLinkNonces.clear();
}

export function signLinkChallenge(
  payload: Omit<LinkChallengePayload, 'nonce' | 'exp'>,
  secret: string,
  ttlMs = LINK_CHALLENGE_TTL_MS
): string {
  const fullPayload: LinkChallengePayload = {
    ...payload,
    nonce: crypto.randomBytes(16).toString('hex'),
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`glink:${encoded}`).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAndConsumeLinkChallenge(
  token: string,
  secret: string,
  now = Date.now()
): LinkChallengePayload | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(`glink:${encoded}`).digest('base64url');
  if (!timingSafeHexEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as LinkChallengePayload;
    if (
      !parsed ||
      typeof parsed.nonce !== 'string' ||
      typeof parsed.targetUserId !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.googleSub !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= now
    ) {
      return null;
    }
    pruneExpiredMap(consumedLinkNonces, MAX_REPLAY_ENTRIES, now);
    if (consumedLinkNonces.has(parsed.nonce)) return null;
    consumedLinkNonces.set(parsed.nonce, parsed.exp);
    return parsed;
  } catch {
    return null;
  }
}

export function buildGoogleAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  loginHint?: string;
}): string {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', params.clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('access_type', 'online');
  url.searchParams.set('include_granted_scopes', 'true');
  url.searchParams.set('prompt', 'select_account');
  url.searchParams.set('state', params.state);
  url.searchParams.set('nonce', params.nonce);
  if (params.loginHint) {
    url.searchParams.set('login_hint', params.loginHint);
  }
  return url.toString();
}

export async function verifyGoogleIdToken(params: {
  idToken: string;
  clientId: string;
  expectedNonce?: string;
  client?: OAuth2Client;
  nowMs?: number;
}): Promise<VerifiedGoogleIdentity> {
  const idToken = params.idToken?.trim();
  if (!idToken || idToken.split('.').length !== 3) {
    throw new Error('Invalid Google ID token format.');
  }
  const client = params.client || new OAuth2Client(params.clientId);
  const ticket = await client.verifyIdToken({
    idToken,
    audience: params.clientId,
  });
  const payload = ticket.getPayload();
  if (!payload) {
    throw new Error('Google ID token payload is empty.');
  }
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  if (!payload.iss || !VALID_GOOGLE_ISSUERS.has(payload.iss)) {
    throw new Error('Invalid Google token issuer.');
  }
  if (payload.aud !== params.clientId) {
    throw new Error('Google token audience mismatch.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Google ID token has expired.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Google token missing subject identifier.');
  }
  if (!payload.email || typeof payload.email !== 'string') {
    throw new Error('Google token missing email address.');
  }
  if (params.expectedNonce) {
    if (!payload.nonce || !timingSafeHexEqual(payload.nonce, params.expectedNonce)) {
      throw new Error('Google token nonce verification failed.');
    }
  }
  const email = payload.email.trim().toLowerCase();
  const cleanPicture = sanitizeAvatarUrl(payload.picture);
  const name = (payload.name || payload.given_name || email.split('@')[0] || 'Creator')
    .trim()
    .slice(0, 80);

  const rawJti = (payload as { jti?: unknown }).jti;
  const jti = typeof rawJti === 'string' && rawJti.trim() ? rawJti.trim() : undefined;

  return {
    sub: payload.sub.trim(),
    email,
    emailVerified: payload.email_verified === true,
    name,
    picture: cleanPicture || undefined,
    jti,
    expMs: payload.exp * 1000,
    nonce: typeof payload.nonce === 'string' ? payload.nonce : undefined,
    tokenDigest: sha256Hex(jti ? `jti:${jti}` : `tok:${idToken}`),
  };
}

export async function exchangeGoogleAuthorizationCode(params: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  expectedNonce?: string;
}): Promise<VerifiedGoogleIdentity> {
  const oauthClient = new OAuth2Client(params.clientId, params.clientSecret, params.redirectUri);
  const { tokens } = await oauthClient.getToken({
    code: params.code,
    redirect_uri: params.redirectUri,
  });
  if (!tokens.id_token) {
    throw new Error('Google did not return an ID token.');
  }
  return verifyGoogleIdToken({
    idToken: tokens.id_token,
    clientId: params.clientId,
    expectedNonce: params.expectedNonce,
    client: oauthClient,
  });
}

export function processVerifiedGoogleIdentity(params: {
  identity: VerifiedGoogleIdentity;
  store: GoogleAuthStore;
  sessionSecret: string;
  generateUserId?: () => string;
  nowIso?: string;
}): GoogleIdentityOutcome {
  const { identity, store, sessionSecret } = params;
  const nowIso = params.nowIso || new Date().toISOString();
  const email = identity.email.trim().toLowerCase();
  const sub = identity.sub.trim();

  if (!sub || !email) {
    return {
      status: 'error',
      code: 'INVALID_IDENTITY',
      httpStatus: 400,
      message: 'Google account information is incomplete.',
    };
  }

  // 1. Existing Google-linked user matched strictly by stable Google `sub` ID
  const existingBySub = store.getByGoogleSub(sub);
  if (existingBySub) {
    const updated: AuthUserRecord = {
      ...existingBySub,
      googleEmail: email,
      googleEmailVerified: identity.emailVerified,
      googlePicture: identity.picture || existingBySub.googlePicture,
      updatedAt: nowIso,
    };
    updated.authProviders = getResolvedAuthProviders(updated);
    store.save(updated, existingBySub.googleSub);
    return {
      status: 'authenticated',
      isNewUser: false,
      user: updated,
    };
  }

  // 2. Require verified email before creating or linking by email
  if (!identity.emailVerified) {
    return {
      status: 'error',
      code: 'EMAIL_NOT_VERIFIED',
      httpStatus: 403,
      message: 'Your Google email address must be verified before signing in to Hope Clips.',
    };
  }

  // 3. Existing account with matching verified email — NEVER auto-merge silently!
  const existingByEmail = store.getByEmail(email);
  if (existingByEmail) {
    if (existingByEmail.googleSub && existingByEmail.googleSub !== sub) {
      return {
        status: 'error',
        code: 'DIFFERENT_GOOGLE_ACCOUNT',
        httpStatus: 409,
        message: 'This email is already linked to a different Google account.',
      };
    }

    const linkToken = signLinkChallenge(
      {
        targetUserId: existingByEmail.id,
        email,
        googleSub: sub,
        googleName: identity.name,
        googlePicture: identity.picture,
        googleEmailVerified: identity.emailVerified,
      },
      sessionSecret
    );

    return {
      status: 'needs_linking',
      email,
      existingName: existingByEmail.name,
      googleName: identity.name,
      googlePicture: identity.picture,
      linkToken,
      hasPassword: Boolean(existingByEmail.passwordHash),
    };
  }

  // 4. New Google user — create Hope Clips account
  const id = params.generateUserId
    ? params.generateUserId()
    : `usr_${crypto.randomBytes(6).toString('hex')}`;
  const cleanName = identity.name.trim().slice(0, 80) || email.split('@')[0];
  const newUser: AuthUserRecord = {
    id,
    name: cleanName,
    email,
    createdAt: nowIso,
    updatedAt: nowIso,
    googleSub: sub,
    googleEmail: email,
    googlePicture: identity.picture,
    googleEmailVerified: true,
    authProviders: ['google'],
    sessionVersion: 0,
  };
  store.save(newUser);
  return {
    status: 'authenticated',
    isNewUser: true,
    user: newUser,
  };
}

export function completeGoogleAccountLinking(params: {
  linkToken: string;
  consent: boolean;
  password: string;
  sessionSecret: string;
  store: GoogleAuthStore;
  verifyPasswordFn: (password: string, hash: string) => boolean;
  nowMs?: number;
}):
  | { ok: true; user: AuthUserRecord }
  | { ok: false; httpStatus: number; error: string } {
  if (!params.consent) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Please confirm that you want to link your Google account.',
    };
  }
  const challenge = verifyAndConsumeLinkChallenge(
    params.linkToken,
    params.sessionSecret,
    params.nowMs
  );
  if (!challenge) {
    return {
      ok: false,
      httpStatus: 401,
      error: 'This account linking request has expired or was already used. Please try Continue with Google again.',
    };
  }
  const user = params.store.getById(challenge.targetUserId);
  if (!user) {
    return {
      ok: false,
      httpStatus: 404,
      error: 'The existing Hope Clips account could not be found.',
    };
  }
  if (user.googleSub && user.googleSub !== challenge.googleSub) {
    return {
      ok: false,
      httpStatus: 409,
      error: 'This account is already linked to a different Google account.',
    };
  }
  const alreadyLinkedOwner = params.store.getByGoogleSub(challenge.googleSub);
  if (alreadyLinkedOwner && alreadyLinkedOwner.id !== user.id) {
    return {
      ok: false,
      httpStatus: 409,
      error: 'This Google account is already linked to another Hope Clips account.',
    };
  }
  if (!user.passwordHash || !params.password) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Please enter your existing Hope Clips password to confirm account linking.',
    };
  }
  if (!params.verifyPasswordFn(params.password, user.passwordHash)) {
    return {
      ok: false,
      httpStatus: 401,
      error: 'Incorrect password. Account linking was cancelled for your security.',
    };
  }

  const updated: AuthUserRecord = {
    ...user,
    googleSub: challenge.googleSub,
    googleEmail: challenge.email,
    googlePicture: challenge.googlePicture || user.googlePicture,
    googleEmailVerified: challenge.googleEmailVerified,
    updatedAt: new Date(params.nowMs ?? Date.now()).toISOString(),
  };
  updated.authProviders = getResolvedAuthProviders(updated);
  params.store.save(updated, user.googleSub);
  return { ok: true, user: updated };
}

export function linkGoogleToSignedInUser(params: {
  user: AuthUserRecord;
  identity: VerifiedGoogleIdentity;
  store: GoogleAuthStore;
  nowIso?: string;
}):
  | { ok: true; user: AuthUserRecord }
  | { ok: false; httpStatus: number; error: string } {
  const { user, identity, store } = params;
  if (!identity.emailVerified) {
    return {
      ok: false,
      httpStatus: 403,
      error: 'Your Google email address must be verified before linking.',
    };
  }
  const otherBySub = store.getByGoogleSub(identity.sub);
  if (otherBySub && otherBySub.id !== user.id) {
    return {
      ok: false,
      httpStatus: 409,
      error: 'This Google account is already linked to a different Hope Clips account.',
    };
  }
  if (user.googleSub && user.googleSub !== identity.sub) {
    return {
      ok: false,
      httpStatus: 409,
      error: 'Unlink your current Google account before linking a different one.',
    };
  }
  const updated: AuthUserRecord = {
    ...user,
    googleSub: identity.sub,
    googleEmail: identity.email.trim().toLowerCase(),
    googlePicture: identity.picture || user.googlePicture,
    googleEmailVerified: true,
    updatedAt: params.nowIso || new Date().toISOString(),
  };
  updated.authProviders = getResolvedAuthProviders(updated);
  store.save(updated, user.googleSub);
  return { ok: true, user: updated };
}

export function unlinkGoogleFromUser(params: {
  user: AuthUserRecord;
  store: GoogleAuthStore;
  nowIso?: string;
}):
  | { ok: true; user: AuthUserRecord }
  | { ok: false; httpStatus: number; error: string } {
  const { user, store } = params;
  if (!user.googleSub) {
    return { ok: false, httpStatus: 400, error: 'No Google account is linked to this account.' };
  }
  if (!user.passwordHash) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Please set a Hope Clips password before unlinking Google so you do not lose access to your account.',
    };
  }
  const previousSub = user.googleSub;
  const updated: AuthUserRecord = {
    ...user,
    googleSub: undefined,
    googleEmail: undefined,
    googlePicture: undefined,
    googleEmailVerified: undefined,
    updatedAt: params.nowIso || new Date().toISOString(),
  };
  updated.authProviders = getResolvedAuthProviders(updated);
  store.save(updated, previousSub);
  return { ok: true, user: updated };
}

export type OAuthCallbackPayload =
  | { type: 'OAUTH_AUTH_SUCCESS'; mode: 'login' | 'link'; isNewUser?: boolean }
  | {
      type: 'OAUTH_NEEDS_LINKING';
      email: string;
      existingName: string;
      googleName: string;
      googlePicture?: string;
      linkToken: string;
      hasPassword: boolean;
    }
  | { type: 'OAUTH_AUTH_ERROR'; error: string };

export function renderGoogleOAuthCallbackHtml(payload: OAuthCallbackPayload): string {
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const title =
    payload.type === 'OAUTH_AUTH_SUCCESS'
      ? 'Google Sign-In Successful'
      : payload.type === 'OAUTH_NEEDS_LINKING'
      ? 'Confirm Account Linking'
      : 'Google Sign-In Failed';
  const bodyMessage =
    payload.type === 'OAUTH_AUTH_SUCCESS'
      ? 'Connected to Hope Clips. This window will close automatically.'
      : payload.type === 'OAUTH_NEEDS_LINKING'
      ? 'Please finish confirming your account link in Hope Clips.'
      : payload.error || 'Authentication failed. You can close this window and try again.';
  const escapedBody = bodyMessage
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title} — Hope Clips</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        background: #F5F8FC;
        color: #172033;
        padding: 24px;
        box-sizing: border-box;
      }
      .card {
        max-width: 380px;
        width: 100%;
        background: #FFFFFF;
        border: 1px solid #E3EAF1;
        border-radius: 16px;
        padding: 28px 24px;
        text-align: center;
        box-shadow: 0 8px 30px rgba(23, 32, 51, 0.06);
      }
      h1 { font-size: 17px; margin: 0 0 8px; }
      p { font-size: 13px; color: #718096; line-height: 1.5; margin: 0; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${title}</h1>
      <p>${escapedBody}</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener && !window.opener.closed) {
          try {
            window.opener.postMessage(msg, window.location.origin);
          } catch (e) {}
          setTimeout(function () { window.close(); }, 180);
        } else {
          setTimeout(function () { window.location.href = '/'; }, 1200);
        }
      })();
    </script>
  </body>
</html>`;
}
