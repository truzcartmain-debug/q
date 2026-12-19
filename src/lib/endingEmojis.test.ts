import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILT_IN_ENDING_EMOJIS,
  pickAutoEndingEmoji,
  resolveBuiltInEndingStickerFilePath,
  resolveEndingSticker,
} from './endingEmojis.ts';

test('BUILT_IN_ENDING_EMOJIS contains 14 unique deduplicated assets', () => {
  assert.equal(BUILT_IN_ENDING_EMOJIS.length, 14);
  const ids = new Set(BUILT_IN_ENDING_EMOJIS.map((e) => e.id));
  const srcs = new Set(BUILT_IN_ENDING_EMOJIS.map((e) => e.src));
  assert.equal(ids.size, 14);
  assert.equal(srcs.size, 14);
});

test('pickAutoEndingEmoji matches clip mood and late captions accurately', () => {
  const laughPick = pickAutoEndingEmoji({
    title: 'Friend got roasted in voice chat',
    captions: [{ id: 'c1', start: 0, end: 8, text: 'Bro laughed so hard crying in tears lol' }],
    startTime: 0,
    endTime: 10,
  });
  assert.equal(laughPick.emoji.id, 'pointing-laugh');

  const regretPick = pickAutoEndingEmoji({
    title: 'Instant regret moment',
    captions: [{ id: 'c1', start: 6, end: 10, text: 'I messed up and failed the whole clutch' }],
    startTime: 0,
    endTime: 10,
  });
  assert.equal(regretPick.emoji.id, 'instant-regret');

  const shockPick = pickAutoEndingEmoji({
    title: 'Wait what just happened',
    captions: [{ id: 'c1', start: 7, end: 10, text: 'OMG I am totally shocked plot twist' }],
    startTime: 0,
    endTime: 10,
  });
  assert.equal(shockPick.emoji.id, 'shock');

  const heartPick = pickAutoEndingEmoji({
    title: 'Late night heartbreak talk',
    captions: [{ id: 'c1', start: 5, end: 10, text: 'Still healing from a broken heart and pain' }],
    startTime: 0,
    endTime: 10,
  });
  assert.equal(heartPick.emoji.id, 'bandaged-heart');

  const rizzPick = pickAutoEndingEmoji({
    title: 'Smooth rizz line',
    captions: [{ id: 'c1', start: 5, end: 10, text: 'Ultimate romantic charm and flirt' }],
    startTime: 0,
    endTime: 10,
  });
  assert.equal(rizzPick.emoji.id, 'rose-rizz');
});

test('resolveEndingSticker honors custom uploads, pinned manual selection, and auto mode', () => {
  const autoRes = resolveEndingSticker(
    { autoEmoji: true },
    { title: 'Savage king clutch', endingEffect: 'skull', startTime: 0, endTime: 10 }
  );
  assert.equal(autoRes.mode, 'auto');
  assert.equal(autoRes.assetId, 'king-skull');

  const manualRes = resolveEndingSticker(
    { autoEmoji: false, builtInAssetId: 'troll-face' },
    { title: 'Savage king clutch', endingEffect: 'skull', startTime: 0, endTime: 10 }
  );
  assert.equal(manualRes.mode, 'manual');
  assert.equal(manualRes.assetId, 'troll-face');

  const customRes = resolveEndingSticker(
    { autoEmoji: true, customImageDataUrl: 'data:image/png;base64,iVBORw0KGgo=' },
    { title: 'Anything', endingEffect: 'skull', startTime: 0, endTime: 10 }
  );
  assert.equal(customRes.mode, 'custom');
  assert.equal(customRes.src, 'data:image/png;base64,iVBORw0KGgo=');
});

test('resolveBuiltInEndingStickerFilePath allowlists only built-in assets', () => {
  assert.ok(resolveBuiltInEndingStickerFilePath('mewing')?.startsWith('public/assets/aistudio/'));
  assert.equal(resolveBuiltInEndingStickerFilePath('../../etc/passwd'), null);
  assert.equal(resolveBuiltInEndingStickerFilePath('unknown-id'), null);
});
