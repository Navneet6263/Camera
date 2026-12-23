/**
 * Moves finished recordings into app storage, reads their facts and stores
 * the project. Falls back to recorder facts when the engine cannot probe.
 */
import { uuid } from 'expo';
import { Directory, File, Paths } from 'expo-file-system';

import type { MediaInfo } from '@/core';
import { projectFromMedia, type Project } from '@/db/projectRow';
import { insertProject } from '@/db/projectsRepo';
import { getVideoEngine } from '@/services/videoEngine';

export interface FinishedFile {
  /** Filesystem path from the recorder (not a file:// URL). */
  path: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
}

export function toFileUri(path: string): string {
  return path.startsWith('file://') ? path : `file://${path}`;
}

function recordingsDir(): Directory {
  const dir = new Directory(Paths.document, 'recordings');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

async function moveIntoApp(path: string, name: string): Promise<string> {
  const source = new File(toFileUri(path));
  const target = new File(recordingsDir(), name);
  await source.move(target);
  return target.uri;
}

async function describe(uri: string, fallback: FinishedFile): Promise<MediaInfo> {
  const engine = getVideoEngine();
  if (engine) {
    try {
      return await engine.probe(uri);
    } catch (e) {
      console.warn('Probe failed, using recorder facts', e);
    }
  }
  return {
    uri,
    durationMs: fallback.durationSec * 1000,
    width: fallback.width,
    height: fallback.height,
    rotationDegrees: 0,
    frameRate: fallback.fps,
    videoMimeType: '',
    bitrate: 0,
    hasAudio: true,
    isHdr: false,
    fileSizeBytes: new File(uri).size ?? 0,
  };
}

/** Saves one master (and, for dual recordings, the second camera's file). */
export async function saveRecording(main: FinishedFile, second?: FinishedFile): Promise<Project> {
  const id = uuid.v4();
  const mainUri = await moveIntoApp(main.path, `${id}-main.mp4`);
  const secondUri = second ? await moveIntoApp(second.path, `${id}-second.mp4`) : null;
  const info = await describe(mainUri, main);
  const project = projectFromMedia(id, info, secondUri, Date.now());
  await insertProject(project);
  return project;
}
