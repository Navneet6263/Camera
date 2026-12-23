import type { ExportVariantSpec } from '@/core';

import {
  exportToRow,
  nextQueued,
  queueCounts,
  recoverInterrupted,
  rowToExport,
  type QueuedExport,
} from '../exportRow';

const spec: ExportVariantSpec = {
  presetId: 'instagram-reel',
  cropCenter: { x: 0.5, y: 0.5 },
  speed: 1,
  trim: { startMs: 0, endMs: 10_000 },
};

const job = (over: Partial<QueuedExport> = {}): QueuedExport => ({
  id: 'j1',
  projectId: 'p1',
  spec,
  status: 'queued',
  progress: 0,
  outputUri: null,
  errorCode: null,
  galleryAssetId: null,
  part: 1,
  partCount: 1,
  createdAt: 10,
  updatedAt: 10,
  ...over,
});

describe('export rows', () => {
  it('round-trips a job', () => {
    const j = job({ status: 'completed', progress: 1, outputUri: 'file:///o.mp4', part: 2 });
    expect(rowToExport(exportToRow(j))).toEqual(j);
  });

  it('skips unreadable rows', () => {
    expect(rowToExport({ ...exportToRow(job()), status: 'paused' })).toBeNull();
    expect(rowToExport({ ...exportToRow(job()), spec_json: '{oops' })).toBeNull();
  });

  it('puts interrupted jobs back in the queue', () => {
    expect(recoverInterrupted(job({ status: 'running', progress: 0.4 }), 99)).toMatchObject({
      status: 'queued',
      progress: 0,
      updatedAt: 99,
    });
    const done = job({ status: 'completed' });
    expect(recoverInterrupted(done, 99)).toBe(done);
  });

  it('runs the oldest queued job first, then by part', () => {
    const jobs = [
      job({ id: 'late', createdAt: 20 }),
      job({ id: 'p2', createdAt: 10, part: 2 }),
      job({ id: 'p1', createdAt: 10, part: 1 }),
      job({ id: 'done', createdAt: 1, status: 'completed' }),
    ];
    expect(nextQueued(jobs)?.id).toBe('p1');
    expect(nextQueued([job({ status: 'failed' })])).toBeNull();
  });

  it('counts progress of the queue without cancelled jobs', () => {
    expect(
      queueCounts([
        job({ status: 'completed' }),
        job({ status: 'failed' }),
        job({ status: 'queued' }),
        job({ status: 'cancelled' }),
      ]),
    ).toEqual({ done: 2, total: 3 });
  });
});
