import type { MediaInfo } from '@/core';

import { projectFromMedia, projectMedia, rowToProject, type ProjectRow } from '../projectRow';

const info: MediaInfo = {
  uri: 'file:///rec/a.mp4',
  durationMs: 12_345.6,
  width: 3840,
  height: 2160,
  rotationDegrees: 90,
  frameRate: 30,
  videoMimeType: 'video/hevc',
  bitrate: 1,
  hasAudio: true,
  isHdr: true,
  fileSizeBytes: 99,
};

describe('project mapping', () => {
  it('builds a single or dual project from media info', () => {
    const single = projectFromMedia('p1', info, null, 5);
    expect(single).toMatchObject({ captureKind: 'single', durationMs: 12_346, isHdr: true });
    expect(projectFromMedia('p2', info, 'file:///rec/b.mp4', 5).captureKind).toBe('dual');
  });

  it('round-trips through a row', () => {
    const p = projectFromMedia('p1', info, 'file:///rec/b.mp4', 7);
    const row: ProjectRow = {
      id: p.id,
      master_uri: p.masterUri,
      secondary_uri: p.secondaryUri,
      capture_kind: p.captureKind,
      duration_ms: p.durationMs,
      width: p.width,
      height: p.height,
      rotation_degrees: p.rotationDegrees,
      frame_rate: p.frameRate,
      file_size_bytes: p.fileSizeBytes,
      is_hdr: 1,
      has_audio: 1,
      created_at: 7,
      updated_at: 7,
    };
    expect(rowToProject(row)).toEqual(p);
    expect(rowToProject({ ...row, capture_kind: 'weird', is_hdr: 0 })).toMatchObject({
      captureKind: 'single',
      isHdr: false,
    });
  });

  it('gives the master back as media info', () => {
    const m = projectMedia(projectFromMedia('p1', info, null, 1));
    expect(m).toMatchObject({ uri: info.uri, width: 3840, rotationDegrees: 90, isHdr: true });
  });
});
