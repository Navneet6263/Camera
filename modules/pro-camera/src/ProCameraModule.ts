import { requireOptionalNativeModule } from 'expo';

import type { ProCameraModuleApi } from './ProCamera.types';

/** Null where the module does not exist (iOS, or an APK built before it was added). */
export const ProCameraModule = requireOptionalNativeModule<ProCameraModuleApi>('ProCamera');
