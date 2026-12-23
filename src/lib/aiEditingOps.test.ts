import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  mergePatchWithPrecedence,
  translateAiOperationToClipPatch,
  validateStudioAiOperations,
} from './aiEditingOps.ts';

describe('AI editing operations & precedence hierarchy', () => {
  it('enforces explicit_user_instruction > manual_user_edit > selected_template > ai_default > app_default', () => {
    const base = { captionColor: '#ffffff', colorGrade: 'natural', autoZoom: false };
    const prov = {
      captionColor: 'manual_user_edit' as const,
      colorGrade: 'ai_default' as const,
      autoZoom: 'app_default' as const,
    };

    // Template MUST NOT overwrite manual user edit, but MAY fill ai_default/app_default
    const step1 = mergePatchWithPrecedence(
      base,
      prov,
      { captionColor: '#000000', colorGrade: 'vibrant-hdr', autoZoom: true },
      'selected_template'
    );
    assert.equal(step1.next.captionColor, '#ffffff');
    assert.equal(step1.next.colorGrade, 'vibrant-hdr');
    assert.equal(step1.next.autoZoom, true);
    assert.deepEqual(step1.skippedKeys, ['captionColor']);

    // Explicit user instruction overrides manual user edit
    const step2 = mergePatchWithPrecedence(
      step1.next,
      step1.nextProvenance,
      { captionColor: '#facc15' },
      'explicit_user_instruction'
    );
    assert.equal(step2.next.captionColor, '#facc15');
  });

  it('rejects unknown/unsafe tools and strips script tags', () => {
    const ops = validateStudioAiOperations([
      { tool: 'exec_shell', args: { cmd: 'rm -rf /' }, summary: 'bad' },
      {
        tool: 'set_caption_style',
        args: { color: 'yellow', fontSizePct: 120, note: '<script>alert(1)</script>big' },
        summary: 'Make captions bigger and yellow',
      },
      {
        tool: 'apply_template',
        args: { templateName: 'Clean', applyToAll: true },
        summary: 'Apply to all clips',
      },
    ]);
    assert.equal(ops.length, 2);
    assert.equal(ops[0].tool, 'set_caption_style');
    assert.equal(ops[1].requiresConfirmation, true);

    const translated = translateAiOperationToClipPatch(ops[0], {});
    assert.equal(translated.patch.captionHighlightColor, '#facc15');
    assert.equal(translated.patch.captionFontSizePct, 120);
  });
});
