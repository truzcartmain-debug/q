import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { MarketplaceStore } from "./marketplaceStore.ts";

describe("Hope Clips community template marketplace store", () => {
  it("enforces privacy isolation, ownership, version history, downloads, and moderation", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hc-market-"));
    try {
      const store = new MarketplaceStore(tmp);

      // Private template stays invisible to other users
      const priv = store.create({
        ownerUserId: "alice",
        ownerName: "Alice",
        name: "Alice Private Setup",
        category: "gaming",
        visibility: "private",
        settings: { captionStyle: "hormozi-pop" },
      });
      assert.equal(store.listPublic({ viewerUserId: "bob" }).length, 0);
      assert.equal(store.listPublic({ viewerUserId: "alice" }).length, 1);
      assert.equal(store.listMine("alice").length, 1);

      // Public template visible to all
      const pub = store.create({
        ownerUserId: "alice",
        ownerName: "Alice",
        name: "Neon Impact Edit",
        description: "Fast cinematic speed edits",
        category: "cinematic",
        visibility: "public",
        source: "ai_generated",
        settings: { colorGrade: "cinematic-moody", flashEnabled: true },
      });
      assert.equal(store.listPublic({ viewerUserId: "bob" }).length, 1);

      // Non-owner cannot mutate or delete
      assert.throws(() => store.update(pub.id, "bob", { name: "Hijacked" }), /FORBIDDEN/);
      assert.throws(() => store.delete(pub.id, "bob"), /FORBIDDEN/);

      // Owner update increments version & records history
      const updated = store.update(pub.id, "alice", {
        settings: { colorGrade: "vibrant-hdr", flashEnabled: false },
        changelog: "Tuned brightness",
      });
      assert.equal(updated.version, 2);
      assert.equal(updated.versionHistory.length, 2);

      // Downloads persist across store reload
      store.recordDownload(pub.id, "bob");
      const reloaded = new MarketplaceStore(tmp);
      assert.equal(reloaded.getById(pub.id)?.downloads, 1);
      assert.equal(reloaded.getById(priv.id)?.visibility, "private");

      // Moderation reports flag template after 3 reports
      reloaded.reportTemplate({ templateId: pub.id, reporterUserId: "bob", reason: "Spam" });
      reloaded.reportTemplate({ templateId: pub.id, reporterUserId: "carol", reason: "Broken" });
      reloaded.reportTemplate({ templateId: pub.id, reporterUserId: "dave", reason: "Abuse" });
      assert.equal(reloaded.getById(pub.id)?.moderationStatus, "flagged");
      assert.equal(reloaded.getReportCount(pub.id), 3);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
