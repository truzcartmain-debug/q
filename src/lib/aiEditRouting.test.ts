import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRouteHash,
  formatAiEditBackLabel,
  parseRouteFromLocation,
  resolveAiEditBackStep,
  resolvePostUploadDestination,
} from './aiEditRouting.ts';

test('parseRouteFromLocation parses legacy tabs and ai-edit query params', () => {
  assert.deepEqual(parseRouteFromLocation('', '/'), {
    tab: null,
    projectId: null,
    aiEditStage: null,
  });
  assert.deepEqual(parseRouteFromLocation('#library', '/'), {
    tab: 'library',
    projectId: null,
    aiEditStage: null,
  });
  assert.deepEqual(parseRouteFromLocation('#studio', '/'), {
    tab: 'studio',
    projectId: null,
    aiEditStage: null,
  });
  assert.deepEqual(parseRouteFromLocation('#ai-edit', '/'), {
    tab: 'ai-edit',
    projectId: null,
    aiEditStage: null,
  });
  assert.deepEqual(
    parseRouteFromLocation('#ai-edit?project=vid_42&stage=results', '/'),
    {
      tab: 'ai-edit',
      projectId: 'vid_42',
      aiEditStage: 'results',
    }
  );
  assert.deepEqual(
    parseRouteFromLocation('#ai-edit?project=vid_99&stage=invalid', '/'),
    {
      tab: 'ai-edit',
      projectId: 'vid_99',
      aiEditStage: null,
    }
  );
  assert.deepEqual(parseRouteFromLocation('', '/ai-rankings'), {
    tab: 'ai-rankings',
    projectId: null,
    aiEditStage: null,
  });
  assert.deepEqual(parseRouteFromLocation('', '/ai-edit'), {
    tab: 'ai-edit',
    projectId: null,
    aiEditStage: 'upload',
  });
});

test('buildRouteHash produces backward-compatible hashes and encodes ai-edit stage/project', () => {
  assert.equal(buildRouteHash('home'), '');
  assert.equal(buildRouteHash('library'), '#library');
  assert.equal(buildRouteHash('studio'), '#studio');
  assert.equal(buildRouteHash('ai-edit', { aiEditStage: 'upload' }), '#ai-edit');
  assert.equal(
    buildRouteHash('ai-edit', { projectId: 'vid_10', aiEditStage: 'results' }),
    '#ai-edit?project=vid_10&stage=results'
  );
  assert.equal(
    buildRouteHash('ai-edit', { projectId: 'vid_10', aiEditStage: 'upload' }),
    '#ai-edit?project=vid_10'
  );
});

test('resolvePostUploadDestination keeps AI Edit uploads inside AI Edit and auto-analyzes', () => {
  assert.deepEqual(
    resolvePostUploadDestination({
      source: 'ai-edit',
      autoAnalyze: false,
      isReused: false,
      clipCount: 0,
    }),
    {
      nextTab: 'ai-edit',
      shouldAutoAnalyze: true,
      aiEditStage: 'analyzing',
    }
  );

  assert.deepEqual(
    resolvePostUploadDestination({
      source: 'ai-edit',
      autoAnalyze: false,
      isReused: true,
      clipCount: 0,
    }),
    {
      nextTab: 'ai-edit',
      shouldAutoAnalyze: true,
      aiEditStage: 'analyzing',
    }
  );

  assert.deepEqual(
    resolvePostUploadDestination({
      source: 'ai-edit',
      autoAnalyze: false,
      isReused: true,
      clipCount: 3,
    }),
    {
      nextTab: 'ai-edit',
      shouldAutoAnalyze: false,
      aiEditStage: 'results',
    }
  );
});

test('resolvePostUploadDestination preserves Library and Podcast routing behavior', () => {
  assert.deepEqual(
    resolvePostUploadDestination({
      source: 'library',
      autoAnalyze: false,
      isReused: false,
      clipCount: 0,
    }),
    {
      nextTab: 'studio',
      shouldAutoAnalyze: false,
    }
  );

  assert.deepEqual(
    resolvePostUploadDestination({
      source: 'library',
      autoAnalyze: true,
      isReused: false,
      clipCount: 0,
    }),
    {
      nextTab: 'studio',
      shouldAutoAnalyze: true,
    }
  );

  assert.deepEqual(
    resolvePostUploadDestination({
      source: 'podcast',
      autoAnalyze: true,
      isReused: false,
      clipCount: 0,
    }),
    {
      nextTab: 'podcast',
      shouldAutoAnalyze: false,
    }
  );
});

test('resolveAiEditBackStep steps back through AI Edit stages before leaving to previous tab', () => {
  const fromResults = resolveAiEditBackStep({
    stage: 'results',
    hasProject: true,
    previousTab: 'library',
  });
  assert.deepEqual(fromResults, { target: 'ai-edit-stage', stage: 'configure' });
  assert.equal(formatAiEditBackLabel(fromResults), 'Back to AI Edit Settings');

  const fromAnalyzing = resolveAiEditBackStep({
    stage: 'analyzing',
    hasProject: true,
    previousTab: 'library',
  });
  assert.deepEqual(fromAnalyzing, { target: 'ai-edit-stage', stage: 'configure' });

  const fromConfigure = resolveAiEditBackStep({
    stage: 'configure',
    hasProject: true,
    previousTab: 'home',
  });
  assert.deepEqual(fromConfigure, { target: 'ai-edit-stage', stage: 'upload' });
  assert.equal(formatAiEditBackLabel(fromConfigure), 'Back to AI Edit');

  const fromUpload = resolveAiEditBackStep({
    stage: 'upload',
    hasProject: false,
    previousTab: 'home',
  });
  assert.deepEqual(fromUpload, { target: 'tab', tab: 'home' });
  assert.equal(formatAiEditBackLabel(fromUpload), 'Back to Home');

  const fromUploadFallback = resolveAiEditBackStep({
    stage: 'upload',
    hasProject: false,
    previousTab: 'ai-edit',
  });
  assert.deepEqual(fromUploadFallback, { target: 'tab', tab: 'library' });
  assert.equal(formatAiEditBackLabel(fromUploadFallback), 'Back to Library');
});
