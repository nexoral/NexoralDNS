import { describe, it, expect, vi, afterEach } from 'vitest';

describe('server/source/core/key', () => {
  async function reimportWith(env: Record<string, string | undefined>) {
    vi.resetModules();
    for (const [k, v] of Object.entries(env)) {
      if (v === undefined) {
        vi.stubEnv(k, '');
        delete process.env[k];
      } else {
        vi.stubEnv(k, v);
      }
    }
    return import('@server/source/core/key');
  }

  afterEach(() => {
    vi.resetModules();
  });

  describe('COOKIE_SECURE & AUTH_COOKIE_OPTIONS', () => {
    it('defaults secure to false for plain-HTTP LAN setups', async () => {
      const key = await reimportWith({ COOKIE_SECURE: undefined });
      expect(key.COOKIE_SECURE).toBe(false);
      expect(key.AUTH_COOKIE_OPTIONS).toEqual({
        httpOnly: true,
        secure: false,
        sameSite: 'lax',
        path: '/',
      });
    });

    it('sets secure to true when COOKIE_SECURE=true', async () => {
      const key = await reimportWith({ COOKIE_SECURE: 'true' });
      expect(key.COOKIE_SECURE).toBe(true);
      expect(key.AUTH_COOKIE_OPTIONS.secure).toBe(true);
    });
  });
});
