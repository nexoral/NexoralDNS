import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CacheKeys } from 'nexoraldns-shared';

const { containerMock } = vi.hoisted(() => ({
  containerMock: { get: vi.fn() },
}));
vi.mock('@server/source/container/appContainer', () => ({ default: containerMock }));

import CacheService from '@server/source/Services/settings/Cache.service';
import PermissionGuard from '@server/source/Middlewares/permissionGuard.middleware';
import SettingsRouter from '@server/source/Router/Settings/settings.route';
import { createFakeReply } from '../../_testUtils/fakeReply';
import { createFakeRequest } from '../../_testUtils/fakeRequest';
import type { authGuardFastifyRequest } from '@server/source/Middlewares/authGuard.middleware';
import type { FastifyInstance } from 'fastify';

function setupRedis() {
  const redisCacheService = {
    exists: vi.fn(),
    delete: vi.fn(),
    invalidate: vi.fn(),
  };
  containerMock.get.mockImplementation((key: string) => {
    if (key === 'RedisCacheService') return redisCacheService;
    throw new Error(`unexpected key ${key}`);
  });
  return redisCacheService;
}

beforeEach(() => vi.clearAllMocks());

describe('CacheService.deleteSpecificDNSCache', () => {
  it('rejects keys outside the Domain_DNS_Record prefix without calling Redis', async () => {
    const redis = setupRedis();
    const fake = createFakeReply();

    await new CacheService().deleteSpecificDNSCache('session:secret-token', fake.reply);

    expect(fake.statusCode).toBe(400);
    expect(redis.exists).not.toHaveBeenCalled();
    expect(redis.delete).not.toHaveBeenCalled();
  });

  it('rejects keys containing wildcard * without calling Redis', async () => {
    const redis = setupRedis();
    const fake = createFakeReply();

    await new CacheService().deleteSpecificDNSCache(`${CacheKeys.Domain_DNS_Record}*`, fake.reply);

    expect(fake.statusCode).toBe(400);
    expect(redis.exists).not.toHaveBeenCalled();
    expect(redis.delete).not.toHaveBeenCalled();
  });

  it('deletes a valid Domain_DNS_Record key', async () => {
    const redis = setupRedis();
    redis.exists.mockResolvedValue(true);
    redis.delete.mockResolvedValue(true);
    const fake = createFakeReply();

    await new CacheService().deleteSpecificDNSCache(`${CacheKeys.Domain_DNS_Record}example.com:A`, fake.reply);

    expect(redis.exists).toHaveBeenCalledWith(`${CacheKeys.Domain_DNS_Record}example.com:A`);
    expect(redis.delete).toHaveBeenCalledWith(`${CacheKeys.Domain_DNS_Record}example.com:A`);
    expect(fake.statusCode).toBe(202);
  });
});

describe('SettingsRouter cache deletion permissions', () => {
  it('attaches PermissionGuard (4, 8) to both cache deletion routes and blocks guests while allowing permission 8', async () => {
    const registered: Record<string, { preHandler: Array<(req: authGuardFastifyRequest, reply: typeof fakeReply) => Promise<void>> }> = {};
    const fakeReply = createFakeReply().reply;
    const fakeFastify = {
      get: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
      delete: vi.fn((path: string, opts: { preHandler: Array<(req: authGuardFastifyRequest, reply: typeof fakeReply) => Promise<void>> }) => {
        registered[path] = opts;
      }),
    } as unknown as FastifyInstance;

    await SettingsRouter(fakeFastify, {});

    for (const routePath of ['/delete-all-dns-cache', '/delete-specific-cache-key']) {
      const preHandlers = registered[routePath]?.preHandler;
      expect(preHandlers).toHaveLength(2);
      const permMiddleware = preHandlers[1];

      // Guest (permission 3 only) -> 403 Forbidden
      const guestReq = createFakeRequest({ user: { permissionCodes: [3] } }) as unknown as authGuardFastifyRequest;
      const guestReply = createFakeReply();
      await permMiddleware(guestReq, guestReply.reply);
      expect(guestReply.statusCode).toBe(403);

      // User with permission 8 (Configure Settings) -> allowed
      const adminReq = createFakeRequest({ user: { permissionCodes: [8] } }) as unknown as authGuardFastifyRequest;
      const adminReply = createFakeReply();
      await permMiddleware(adminReq, adminReply.reply);
      expect(adminReply.sent).toBe(false);
    }

    expect(PermissionGuard.canAccess).toBeTypeOf('function');
  });
});
