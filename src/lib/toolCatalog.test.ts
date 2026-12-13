import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOOL_CATEGORIES,
  getFrequentToolsForStudio,
  getToolsForStudio,
  groupStudioToolsByCategory,
  searchStudioTools,
} from './toolCatalog';

test('TOOL_CATEGORIES covers all 9 canonical organizational categories in order', () => {
  assert.equal(TOOL_CATEGORIES.length, 9);
  assert.deepEqual(
    TOOL_CATEGORIES.map((c) => c.id),
    [
      'ai-tools',
      'video-editing',
      'audio-editing',
      'captions-subtitles',
      'speakers-camera',
      'broll-media',
      'effects-transitions',
      'branding-templates',
      'export-rendering',
    ]
  );
});

test('both Normal Studio and Podcast Studio expose tools across all 9 categories', () => {
  const normalGroups = groupStudioToolsByCategory(getToolsForStudio('normal'));
  const podcastGroups = groupStudioToolsByCategory(getToolsForStudio('podcast'));

  assert.equal(normalGroups.length, 9);
  assert.equal(podcastGroups.length, 9);
  assert.ok(getFrequentToolsForStudio('normal').length >= 6);
  assert.ok(getFrequentToolsForStudio('podcast').length >= 6);
});

test('searchStudioTools matches tools across categories by name, keywords, and category label', () => {
  const silenceHits = searchStudioTools('podcast', 'silence');
  assert.ok(silenceHits.some((t) => t.id === 'podcast-silence-removal'));

  const hookHits = searchStudioTools('normal', 'hook bar');
  assert.ok(hookHits.some((t) => t.id === 'normal-hook-banner'));

  const multiTermHits = searchStudioTools('podcast', 'stock b-roll');
  assert.ok(multiTermHits.some((t) => t.id === 'podcast-broll-search'));

  const emptyHits = searchStudioTools('normal', 'zzzznotrealtool');
  assert.equal(emptyHits.length, 0);
});
