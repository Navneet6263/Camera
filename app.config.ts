import type { ConfigContext, ExpoConfig } from 'expo/config';

import APP_CONFIG from './src/config/app.json';

const CAMERA_TEXT = `${APP_CONFIG.name} needs the camera to record your videos.`;
const MIC_TEXT = `${APP_CONFIG.name} needs the microphone to record audio with your videos.`;
const SAVE_TEXT = `${APP_CONFIG.name} saves exported videos to your gallery.`;
const PHOTOS_TEXT = `${APP_CONFIG.name} reads videos you choose to re-export them.`;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: APP_CONFIG.name,
  slug: APP_CONFIG.slug,
  scheme: APP_CONFIG.scheme,
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  ios: {
    bundleIdentifier: APP_CONFIG.iosBundleId,
    supportsTablet: true,
    infoPlist: {
      NSCameraUsageDescription: CAMERA_TEXT,
      NSMicrophoneUsageDescription: MIC_TEXT,
    },
  },
  android: {
    package: APP_CONFIG.androidPackage,
    adaptiveIcon: {
      backgroundColor: '#000000',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    // Only what Phase 0/1 needs. Each later phase adds its own permissions with a reason.
    permissions: ['android.permission.CAMERA', 'android.permission.RECORD_AUDIO'],
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    ['expo-router', { root: './src/app' }],
    'expo-sqlite',
    'expo-localization',
    [
      'expo-media-library',
      {
        photosPermission: PHOTOS_TEXT,
        savePhotosPermission: SAVE_TEXT,
        isAccessMediaLocationEnabled: false,
        granularPermissions: ['video'],
      },
    ],
  ],
  extra: APP_CONFIG.easProjectId ? { eas: { projectId: APP_CONFIG.easProjectId } } : {},
  experiments: {
    typedRoutes: true,
  },
});
