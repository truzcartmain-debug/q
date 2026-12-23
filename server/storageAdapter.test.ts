import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildStorageHealthReport,
  createDataBackupSnapshot,
  migrateLegacyDirectoryIfNeeded,
  resolveHopeClipsDataRoot,
  resolveSafeStoragePath,
  writeJsonAtomicSync,
} from "./storageAdapter.ts";

describe("Hope Clips durable storage adapter", () => {
  it("prefers HOPECLIPS_DATA_DIR over legacy KLIPCUT_DATA_DIR", () => {
    const tmpA = fs.mkdtempSync(path.join(os.tmpdir(), "hc-dir-a-"));
    const tmpB = fs.mkdtempSync(path.join(os.tmpdir(), "hc-dir-b-"));
    try {
      const res = resolveHopeClipsDataRoot(
        { HOPECLIPS_DATA_DIR: tmpA, KLIPCUT_DATA_DIR: tmpB },
        { skipMigration: true }
      );
      assert.equal(res.dataRoot, path.resolve(tmpA));
      assert.equal(res.envVarUsed, "HOPECLIPS_DATA_DIR");
    } finally {
      fs.rmSync(tmpA, { recursive: true, force: true });
      fs.rmSync(tmpB, { recursive: true, force: true });
    }
  });

  it("supports legacy KLIPCUT_DATA_DIR with deprecation warning", () => {
    const tmpLegacy = fs.mkdtempSync(path.join(os.tmpdir(), "hc-legacy-"));
    try {
      const res = resolveHopeClipsDataRoot(
        { KLIPCUT_DATA_DIR: tmpLegacy },
        { skipMigration: true }
      );
      assert.equal(res.dataRoot, path.resolve(tmpLegacy));
      assert.equal(res.envVarUsed, "KLIPCUT_DATA_DIR");
      assert.ok(res.warning && res.warning.includes("KLIPCUT_DATA_DIR"));
    } finally {
      fs.rmSync(tmpLegacy, { recursive: true, force: true });
    }
  });

  it("flags ephemeral /tmp fallback in production instead of claiming durability", () => {
    const res = resolveHopeClipsDataRoot({ NODE_ENV: "production" }, { skipMigration: true });
    assert.equal(res.isEphemeral, true);
    assert.equal(res.s3Configured, false);
    const report = buildStorageHealthReport(res, { NODE_ENV: "production" });
    assert.equal(report.durable, false);
    assert.equal(report.backend, "ephemeral_tmp_warning");
    assert.ok(report.warning && report.warning.includes("HOPECLIPS_DATA_DIR"));
  });

  it("blocks path traversal outside data root", () => {
    const base = path.resolve("/tmp/hopeclips-safe-base");
    assert.throws(() => resolveSafeStoragePath(base, "../etc/passwd"));
    const safe = resolveSafeStoragePath(base, "uploads", "video.mp4");
    assert.ok(safe.startsWith(base + path.sep));
  });

  it("migrates legacy files non-destructively without overwriting newer target data", () => {
    const src = fs.mkdtempSync(path.join(os.tmpdir(), "hc-mig-src-"));
    const dst = fs.mkdtempSync(path.join(os.tmpdir(), "hc-mig-dst-"));
    try {
      writeJsonAtomicSync(path.join(src, "projects.json"), [{ id: "old-proj" }]);
      writeJsonAtomicSync(path.join(src, "presets.json"), [{ id: "old-preset" }]);
      writeJsonAtomicSync(path.join(dst, "projects.json"), [{ id: "new-proj" }]);

      const result = migrateLegacyDirectoryIfNeeded(src, dst);
      assert.ok(result.migratedFiles.includes("presets.json"));
      assert.ok(result.skippedExisting.includes("projects.json"));

      const dstProjects = JSON.parse(fs.readFileSync(path.join(dst, "projects.json"), "utf-8"));
      assert.equal(dstProjects[0].id, "new-proj");

      const backup = createDataBackupSnapshot(dst);
      assert.ok(backup.filesBackedUp.includes("projects.json"));
      assert.ok(backup.filesBackedUp.includes("presets.json"));
    } finally {
      fs.rmSync(src, { recursive: true, force: true });
      fs.rmSync(dst, { recursive: true, force: true });
    }
  });
});
