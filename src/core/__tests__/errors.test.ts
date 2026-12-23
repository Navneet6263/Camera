import { cameraErrorText } from '../capture/errors';

describe('cameraErrorText', () => {
  it('hides the harmless "not active" error CameraX sends while starting', () => {
    expect(cameraErrorText('v50: Camera is not active.\n  at ig1.a(r8-map:202)')).toBeNull();
    expect(cameraErrorText('Camera is closed')).toBeNull();
  });

  it('keeps only the first line, without the stack trace', () => {
    expect(cameraErrorText('  \nRecording failed: no space\n  at a.b(c:1)\n  at d.e(f:2)')).toBe(
      'Recording failed: no space',
    );
  });

  it('returns null when there is no message at all', () => {
    expect(cameraErrorText('')).toBeNull();
    expect(cameraErrorText('  at a.b(c:1)')).toBeNull();
  });
});
