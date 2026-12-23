import fs from "fs";
import path from "path";

export interface StorageHealthReport {
  backend: "persistent_local" | "s3_compatible" | "ephemeral_tmp_warning";
  dataRoot: string;
  envVarUsed: "HOPECLIPS_DATA_DIR" | "KLIPCUT_DATA_DIR" | "default_dev" | "fallback_tmp";
  isProduction: boolean;
  isEphemeral: boolean;
  durable: boolean;
  s3Configured: boolean;
  s3Bucket: string | null;
  s3Endpoint: string | null;
  writable: boolean;
  migratedFromLegacy: boolean;
  legacySourcePath: string | null;
  warning: string | null;
  checkedAt: string;
}

const LEGACY_TMP_ROOT = "/tmp/klipcut";
const MIGRATION_FILES = [
  "projects.json",
  "exports.json",
  "presets.json",
  "campaigns.json",
  "users.json",
  "user_data.json",
  "ai_settings.json",
  "ai_hunt_store.json",
  "ai_router_store.json",
  "usage_policy_store.json",
  "openrouter_catalog_cache.json",
  "marketplace_templates.json",
  "marketplace_reports.json",
  "published_posts.json",
  ".session_secret",
];

function isPathInsideTmp(targetPath: string): boolean {
  const normalized = path.resolve(targetPath);
  return (
    normalized === "/tmp" ||
    normalized.startsWith("/tmp" + path.sep) ||
    normalized === "/var/tmp" ||
    normalized.startsWith("/var/tmp" + path.sep)
  );
}

/**
 * Resolve a filename safely within baseDir, throwing if traversal escapes baseDir.
 */
export function resolveSafeStoragePath(baseDir: string, ...segments: string[]): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error("Path traversal blocked by storage boundary.");
  }
  return resolvedTarget;
}

/**
 * Safely copy legacy KlipCut data files into the new Hope Clips data root
 * ONLY when destination files do not already exist (never overwrites newer data).
 */
export function migrateLegacyDirectoryIfNeeded(
  sourceRoot: string,
  targetRoot: string
): { migratedFiles: string[]; skippedExisting: string[] } {
  const resolvedSrc = path.resolve(sourceRoot);
  const resolvedDst = path.resolve(targetRoot);
  const migratedFiles: string[] = [];
  const skippedExisting: string[] = [];

  if (resolvedSrc === resolvedDst || !fs.existsSync(resolvedSrc)) {
    return { migratedFiles, skippedExisting };
  }

  fs.mkdirSync(resolvedDst, { recursive: true });

  for (const filename of MIGRATION_FILES) {
    const srcFile = path.join(resolvedSrc, filename);
    const dstFile = path.join(resolvedDst, filename);
    if (!fs.existsSync(srcFile)) continue;
    if (fs.existsSync(dstFile)) {
      skippedExisting.push(filename);
      continue;
    }
    try {
      fs.copyFileSync(srcFile, dstFile);
      migratedFiles.push(filename);
    } catch {
      // Non-fatal: continue migrating remaining files
    }
  }

  // Copy uploads & exports directories non-destructively
  for (const sub of ["uploads", "exports"]) {
    const srcSub = path.join(resolvedSrc, sub);
    const dstSub = path.join(resolvedDst, sub);
    if (!fs.existsSync(srcSub)) continue;
    fs.mkdirSync(dstSub, { recursive: true });
    let entries: string[] = [];
    try {
      entries = fs.readdirSync(srcSub);
    } catch {
      continue;
    }
    for (const entry of entries) {
      const srcEntry = path.join(srcSub, entry);
      const dstEntry = path.join(dstSub, entry);
      if (fs.existsSync(dstEntry)) continue;
      try {
        const stat = fs.statSync(srcEntry);
        if (stat.isFile()) {
          fs.copyFileSync(srcEntry, dstEntry);
          migratedFiles.push(`${sub}/${entry}`);
        }
      } catch {
        // Non-fatal
      }
    }
  }

  return { migratedFiles, skippedExisting };
}

/**
 * Atomic JSON file write using temp sibling + rename so restarts never truncate DB files.
 */
export function writeJsonAtomicSync(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf-8");
  fs.renameSync(tmpPath, filePath);
}

export function isS3StorageConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.S3_BUCKET?.trim() &&
      env.S3_ACCESS_KEY_ID?.trim() &&
      env.S3_SECRET_ACCESS_KEY?.trim()
  );
}

export interface ResolvedDataRoot {
  dataRoot: string;
  envVarUsed: StorageHealthReport["envVarUsed"];
  isProduction: boolean;
  isEphemeral: boolean;
  s3Configured: boolean;
  migratedFromLegacy: boolean;
  legacySourcePath: string | null;
  warning: string | null;
}

export function resolveHopeClipsDataRoot(
  env: NodeJS.ProcessEnv = process.env,
  options?: { cwd?: string; skipMigration?: boolean }
): ResolvedDataRoot {
  const isProduction = env.NODE_ENV === "production" || env.VERCEL === "1";
  const s3Configured = isS3StorageConfigured(env);

  const hopeDir = env.HOPECLIPS_DATA_DIR?.trim();
  const legacyDir = env.KLIPCUT_DATA_DIR?.trim();

  let dataRoot = "";
  let envVarUsed: StorageHealthReport["envVarUsed"] = "default_dev";

  if (hopeDir) {
    dataRoot = path.resolve(hopeDir);
    envVarUsed = "HOPECLIPS_DATA_DIR";
  } else if (legacyDir) {
    dataRoot = path.resolve(legacyDir);
    envVarUsed = "KLIPCUT_DATA_DIR";
  } else if (isProduction) {
    // Do NOT silently assume /tmp is durable in production — flag warning explicitly.
    dataRoot = path.resolve(LEGACY_TMP_ROOT);
    envVarUsed = "fallback_tmp";
  } else {
    // Durable local directory inside project workspace in development (outside /tmp)
    const baseCwd = options?.cwd ? path.resolve(options.cwd) : process.cwd();
    dataRoot = path.resolve(baseCwd, ".hopeclips-data");
    envVarUsed = "default_dev";
  }

  let migratedFromLegacy = false;
  let legacySourcePath: string | null = null;
  if (!options?.skipMigration) {
    try {
      fs.mkdirSync(dataRoot, { recursive: true });
      if (path.resolve(dataRoot) !== path.resolve(LEGACY_TMP_ROOT) && fs.existsSync(LEGACY_TMP_ROOT)) {
        const result = migrateLegacyDirectoryIfNeeded(LEGACY_TMP_ROOT, dataRoot);
        if (result.migratedFiles.length > 0) {
          migratedFromLegacy = true;
          legacySourcePath = LEGACY_TMP_ROOT;
        }
      }
    } catch {
      // Fallback handled by writable check in health report
    }
  }

  const isEphemeral = isPathInsideTmp(dataRoot);
  const warnings: string[] = [];
  if (isEphemeral && !s3Configured) {
    warnings.push(
      isProduction
        ? "Durable storage is not configured. Set HOPECLIPS_DATA_DIR to a persistent mounted volume (or configure S3_BUCKET / S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY) so uploaded videos and projects survive restarts and deployments."
        : "Using temporary /tmp storage. Set HOPECLIPS_DATA_DIR to a persistent path for durable local storage."
    );
  }
  if (envVarUsed === "KLIPCUT_DATA_DIR") {
    warnings.push(
      "Using legacy KLIPCUT_DATA_DIR environment variable. Rename to HOPECLIPS_DATA_DIR when ready (existing data remains safe)."
    );
  }
  const warning = warnings.length > 0 ? warnings.join(" ") : null;

  return {
    dataRoot,
    envVarUsed,
    isProduction,
    isEphemeral,
    s3Configured,
    migratedFromLegacy,
    legacySourcePath,
    warning,
  };
}

export function buildStorageHealthReport(
  resolved: ResolvedDataRoot,
  env: NodeJS.ProcessEnv = process.env
): StorageHealthReport {
  let writable = false;
  try {
    fs.mkdirSync(resolved.dataRoot, { recursive: true });
    const probe = path.join(resolved.dataRoot, `.write_probe_${process.pid}`);
    fs.writeFileSync(probe, "ok", "utf-8");
    fs.unlinkSync(probe);
    writable = true;
  } catch {
    writable = false;
  }

  const backend: StorageHealthReport["backend"] = resolved.s3Configured
    ? "s3_compatible"
    : resolved.isEphemeral
    ? "ephemeral_tmp_warning"
    : "persistent_local";

  return {
    backend,
    dataRoot: resolved.dataRoot,
    envVarUsed: resolved.envVarUsed,
    isProduction: resolved.isProduction,
    isEphemeral: resolved.isEphemeral,
    durable: resolved.s3Configured || (!resolved.isEphemeral && writable),
    s3Configured: resolved.s3Configured,
    s3Bucket: env.S3_BUCKET?.trim() || null,
    s3Endpoint: env.S3_ENDPOINT?.trim() || null,
    writable,
    migratedFromLegacy: resolved.migratedFromLegacy,
    legacySourcePath: resolved.legacySourcePath,
    warning: resolved.warning,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Backup core JSON databases into dataRoot/backups/<timestamp> safely.
 */
export function createDataBackupSnapshot(dataRoot: string): {
  backupDir: string;
  filesBackedUp: string[];
} {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = resolveSafeStoragePath(dataRoot, "backups", stamp);
  fs.mkdirSync(backupDir, { recursive: true });
  const filesBackedUp: string[] = [];

  for (const filename of MIGRATION_FILES) {
    const src = path.join(dataRoot, filename);
    if (!fs.existsSync(src)) continue;
    try {
      fs.copyFileSync(src, path.join(backupDir, filename));
      filesBackedUp.push(filename);
    } catch {
      // Skip unreadable file
    }
  }
  return { backupDir, filesBackedUp };
}
