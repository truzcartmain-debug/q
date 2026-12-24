import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import http from "node:http";

import {
  detectMissingCapabilities,
  mergeEffectLayers,
  synthesizeDynamicEffectFromPrompt,
  verifyEffectPreviewAndExport,
} from "../src/lib/effectRegistry.ts";
import {
  mergePatchWithPrecedence,
  translateAiOperationToClipPatch,
  validateStudioAiOperations,
} from "../src/lib/aiEditingOps.ts";
import { createEffectLayer } from "../src/lib/effectLayers.ts";
import {
  _resetEffectRegistryForTests,
  createExtensionProposal,
  decideExtensionProposal,
  deleteSavedEffect,
  incrementEffectUseCount,
  initEffectRegistryStore,
  listExtensionProposals,
  listSavedEffects,
  runStaticSafetyChecks,
  saveCompositeEffect,
} from "./effectRegistryStore.ts";
import { registerHopeClipsRoutes } from "./hopeClipsRoutes.ts";

function makeTempDir(prefix = "hopeclips-selftest-"): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function startTestServer(dataRoot: string) {
  const app = express();
  app.use(express.json());
  registerHopeClipsRoutes(app, {
    resolvedStorage: {
      dataRoot,
      mode: "local",
      envOverride: false,
      persistent: true,
      writable: true,
      warnings: [],
    } as any,
    getUser: () => ({ id: "u1", name: "Tester", email: "test@example.com" }),
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test("synthesizes glowing yellow captions with hard shakes and verifies preview/export parity", () => {
  const plan = synthesizeDynamicEffectFromPrompt(
    "Create glowing yellow captions with hard shakes",
    { clipDurationSec: 12, createdBy: "ai_hybrid" }
  );

  assert.ok(plan.effect, "expected a synthesized composite effect");
  assert.ok(plan.verification, "expected verification report");
  assert.equal(plan.verification.exportCompatible, true);
  assert.ok(plan.planSteps.length >= 2);

  const layerTypes = new Set(plan.effect.effectLayers.map((l) => l.type));
  assert.ok(layerTypes.has("glow-pulse"), "expected glow-pulse layer");
  assert.ok(layerTypes.has("camera-shake"), "expected camera-shake layer");

  const glowCfg = plan.effect.clipPatch.cinematicGlowConfig as Record<string, unknown>;
  assert.ok(glowCfg, "expected cinematicGlowConfig in clipPatch");
  assert.equal(glowCfg.glowColor, "#facc15");
  assert.equal(plan.effect.clipPatch.impactShake, true);
  assert.equal(plan.effect.clipPatch.captionAnimation, "cinematic-glow");

  // Re-verify directly via preview/export parity helper
  const report = verifyEffectPreviewAndExport(plan.effect.effectLayers, 12);
  assert.equal(report.ok, true);
  assert.ok(report.ffmpegFilterCount >= 1, "expected FFmpeg filters to be generated");
  const joinedFilters = report.ffmpegFiltersPreview.join(" ");
  assert.match(joinedFilters, /eq=brightness|zoompan/, "expected real FFmpeg brightness/zoompan filters");
});

test("translateAiOperationToClipPatch targets real ClipCandidate fields and preserves manual layers", () => {
  const manualLayer = createEffectLayer("vignette", {
    id: "fx_manual_vignette",
    label: "Manual Vignette",
    intensity: 42,
  });

  const baseClip: Record<string, unknown> = {
    effectLayers: [manualLayer],
    cinematicGlowConfig: { glowEnabled: false, shadowBlur: 10 },
  };

  // Prototype/unknown keys are stripped by validateStudioAiOperations
  const validated = validateStudioAiOperations([
    {
      tool: "apply_composite_effect",
      args: {
        clipPatch: {
          impactShake: true,
          __proto__: { polluted: true },
          nonExistentField: "drop-me",
          cinematicGlowConfig: { glowEnabled: true, glowColor: "#facc15" },
        },
        effectLayers: [
          createEffectLayer("camera-shake", {
            id: "fx_ai_camera_shake",
            intensity: 86,
            startTime: 0.4,
            duration: 1.5,
          }),
        ],
      },
      summary: "Apply shake + yellow glow",
    },
  ]);

  assert.equal(validated.length, 1);
  const cp = validated[0].args.clipPatch as Record<string, unknown>;
  assert.equal(cp.nonExistentField, undefined, "unknown clipPatch keys must be stripped");
  assert.equal(({} as any).polluted, undefined, "prototype pollution must be blocked");

  const { patch } = translateAiOperationToClipPatch(validated[0], baseClip);
  assert.equal(patch.impactShake, true);
  assert.equal((patch.cinematicGlowConfig as any).glowColor, "#facc15");
  assert.equal((patch.cinematicGlowConfig as any).shadowBlur, 10, "existing glow settings preserved");

  const layers = patch.effectLayers as Array<{ id: string }>;
  assert.ok(layers.some((l) => l.id === "fx_manual_vignette"), "manual layer must be preserved");
  assert.ok(layers.some((l) => l.id === "fx_ai_camera_shake"), "AI layer must be applied");

  // Also check move/resize/flash/zoom emit real keys
  const move = translateAiOperationToClipPatch(
    validateStudioAiOperations([{ tool: "move_overlay", args: { xPct: 48, yPct: 24 } }])[0],
    baseClip
  );
  assert.equal(move.patch.onScreenTextX, 48);
  assert.equal(move.patch.onScreenTextY, 24);

  const resize = translateAiOperationToClipPatch(
    validateStudioAiOperations([{ tool: "resize_overlay", args: { widthPct: 76, fontSizePct: 125 } }])[0],
    baseClip
  );
  assert.equal(resize.patch.onScreenTextBoxWidth, 76);
  assert.equal(resize.patch.onScreenTextSize, 1.25);

  const flash = translateAiOperationToClipPatch(
    validateStudioAiOperations([{ tool: "set_flash_effect", args: { enabled: true, color: "white", intensity: 0.7 } }])[0],
    baseClip
  );
  assert.equal(flash.patch.impactFlash, true);
  assert.ok(Array.isArray(flash.patch.effectLayers));

  const zoom = translateAiOperationToClipPatch(
    validateStudioAiOperations([{ tool: "add_zoom_pop", args: { enabled: true, intensity: 1.18 } }])[0],
    baseClip
  );
  assert.equal(zoom.patch.beatPulse, true);
  assert.ok(Array.isArray(zoom.patch.effectLayers));
});

test("mergeEffectLayers keeps manual layers and replaces matching AI layer types", () => {
  const manual = createEffectLayer("vignette", { id: "manual_1", intensity: 35 });
  const oldAiShake = createEffectLayer("camera-shake", { id: "fx_ai_shake_old", intensity: 40 });
  const newAiShake = createEffectLayer("camera-shake", { id: "fx_ai_shake_new", intensity: 88 });

  const merged = mergeEffectLayers([manual, oldAiShake], [newAiShake]);
  assert.equal(merged.length, 2);
  assert.ok(merged.some((l) => l.id === "manual_1"));
  assert.ok(merged.some((l) => l.id === "fx_ai_shake_new" && l.intensity === 88));
  assert.ok(!merged.some((l) => l.id === "fx_ai_shake_old"));
});

test("manual edit provenance blocks lower-priority AI defaults from overwriting", () => {
  const result = mergePatchWithPrecedence(
    { captionY: 70, impactShake: false },
    { captionY: "manual_user_edit", impactShake: "ai_default" },
    { captionY: 50, impactShake: true },
    "ai_default"
  );
  assert.equal(result.next.captionY, 70);
  assert.equal(result.next.impactShake, true);
  assert.deepEqual(result.skippedKeys, ["captionY"]);
  assert.deepEqual(result.appliedKeys, ["impactShake"]);
});

test("persistent effect registry saves, deduplicates, tracks useCount, reloads across restarts, and deletes", () => {
  const tmp = makeTempDir();
  try {
    _resetEffectRegistryForTests(tmp);
    const plan = synthesizeDynamicEffectFromPrompt("Neon blue pulse with zoom punch", {
      clipDurationSec: 10,
      createdBy: "ai_hybrid",
    });
    assert.ok(plan.effect);

    const first = saveCompositeEffect(plan.effect, 10);
    const second = saveCompositeEffect({ ...plan.effect, id: "another_id" }, 10);
    assert.equal(second.id, first.id, "same name AI effect should deduplicate");
    assert.ok(second.useCount >= 2);

    incrementEffectUseCount(first.id);
    const beforeReload = listSavedEffects().find((e) => e.id === first.id);
    assert.ok(beforeReload && beforeReload.useCount >= 3);

    // Simulate server restart
    initEffectRegistryStore(tmp);
    const afterReload = listSavedEffects().find((e) => e.id === first.id);
    assert.ok(afterReload, "saved effect must survive restart");
    assert.equal(afterReload.useCount, beforeReload.useCount);

    // Built-in effect cannot be deleted
    const builtin = listSavedEffects().find((e) => e.createdBy === "builtin");
    assert.ok(builtin);
    assert.equal(deleteSavedEffect(builtin.id).ok, false);

    // Custom effect can be deleted
    assert.equal(deleteSavedEffect(first.id).ok, true);
    assert.equal(listSavedEffects().some((e) => e.id === first.id), false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("detects missing engine capabilities accurately", () => {
  assert.ok(detectMissingCapabilities("Remove background with chroma key green screen").some((m) => m.id === "chroma_key_removal"));
  assert.ok(detectMissingCapabilities("Add true optical-flow motion blur").some((m) => m.id === "optical_flow_motion_blur"));
  assert.ok(detectMissingCapabilities("Spawn confetti particles on the drop").some((m) => m.id === "particle_overlay_emitter"));
  assert.ok(detectMissingCapabilities("Show FFT audio spectrum visualizer bars").some((m) => m.id === "fft_audio_visualizer"));
});

test("sandboxed extension proposals block unsafe code and enforce explicit approval inside extension_proposals/", () => {
  const tmp = makeTempDir();
  try {
    _resetEffectRegistryForTests(tmp);
    const badCode = `
      import fs from "node:fs";
      import { execSync } from "node:child_process";
      export function bad() {
        eval("1+1");
        execSync("ls");
        fetch("https://evil.example");
        const k = process.env.SECRET;
        ({}).__proto__.x = 1;
      }
    `;
    const badChecks = runStaticSafetyChecks(badCode);
    assert.ok(badChecks.every((c) => !c.passed), "all 5 unsafe patterns must be blocked");

    const specs = detectMissingCapabilities("Add chroma key green screen removal");
    assert.ok(specs.length >= 1);

    const unsafeProposal = createExtensionProposal(specs[0], "bad chroma key", badCode);
    assert.equal(unsafeProposal.status, "draft", "unsafe proposal must NOT be awaiting_approval");
    const blockedApprove = decideExtensionProposal(unsafeProposal.id, "approve");
    assert.equal(blockedApprove.ok, false, "unsafe proposal must NOT be approvable");

    // Clean safe proposal draft in a fresh dir
    _resetEffectRegistryForTests(tmp);
    const safeProposal = createExtensionProposal(specs[0], "Add chroma key green screen removal");
    assert.equal(safeProposal.status, "awaiting_approval");
    assert.ok(safeProposal.isolatedArtifactPath.startsWith("extension_proposals/"));

    const artifactAbs = path.join(tmp, safeProposal.isolatedArtifactPath);
    assert.ok(fs.existsSync(artifactAbs), "isolated draft file must exist inside sandbox dir");

    const approved = decideExtensionProposal(safeProposal.id, "approve");
    assert.equal(approved.ok, true);
    assert.equal(approved.proposal?.status, "approved");
    assert.equal(listExtensionProposals().length >= 1, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("Offline AI composes validated effects via HTTP route with zero remote requests and handles proposals", async () => {
  const tmp = makeTempDir();
  _resetEffectRegistryForTests(tmp);
  const srv = await startTestServer(tmp);

  const originalFetch = globalThis.fetch;
  let externalFetchCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (!u.startsWith("http://127.0.0.1")) {
      externalFetchCalls++;
      throw new Error(`Unexpected external fetch in Offline AI mode: ${u}`);
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  try {
    const res = await originalFetch(`${srv.url}/api/ai/studio-assistant`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        aiMode: "offline",
        message: "Create glowing yellow captions with hard shakes",
        clipSnapshot: { id: "clip-1", durationSec: 12 },
      }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as any;
    assert.equal(data.ok, true);
    assert.equal(data.modeUsed, "offline");
    assert.equal(data.modelUsed, "local-effect-composer");
    assert.equal(data.verification?.exportCompatible, true);
    assert.ok(Array.isArray(data.operations) && data.operations.length >= 1);
    assert.ok(data.constructedEffect?.name);
    assert.equal(externalFetchCalls, 0, "Offline AI must make ZERO remote AI calls");

    // Verify missing capability creates isolated proposal offline too
    const propRes = await originalFetch(`${srv.url}/api/ai/studio-assistant`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        aiMode: "offline",
        message: "Add optical-flow motion blur",
        clipSnapshot: { id: "clip-1", durationSec: 12 },
      }),
    });
    assert.equal(propRes.status, 200);
    const propData = (await propRes.json()) as any;
    assert.equal(propData.ok, true);
    assert.ok(Array.isArray(propData.extensionProposals) && propData.extensionProposals.length >= 1);
    assert.equal(propData.extensionProposals[0].status, "awaiting_approval");
    assert.equal(externalFetchCalls, 0, "Offline AI proposal creation must make ZERO remote calls");

    // Verify capability catalog & saved effects endpoint
    const capRes = await originalFetch(`${srv.url}/api/ai/capabilities`);
    const capData = (await capRes.json()) as any;
    assert.equal(capData.ok, true);
    assert.ok(capData.effects.length >= 4, "should include builtins + newly composed effect");
    assert.ok(capData.proposals.length >= 1);
  } finally {
    globalThis.fetch = originalFetch;
    await srv.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
