/**
 * Camera errors arrive as raw native messages, often with a Java stack trace.
 * This turns them into one readable line, or null when there is nothing to tell.
 */

/**
 * CameraX rejects torch / exposure / zoom changes sent while the session is still
 * starting or stopping ("Camera is not active"). The camera keeps working and the
 * next change applies, so the user should not see it.
 */
const TRANSIENT = [/camera is not active/i, /camera is closed/i];

export function cameraErrorText(raw: string): string | null {
  if (TRANSIENT.some((r) => r.test(raw))) return null;
  const first = raw
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !l.startsWith('at '));
  return first ?? null;
}
