/** Maps our capture choices to VisionCamera values. */
import {
  CommonResolutions,
  type CameraOutput,
  type Constraint,
  type Size as CameraSize,
  type TargetDynamicRange,
} from 'react-native-vision-camera';

import type { DynamicRangeId, ResolutionId } from '@/core';

/** Portrait-oriented sizes, as VisionCamera's CommonResolutions define them. */
export const TARGET_RESOLUTION: Readonly<Record<ResolutionId, CameraSize>> = {
  '8k': CommonResolutions['8k_16_9'],
  '4k': CommonResolutions.UHD_16_9,
  '1080p': CommonResolutions.FHD_16_9,
  '720p': CommonResolutions.HD_16_9,
};

const DYNAMIC_RANGE: Readonly<Record<Exclude<DynamicRangeId, 'sdr'>, TargetDynamicRange>> = {
  hlg: { bitDepth: 'hdr-10-bit', colorSpace: 'hlg-bt2020', colorRange: 'video' },
  'dolby-vision': { bitDepth: 'hdr-10-bit', colorSpace: 'dolby-vision', colorRange: 'video' },
  log: { bitDepth: 'hdr-10-bit', colorSpace: 'apple-log', colorRange: 'full' },
};

export function cameraConstraints(options: {
  fps: number;
  stabilization: boolean;
  dynamicRange: DynamicRangeId;
  /** The output whose resolution matters most (the video output). */
  resolutionBias: CameraOutput;
}): Constraint[] {
  const constraints: Constraint[] = [
    { resolutionBias: options.resolutionBias },
    { fps: options.fps },
    { videoStabilizationMode: options.stabilization ? 'auto' : 'off' },
  ];
  if (options.dynamicRange !== 'sdr') {
    constraints.push({ videoDynamicRange: DYNAMIC_RANGE[options.dynamicRange] });
  }
  return constraints;
}
