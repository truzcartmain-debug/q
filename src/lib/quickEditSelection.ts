import type { VideoProject } from '../types.ts';

/**
 * Uploaded, reused, and sample videos open in Studio (or stay out of Quick Edit)
 * until the user explicitly sends a video into Quick Edit.
 */
export function getPostUploadWorkspaceTab(): 'studio' {
  return 'studio';
}

/**
 * Resolves the video currently placed inside Quick Edit.
 * Never falls back to the first uploaded Library project or Studio's activeProjectId.
 */
export function resolveExplicitQuickEditProject(
  projects: VideoProject[],
  quickEditProjectId: string | null
): VideoProject | null {
  if (!quickEditProjectId) return null;
  return projects.find((p) => p.id === quickEditProjectId) || null;
}
