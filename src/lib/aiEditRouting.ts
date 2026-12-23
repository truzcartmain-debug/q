import type { WorkspaceTab } from '../components/TopBar';

export type AiEditStage = 'upload' | 'configure' | 'analyzing' | 'results';

export type UploadSource = 'library' | 'ai-edit' | 'podcast';

export interface AppHistoryState {
  tab: WorkspaceTab;
  projectId: string | null;
  aiEditStage: AiEditStage;
  previousTab: WorkspaceTab | null;
}

export interface ParsedRoute {
  tab: WorkspaceTab | null;
  projectId: string | null;
  aiEditStage: AiEditStage | null;
}

export type AiEditBackDestination =
  | { target: 'ai-edit-stage'; stage: AiEditStage }
  | { target: 'tab'; tab: WorkspaceTab };

const VALID_TABS = new Set<WorkspaceTab>([
  'home',
  'library',
  'quick-edit',
  'studio',
  'ai-edit',
  'templates',
  'publish',
  'ai-hub',
  'podcast',
  'transcript',
  'ai-hunt',
  'ai-rankings',
  'find-viral-clips',
  'exports',
]);

const VALID_AI_EDIT_STAGES = new Set<AiEditStage>([
  'upload',
  'configure',
  'analyzing',
  'results',
]);

export function isAiEditStage(value: unknown): value is AiEditStage {
  return typeof value === 'string' && VALID_AI_EDIT_STAGES.has(value as AiEditStage);
}

export function isWorkspaceTab(value: unknown): value is WorkspaceTab {
  return typeof value === 'string' && VALID_TABS.has(value as WorkspaceTab);
}

export function parseRouteFromLocation(hashRaw: string, pathname: string): ParsedRoute {
  const raw = hashRaw.replace(/^#/, '');
  const [tabPart, queryPart] = raw.split('?');
  const params = new URLSearchParams(queryPart || '');
  const projectId = params.get('project') || null;
  const stageParam = params.get('stage');
  const aiEditStage = isAiEditStage(stageParam) ? stageParam : null;

  if (isWorkspaceTab(tabPart)) {
    return {
      tab: tabPart,
      projectId,
      aiEditStage,
    };
  }

  if (pathname === '/ai-rankings') {
    return { tab: 'ai-rankings', projectId: null, aiEditStage: null };
  }
  if (pathname === '/ai-hunt') {
    return { tab: 'ai-hunt', projectId: null, aiEditStage: null };
  }
  if (pathname === '/ai-edit') {
    return { tab: 'ai-edit', projectId, aiEditStage: aiEditStage || 'upload' };
  }
  return { tab: null, projectId: null, aiEditStage: null };
}

export function buildRouteHash(
  tab: WorkspaceTab,
  options?: { projectId?: string | null; aiEditStage?: AiEditStage | null }
): string {
  if (tab === 'home') return '';
  if (tab === 'ai-edit') {
    const params = new URLSearchParams();
    if (options?.projectId) params.set('project', options.projectId);
    if (options?.aiEditStage && options.aiEditStage !== 'upload') {
      params.set('stage', options.aiEditStage);
    }
    const qs = params.toString();
    return qs ? `#ai-edit?${qs}` : '#ai-edit';
  }
  return `#${tab}`;
}

export function resolvePostUploadDestination(params: {
  source: UploadSource;
  autoAnalyze: boolean;
  isReused: boolean;
  clipCount: number;
}): {
  nextTab: WorkspaceTab;
  shouldAutoAnalyze: boolean;
  aiEditStage?: AiEditStage;
} {
  const { source, autoAnalyze, isReused, clipCount } = params;

  if (source === 'podcast') {
    return {
      nextTab: 'podcast',
      shouldAutoAnalyze: false,
    };
  }

  if (source === 'ai-edit') {
    if (isReused && clipCount > 0) {
      return {
        nextTab: 'ai-edit',
        shouldAutoAnalyze: false,
        aiEditStage: 'results',
      };
    }
    return {
      nextTab: 'ai-edit',
      shouldAutoAnalyze: true,
      aiEditStage: 'analyzing',
    };
  }

  // Library upload keeps existing Studio behavior untouched
  if (isReused && clipCount > 0) {
    return {
      nextTab: 'studio',
      shouldAutoAnalyze: false,
    };
  }

  return {
    nextTab: 'studio',
    shouldAutoAnalyze: autoAnalyze,
  };
}

export function resolveAiEditBackStep(params: {
  stage: AiEditStage;
  hasProject: boolean;
  previousTab: WorkspaceTab | null;
}): AiEditBackDestination {
  const { stage, hasProject, previousTab } = params;
  const fallbackTab: WorkspaceTab =
    previousTab && previousTab !== 'ai-edit' ? previousTab : 'library';

  if (stage === 'results') {
    return hasProject
      ? { target: 'ai-edit-stage', stage: 'configure' }
      : { target: 'ai-edit-stage', stage: 'upload' };
  }
  if (stage === 'analyzing') {
    return hasProject
      ? { target: 'ai-edit-stage', stage: 'configure' }
      : { target: 'ai-edit-stage', stage: 'upload' };
  }
  if (stage === 'configure') {
    return { target: 'ai-edit-stage', stage: 'upload' };
  }
  return { target: 'tab', tab: fallbackTab };
}

export function formatTabLabel(tab: WorkspaceTab): string {
  switch (tab) {
    case 'home':
      return 'Home';
    case 'library':
      return 'Library';
    case 'studio':
      return 'Studio';
    case 'quick-edit':
      return 'Quick Edit';
    case 'ai-edit':
      return 'AI Edit';
    case 'templates':
      return 'Templates';
    case 'publish':
      return 'Publish';
    case 'exports':
      return 'Exports';
    case 'ai-hub':
      return 'AI Hub';
    case 'ai-hunt':
      return 'AI Hunt';
    case 'ai-rankings':
      return 'AI Rankings';
    case 'podcast':
      return 'Podcast Studio';
    case 'transcript':
      return 'Transcript';
    case 'find-viral-clips':
      return 'Find Viral Clips';
    default:
      return 'Library';
  }
}

export function formatAiEditBackLabel(dest: AiEditBackDestination): string {
  if (dest.target === 'ai-edit-stage') {
    if (dest.stage === 'configure') return 'Back to AI Edit Settings';
    if (dest.stage === 'upload') return 'Back to AI Edit';
    if (dest.stage === 'results') return 'Back to Results';
    return 'Back to AI Edit';
  }
  return `Back to ${formatTabLabel(dest.tab)}`;
}

export function shouldIgnoreHistoryState(value: unknown): value is AppHistoryState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return isWorkspaceTab(candidate.tab);
}
