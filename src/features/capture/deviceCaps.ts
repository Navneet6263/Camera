/**
 * What the current camera can do, read from VisionCamera's CameraDevice.
 * The UI shows a control only when the device reports support for it.
 */
import { Platform } from 'react-native';
import type { CameraDevice } from 'react-native-vision-camera';

import {
  availableDynamicRanges,
  availableFps,
  availableResolutions,
  type DynamicRangeId,
  type LensDeviceInfo,
  type ResolutionId,
} from '@/core';

export interface DeviceCaps {
  lens: LensDeviceInfo;
  resolutions: ResolutionId[];
  fps: number[];
  dynamicRanges: DynamicRangeId[];
  stabilization: boolean;
  torch: boolean;
  exposureBias: { min: number; max: number } | null;
  /** AE/AF/AWB lock at a point (focusTo with adaptiveness 'locked'). */
  meteringLock: boolean;
  /**
   * Manual ISO / shutter. VisionCamera 5.2 implements setExposureLocked on iOS
   * only; its Android controller throws "not yet supported on Android".
   */
  manualExposure: boolean;
}

export function lensInfo(device: CameraDevice): LensDeviceInfo {
  const physical = device.physicalDevices.map((d) => d.type as string);
  return {
    minZoom: device.minZoom,
    maxZoom: device.maxZoom,
    zoomLensSwitchFactors: device.zoomLensSwitchFactors,
    physicalLenses: physical.length > 0 ? physical : [device.type],
  };
}

export function readDeviceCaps(device: CameraDevice): DeviceCaps {
  return {
    lens: lensInfo(device),
    resolutions: availableResolutions(device.getSupportedResolutions('video')),
    fps: availableFps(device.supportedFPSRanges),
    dynamicRanges: availableDynamicRanges(device.supportedVideoDynamicRanges),
    stabilization:
      device.supportsVideoStabilizationMode('standard') ||
      device.supportsVideoStabilizationMode('cinematic'),
    torch: device.hasTorch,
    exposureBias: device.supportsExposureBias
      ? { min: device.minExposureBias, max: device.maxExposureBias }
      : null,
    meteringLock: device.supportsFocusMetering || device.supportsExposureMetering,
    manualExposure: Platform.OS === 'ios' && device.supportsExposureLocking,
  };
}
