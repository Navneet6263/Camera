import { requireNativeView } from 'expo';
import type { ComponentType, Ref } from 'react';

import { ProCameraModule } from './ProCameraModule';
import type { ProCameraHandle, ProCameraViewProps } from './ProCamera.types';

type NativeProps = ProCameraViewProps & { ref?: Ref<ProCameraHandle> };

let NativeView: ComponentType<NativeProps> | null = null;

/** Camera2 preview with manual controls. Renders nothing where the module is missing. */
export function ProCameraView(props: NativeProps) {
  if (!ProCameraModule) return null;
  NativeView ??= requireNativeView<NativeProps>('ProCamera');
  return <NativeView {...props} />;
}
