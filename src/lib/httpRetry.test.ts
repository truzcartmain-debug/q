import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBackoffDelayMs,
  isJsonResponseBody,
  parseRetryAfterMs,
  shouldRetryHttpResponse,
  shouldRetryUploadChunk,
} from './httpRetry';

test('parseRetryAfterMs parses integer seconds, float seconds, HTTP-dates, and clamps bounds', () => {
  assert.equal(parseRetryAfterMs(null), null);
  assert.equal(parseRetryAfterMs(''), null);
  assert.equal(parseRetryAfterMs('0'), 500);
  assert.equal(parseRetryAfterMs('3'), 3000);
  assert.equal(parseRetryAfterMs('1.5'), 1500);
  assert.equal(parseRetryAfterMs('120'), 20_000);

  const now = Date.UTC(2026, 11, 13, 15, 0, 0);
  const futureDate = new Date(now + 4000).toUTCString();
  assert.equal(parseRetryAfterMs(futureDate, now), 4000);
  const pastDate = new Date(now - 5000).toUTCString();
  assert.equal(parseRetryAfterMs(pastDate, now), 500);
});

test('computeBackoffDelayMs respects Retry-After and uses capped exponential backoff otherwise', () => {
  assert.equal(
    computeBackoffDelayMs({ attempt: 0, retryAfterMs: 3200, randomValue: 0 }),
    3200
  );
  assert.equal(
    computeBackoffDelayMs({ attempt: 2, baseDelayMs: 1000, maxDelayMs: 12000, randomValue: 0 }),
    4000
  );
  assert.equal(
    computeBackoffDelayMs({ attempt: 5, baseDelayMs: 1000, maxDelayMs: 12000, randomValue: 0.5 }),
    12000
  );
});

test('isJsonResponseBody distinguishes proxy HTML/text 429 from app JSON errors', () => {
  assert.equal(isJsonResponseBody('{"error":"Rate limit reached"}', 'application/json'), true);
  assert.equal(isJsonResponseBody('<html><body>429 Too Many Requests</body></html>', 'text/html'), false);
  assert.equal(isJsonResponseBody('Too many requests', 'text/plain'), false);
  assert.equal(isJsonResponseBody('', 'text/plain'), false);
});

test('shouldRetryHttpResponse retries edge non-JSON 429s and safe reads while preserving app JSON 429 errors on POST', () => {
  assert.equal(
    shouldRetryHttpResponse({ method: 'GET', status: 429, isJsonBody: true, attempt: 0, maxRetries: 3 }),
    true
  );
  assert.equal(
    shouldRetryHttpResponse({ method: 'POST', status: 429, isJsonBody: false, attempt: 0, maxRetries: 3 }),
    true
  );
  assert.equal(
    shouldRetryHttpResponse({ method: 'POST', status: 429, isJsonBody: true, attempt: 0, maxRetries: 3 }),
    false
  );
  assert.equal(
    shouldRetryHttpResponse({ method: 'GET', status: 503, isJsonBody: false, attempt: 1, maxRetries: 3 }),
    true
  );
  assert.equal(
    shouldRetryHttpResponse({ method: 'POST', status: 503, isJsonBody: false, attempt: 0, maxRetries: 3 }),
    false
  );
  assert.equal(
    shouldRetryHttpResponse({ method: 'GET', status: 429, isJsonBody: false, attempt: 3, maxRetries: 3 }),
    false
  );
});

test('shouldRetryUploadChunk retries network, 429, and 5xx within maxAttempts', () => {
  assert.equal(shouldRetryUploadChunk(429, 0, 5), true);
  assert.equal(shouldRetryUploadChunk(429, 3, 5), true);
  assert.equal(shouldRetryUploadChunk(429, 4, 5), false);
  assert.equal(shouldRetryUploadChunk(400, 0, 5), false);
  assert.equal(shouldRetryUploadChunk(503, 1, 5), true);
});
