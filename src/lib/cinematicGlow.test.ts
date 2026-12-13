import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CINEMATIC_GLOW_DYNAMIC_PALETTES,
  buildCinematicGlowCssTextShadow,
  computeCinematicGlowMetrics,
  createFreshNewColorCombosConfig,
  getCinematicGlowTimeline,
  getDefaultCinematicGlowConfig,
  resolveCinematicGlowBeatConfig,
} from './cinematicGlow.ts';

describe('cinematicGlow new-color-combos preset & palettes', () => {
  it('keeps Line 1 crisp white and Line 2 luminous colored across all 5 palettes', () => {
    assert.equal(CINEMATIC_GLOW_DYNAMIC_PALETTES.length, 5);
    for (const pal of CINEMATIC_GLOW_DYNAMIC_PALETTES) {
      assert.equal(pal.line1Color, '#FFFFFF');
      assert.equal(pal.line1GlowColor, '#FFFFFF');
      assert.notEqual(pal.line2Color, '#FFFFFF');
      assert.notEqual(pal.line2GlowColor, '#FFFFFF');
    }
  });

  it('uses borderless backlit glow and two-tier typography hierarchy for new-color-combos', () => {
    const cfg = getDefaultCinematicGlowConfig('new-color-combos');
    assert.equal(cfg.strokeEnabled, false);
    assert.equal(cfg.glowEnabled, true);
    assert.equal(cfg.shadowEnabled, true);
    assert.equal(cfg.line1Color, '#FFFFFF');
    assert.equal(cfg.line1GlowColor, '#FFFFFF');
    assert.ok(cfg.line2Size > cfg.line1Size);
    assert.equal(cfg.fontWeight, 'bold');
  });

  it('cycles beats cleanly across distinct Line 2 colors while keeping Line 1 white', () => {
    const base = createFreshNewColorCombosConfig(0);
    const seenLine2Colors = new Set<string>();
    for (let i = 0; i < 5; i++) {
      const beatCfg = resolveCinematicGlowBeatConfig(base, i);
      assert.equal(beatCfg.line1Color, '#FFFFFF');
      assert.equal(beatCfg.line1GlowColor, '#FFFFFF');
      seenLine2Colors.add(beatCfg.line2Color);
    }
    assert.equal(seenLine2Colors.size, 5);
  });

  it('builds balanced CSS text-shadow layers with softer white halo than colored halo', () => {
    const cfg = getDefaultCinematicGlowConfig('new-color-combos');
    const metrics = computeCinematicGlowMetrics({
      width: 1080,
      height: 1920,
      cfg,
      captionSize: 'md',
      line1: 'WHAT AM I DOING',
      line2: 'I AM NOT AN AVENGER',
    });
    const whiteShadow = buildCinematicGlowCssTextShadow({
      cfg,
      metrics,
      glowHex: '#FFFFFF',
      glowFactor: cfg.glowIntensity,
    });
    const colorShadow = buildCinematicGlowCssTextShadow({
      cfg,
      metrics,
      glowHex: '#0EA5E9',
      glowFactor: cfg.glowIntensity,
    });
    assert.ok(whiteShadow.includes('rgba(255,255,255,'));
    assert.ok(colorShadow.includes('rgba(14,165,233,'));
    assert.notEqual(whiteShadow, colorShadow);
  });

  it('reveals Line 1 and Line 2 words at their actual spoken word timestamps rather than flashing early', () => {
    const cfg = getDefaultCinematicGlowConfig('new-color-combos');
    const tl = getCinematicGlowTimeline({
      beatStart: 10.0,
      beatEnd: 12.6,
      words: [
        { word: 'WHAT', start: 10.02, end: 10.3 },
        { word: 'AM', start: 10.35, end: 10.55 },
        { word: 'I', start: 10.6, end: 10.8 },
        { word: 'GOD', start: 11.45, end: 11.8 },
        { word: 'OF', start: 11.85, end: 12.1 },
        { word: 'THUNDER', start: 12.15, end: 12.55 },
      ],
      l1Lines: ['WHAT AM I'],
      l2Lines: ['GOD OF THUNDER'],
      cfg,
    });

    assert.equal(tl.l1Windows.length, 3);
    assert.equal(tl.l2Windows.length, 3);
    // Line 2 first word ("GOD") is spoken at 11.45s (1.45s into beat), must not reveal around 0.2s
    assert.ok(tl.l2Windows[0].startSec >= 1.4, `expected L2 word 0 startSec >= 1.4, got ${tl.l2Windows[0].startSec}`);
    assert.ok(tl.l2Windows[2].startSec >= 2.1, `expected L2 word 2 startSec >= 2.1, got ${tl.l2Windows[2].startSec}`);
    assert.ok(tl.exitStart > tl.l2Windows[2].startSec, 'exitStart must clear final spoken word');
  });
});
