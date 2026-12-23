import { NativeModule, requireNativeModule } from 'expo';

import type { VideoEngineApi, VideoEngineEvents } from './VideoEngine.types';

declare class VideoEngineModule extends NativeModule<VideoEngineEvents> implements VideoEngineApi {
  probe: VideoEngineApi['probe'];
  getEncoderCapabilities: VideoEngineApi['getEncoderCapabilities'];
  exportVariant: VideoEngineApi['exportVariant'];
  cancel: VideoEngineApi['cancel'];
  extractFrame: VideoEngineApi['extractFrame'];
  measureFrames: VideoEngineApi['measureFrames'];
  analyzeAudio: VideoEngineApi['analyzeAudio'];
  startExportService: VideoEngineApi['startExportService'];
  stopExportService: VideoEngineApi['stopExportService'];
  getThermalState: VideoEngineApi['getThermalState'];
}

/** Loads the native module; throws if the dev build does not include it. */
export default requireNativeModule<VideoEngineModule>('VideoEngine');
