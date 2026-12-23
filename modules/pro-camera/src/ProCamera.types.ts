/** Data shapes are owned by src/core/capture/pro.ts, where their rules are tested. */
import type { ViewProps } from 'react-native';

import type {
  ProCameraInfo,
  ProSettings,
  ProStats,
  ProVideoSpec,
} from '../../../src/core/capture/pro';

export type {
  ProCameraInfo,
  ProSettings,
  ProStats,
  ProVideoSpec,
} from '../../../src/core/capture/pro';

export interface ProViewportFlat {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

export interface ProCameraModuleApi {
  getCameras(): Promise<ProCameraInfo[]>;
}

/** Methods on the view's ref. */
export interface ProCameraHandle {
  /** `rotationDegrees` is stored in the file so players show it upright. */
  startRecording(path: string, rotationDegrees: number): Promise<void>;
  /** Resolves with the file path, or null when nothing usable was recorded. */
  stopRecording(): Promise<string | null>;
}

export interface ProCameraViewProps extends ViewProps {
  cameraId: string;
  active: boolean;
  videoSpec: ProVideoSpec;
  settings: ProSettings;
  /** Framings drawn by the GPU, flattened from monitorViewports(); empty = whole frame. */
  viewports?: ProViewportFlat[];
  onReady?: (event: { nativeEvent: { previewWidth: number; previewHeight: number } }) => void;
  onCameraError?: (event: { nativeEvent: { message: string } }) => void;
  onStats?: (event: { nativeEvent: ProStats }) => void;
}
