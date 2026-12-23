/**
 * Records one or two video outputs at the same time (single or dual camera),
 * with an optional countdown. Stops safely when the app goes to the background.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { CameraVideoOutput, Recorder } from 'react-native-vision-camera';

import type { Project } from '@/db/projectRow';

import { saveRecording, type FinishedFile } from '../saveRecording';

export interface RecordTarget {
  output: CameraVideoOutput;
  width: number;
  height: number;
  fps: number;
}

export type RecordPhase = 'idle' | 'countdown' | 'recording' | 'saving';

export interface RecorderState {
  phase: RecordPhase;
  elapsedMs: number;
  countdown: number;
  recordedBytes: number;
  error: string | null;
  start: (timerSeconds: number) => Promise<void>;
  stop: () => Promise<void>;
  cancelCountdown: () => void;
}

/** First line only: native errors carry a Java stack trace that means nothing on screen. */
const message = (e: unknown) =>
  (e instanceof Error ? e.message : String(e)).trim().split('\n')[0] ?? '';

export function useRecorder(
  targets: readonly RecordTarget[],
  onSaved: (project: Project) => void,
): RecorderState {
  const [phase, setPhase] = useState<RecordPhase>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [recordedBytes, setRecordedBytes] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recorders = useRef<Recorder[]>([]);
  const durations = useRef<number[]>([]);
  const finished = useRef<(FinishedFile | null)[]>([]);
  const countdownCancelled = useRef(false);
  const phaseRef = useRef<RecordPhase>('idle');
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const handleFinished = useCallback(
    (index: number, target: RecordTarget, path: string) => {
      finished.current[index] = {
        path,
        durationSec: durations.current[index] ?? 0,
        width: target.width,
        height: target.height,
        fps: target.fps,
      };
      const files = finished.current;
      if (files.some((f) => f === null)) return;
      const [main, second] = files as FinishedFile[];
      if (!main) return;
      setPhase('saving');
      saveRecording(main, second)
        .then(onSaved)
        .catch((e: unknown) => setError(message(e)))
        .finally(() => setPhase('idle'));
    },
    [onSaved],
  );

  const start = useCallback(
    async (timerSeconds: number) => {
      if (phaseRef.current !== 'idle' || targets.length === 0) return;
      setError(null);
      countdownCancelled.current = false;
      if (timerSeconds > 0) {
        setPhase('countdown');
        for (let s = timerSeconds; s > 0; s--) {
          setCountdown(s);
          await new Promise((r) => setTimeout(r, 1000));
          if (countdownCancelled.current) {
            setPhase('idle');
            return;
          }
        }
      }
      try {
        const recs = await Promise.all(targets.map((t) => t.output.createRecorder({})));
        recorders.current = recs;
        durations.current = recs.map(() => 0);
        finished.current = recs.map(() => null);
        await Promise.all(
          recs.map((r, i) =>
            r.startRecording(
              (path) => handleFinished(i, targets[i] as RecordTarget, path),
              (e) => {
                setError(message(e));
                setPhase('idle');
              },
            ),
          ),
        );
        setElapsedMs(0);
        setPhase('recording');
      } catch (e) {
        setError(message(e));
        setPhase('idle');
      }
    },
    [targets, handleFinished],
  );

  const stop = useCallback(async () => {
    if (phaseRef.current !== 'recording') return;
    try {
      await Promise.all(recorders.current.map((r) => r.stopRecording()));
    } catch (e) {
      setError(message(e));
    }
  }, []);

  const cancelCountdown = useCallback(() => {
    countdownCancelled.current = true;
  }, []);

  // Live time and size. Durations are kept because they read 0 after stopping.
  useEffect(() => {
    if (phase !== 'recording') return;
    const id = setInterval(() => {
      recorders.current.forEach((r, i) => {
        if (r.isRecording) durations.current[i] = r.recordedDuration;
      });
      const main = recorders.current[0];
      if (main?.isRecording) {
        setElapsedMs(main.recordedDuration * 1000);
        setRecordedBytes(main.recordedFileSize);
      }
    }, 250);
    return () => clearInterval(id);
  }, [phase]);

  // The OS takes the camera away in the background: finish the file cleanly first.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        countdownCancelled.current = true;
        void stop();
      }
    });
    return () => sub.remove();
  }, [stop]);

  return { phase, elapsedMs, countdown, recordedBytes, error, start, stop, cancelCountdown };
}
