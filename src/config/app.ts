/**
 * Product name and identifiers. The values live in app.json (next to this file)
 * so that both app.config.ts (loaded by Node) and the app read ONE source.
 * To rename the app, edit src/config/app.json only.
 */
import raw from './app.json';

export interface AppConfig {
  /** Display name, also used for the gallery album. */
  readonly name: string;
  readonly slug: string;
  readonly scheme: string;
  readonly androidPackage: string;
  readonly iosBundleId: string;
  /** Album created in the gallery for exported videos. */
  readonly galleryAlbumName: string;
  /** SQLite database file name. */
  readonly databaseName: string;
  /** Expo project id from `eas init`; empty until the project is linked. */
  readonly easProjectId: string;
}

export const APP_CONFIG: AppConfig = Object.freeze({ ...raw });
