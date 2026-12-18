import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getPostUploadWorkspaceTab,
  resolveExplicitQuickEditProject,
} from './quickEditSelection.ts';
import type { VideoProject } from '../types.ts';

function makeProject(id: string, name = `${id}.mp4`): VideoProject {
  return {
    id,
    originalName: name,
    sizeBytes: 1024,
    duration: 20,
    width: 1280,
    height: 720,
    fps: 30,
    hasAudio: true,
    createdAt: '2026-12-17T00:00:00.000Z',
    sourceUrl: `/api/videos/${id}/source`,
    thumbnailCount: 1,
    transcript: [],
    clips: [],
  };
}

test('post-upload destination never routes directly into quick-edit', () => {
  assert.equal(getPostUploadWorkspaceTab(), 'studio');
});

test('resolveExplicitQuickEditProject returns null until user explicitly puts a video in Quick Edit', () => {
  const projects = [makeProject('vid_1'), makeProject('vid_2')];
  assert.equal(resolveExplicitQuickEditProject(projects, null), null);
  assert.equal(resolveExplicitQuickEditProject(projects, 'missing_id'), null);
  assert.equal(resolveExplicitQuickEditProject(projects, 'vid_2')?.id, 'vid_2');
});
