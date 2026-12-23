/** Mapping between the projects table and the Project model. Pure, unit-tested. */
import type { MediaInfo } from '@/core';

export type CaptureKind = 'single' | 'dual';

export interface Project {
  id: string;
  masterUri: string;
  /** Front-camera file of a dual recording, else null. */
  secondaryUri: string | null;
  captureKind: CaptureKind;
  durationMs: number;
  width: number;
  height: number;
  rotationDegrees: number;
  frameRate: number;
  fileSizeBytes: number;
  isHdr: boolean;
  hasAudio: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectRow {
  id: string;
  master_uri: string;
  secondary_uri: string | null;
  capture_kind: string;
  duration_ms: number;
  width: number;
  height: number;
  rotation_degrees: number;
  frame_rate: number;
  file_size_bytes: number;
  is_hdr: number;
  has_audio: number;
  created_at: number;
  updated_at: number;
}

export function rowToProject(row: ProjectRow): Project {
  return {
    id: row.id,
    masterUri: row.master_uri,
    secondaryUri: row.secondary_uri,
    captureKind: row.capture_kind === 'dual' ? 'dual' : 'single',
    durationMs: row.duration_ms,
    width: row.width,
    height: row.height,
    rotationDegrees: row.rotation_degrees,
    frameRate: row.frame_rate,
    fileSizeBytes: row.file_size_bytes,
    isHdr: row.is_hdr === 1,
    hasAudio: row.has_audio !== 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function projectFromMedia(
  id: string,
  info: MediaInfo,
  secondaryUri: string | null,
  now: number,
): Project {
  return {
    id,
    masterUri: info.uri,
    secondaryUri,
    captureKind: secondaryUri ? 'dual' : 'single',
    durationMs: Math.round(info.durationMs),
    width: info.width,
    height: info.height,
    rotationDegrees: info.rotationDegrees,
    frameRate: info.frameRate,
    fileSizeBytes: info.fileSizeBytes,
    isHdr: info.isHdr,
    hasAudio: info.hasAudio,
    createdAt: now,
    updatedAt: now,
  };
}

/** The master as MediaInfo again, for export planning. */
export function projectMedia(p: Project): MediaInfo {
  return {
    uri: p.masterUri,
    durationMs: p.durationMs,
    width: p.width,
    height: p.height,
    rotationDegrees: p.rotationDegrees,
    frameRate: p.frameRate,
    videoMimeType: '',
    bitrate: 0,
    hasAudio: p.hasAudio,
    isHdr: p.isHdr,
    fileSizeBytes: p.fileSizeBytes,
  };
}
