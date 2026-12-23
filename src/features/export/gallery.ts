import { Album, Asset, requestPermissionsAsync } from 'expo-media-library';

import { APP_CONFIG } from '@/config/app';

/** Copies an export into the phone's gallery, in the app's album. Returns the asset id. */
export async function saveToGallery(fileUri: string): Promise<string> {
  const permission = await requestPermissionsAsync(true, ['video']);
  if (!permission.granted) throw new Error('Gallery permission denied');
  const name = APP_CONFIG.galleryAlbumName;
  const album = await Album.get(name);
  const asset = await Asset.create(fileUri, album ?? undefined);
  if (!album) await Album.create(name, [asset], false);
  return asset.id;
}
