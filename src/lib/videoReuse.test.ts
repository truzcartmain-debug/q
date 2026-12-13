import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  buildVaultCacheKey,
  dedupeUniqueSourceProjects,
  findReusableUploadedProject,
  formatContentSignature,
  getRestorableVaultEntries,
  getSignatureSliceRanges,
  isProjectCachedInVault,
  normalizeMediaFilename,
  type CachedLocalVideoMeta,
  type ReusableProjectLike,
} from './videoReuse.ts';
import type { VideoProject } from '../types.ts';

function simulateSignatureFromBuffer(buf: Buffer): string {
  const ranges = getSignatureSliceRanges(buf.length);
  const hash = crypto.createHash('sha256');
  hash.update(`sigv1:${buf.length}:`);
  for (const r of ranges) {
    hash.update(buf.subarray(r.offset, r.offset + r.length));
  }
  return formatContentSignature(buf.length, hash.digest('hex'));
}

test('getSignatureSliceRanges handles small and large files deterministically', () => {
  assert.deepEqual(getSignatureSliceRanges(0), []);
  assert.deepEqual(getSignatureSliceRanges(1024), [{ offset: 0, length: 1024 }]);

  const largeRanges = getSignatureSliceRanges(500_000);
  assert.equal(largeRanges.length, 3);
  assert.equal(largeRanges[0].offset, 0);
  assert.equal(largeRanges[0].length, 65536);
  assert.ok(largeRanges[1].offset > 0);
  assert.equal(largeRanges[2].offset, 500_000 - 65536);
});

test('content signature distinguishes different bytes of equal length', () => {
  const bufA = Buffer.alloc(200_000, 1);
  const bufB = Buffer.alloc(200_000, 1);
  bufB[100_000] = 9;
  const sigA = simulateSignatureFromBuffer(bufA);
  const sigB = simulateSignatureFromBuffer(bufB);
  assert.ok(sigA.startsWith('sig_v1_200000_'));
  assert.notEqual(sigA, sigB);
});

test('findReusableUploadedProject matches renamed duplicates via contentSignature and newest first', () => {
  const projects: ReusableProjectLike[] = [
    {
      id: 'vid_old',
      originalName: 'StreamClip.mp4',
      sizeBytes: 12_345_678,
      contentSignature: 'sig_v1_12345678_abcdef123456',
      createdAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'vid_new',
      originalName: 'StreamClip.mp4',
      sizeBytes: 12_345_678,
      contentSignature: 'sig_v1_12345678_abcdef123456',
      createdAt: '2026-12-10T10:00:00.000Z',
    },
  ];

  const matchRenamed = findReusableUploadedProject(projects, {
    filename: 'Renamed_Copy.mp4',
    sizeBytes: 12_345_678,
    contentSignature: 'sig_v1_12345678_abcdef123456',
  });
  assert.equal(matchRenamed?.id, 'vid_new');

  const matchByNameAndSize = findReusableUploadedProject(projects, {
    filename: 'C:\\fakepath\\streamclip.mp4',
    sizeBytes: 12_345_678,
  });
  assert.equal(matchByNameAndSize?.id, 'vid_new');

  const noMatchWrongSize = findReusableUploadedProject(projects, {
    filename: 'StreamClip.mp4',
    sizeBytes: 999,
  });
  assert.equal(noMatchWrongSize, null);
});

test('findReusableUploadedProject honors requireVideo filter', () => {
  const projects: ReusableProjectLike[] = [
    {
      id: 'aud_1',
      originalName: 'podcast.mp3',
      sizeBytes: 4096,
      contentSignature: 'sig_v1_4096_111122223333',
      hasVideo: false,
      createdAt: '2026-12-10T10:00:00.000Z',
    },
  ];
  assert.equal(
    findReusableUploadedProject(projects, {
      filename: 'podcast.mp3',
      sizeBytes: 4096,
      requireVideo: true,
    }),
    null
  );
  assert.equal(
    findReusableUploadedProject(projects, {
      filename: 'podcast.mp3',
      sizeBytes: 4096,
      requireVideo: false,
    })?.id,
    'aud_1'
  );
});

test('getRestorableVaultEntries hides videos already on server and keeps offline-only cached entries', () => {
  const serverProjects: VideoProject[] = [
    {
      id: 'vid_server_1',
      originalName: 'GTA_Session.mp4',
      sizeBytes: 5_000_000,
      contentSignature: 'sig_v1_5000000_aabbccddeeff',
      duration: 42,
      width: 1920,
      height: 1080,
      fps: 30,
      hasAudio: true,
      createdAt: '2026-12-11T10:00:00.000Z',
      sourceUrl: '/api/videos/vid_server_1/source',
      thumbnailCount: 8,
      clips: [],
      transcript: [],
    },
  ];

  const vault: CachedLocalVideoMeta[] = [
    {
      cacheKey: 'sig_v1_5000000_aabbccddeeff',
      contentSignature: 'sig_v1_5000000_aabbccddeeff',
      originalName: 'GTA_Session.mp4',
      mimeType: 'video/mp4',
      sizeBytes: 5_000_000,
      lastProjectId: 'vid_server_1',
      savedAt: '2026-12-11T10:01:00.000Z',
    },
    {
      cacheKey: 'sig_v1_8000000_998877665544',
      contentSignature: 'sig_v1_8000000_998877665544',
      originalName: 'Lost_After_Restart.mp4',
      mimeType: 'video/mp4',
      sizeBytes: 8_000_000,
      lastProjectId: 'vid_gone_99',
      savedAt: '2026-12-10T10:01:00.000Z',
    },
  ];

  assert.equal(isProjectCachedInVault(serverProjects[0], vault), true);
  const restorable = getRestorableVaultEntries(serverProjects, vault);
  assert.equal(restorable.length, 1);
  assert.equal(restorable[0].originalName, 'Lost_After_Restart.mp4');
  assert.equal(normalizeMediaFilename('  /Users/me/Clip.MP4 '), 'clip.mp4');
  assert.equal(
    buildVaultCacheKey({ originalName: 'Clip.MP4', sizeBytes: 123 }),
    'name_clip.mp4_123'
  );
});

test('dedupeUniqueSourceProjects keeps one quick-reuse entry per unique uploaded video file', () => {
  const projs: ReusableProjectLike[] = [
    { id: 'p3', originalName: 'nickeh30.mov', sizeBytes: 220_000_000 },
    { id: 'p2', originalName: 'nickeh30.mov', sizeBytes: 220_000_000 },
    { id: 'p1', originalName: 'sample.mp4', sizeBytes: 7_000_000 },
  ];
  const unique = dedupeUniqueSourceProjects(projs);
  assert.deepEqual(
    unique.map((p) => p.id),
    ['p3', 'p1']
  );
});
