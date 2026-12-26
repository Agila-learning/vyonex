import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { upsertProfessionalProfileSchema } from '@vyonex/validation';

describe('Stage 7 User Mobile API & Privacy/Social/Upload Contracts', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('wires DPDP privacy policies, consent, data export, deletion, user blocking, follow lists, and chunked video upload endpoints', async () => {
    const calls: Array<{ url: string; method: string; body?: unknown }> = [];
    const tokenStorage = new MemoryTokenStorage();
    await tokenStorage.setTokens({
      accessToken: 'user-jwt',
      refreshToken: 'user-refresh',
      expiresIn: '15m',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        calls.push({
          url: String(input),
          method: init?.method ?? 'GET',
          body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        });
        return new Response(
          JSON.stringify({
            success: true,
            message: 'OK',
            data: {},
            timestamp: new Date().toISOString(),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const api = new VyonexApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      tokenStorage,
    });

    await api.users.getPolicies();
    await api.users.acceptConsent('2026-12-v1');
    await api.users.exportMyData();
    await api.users.deleteMyAccount('Switching platform');

    await api.social.block('507f1f77bcf86cd799439011', 'Spam');
    await api.social.getBlockedUsers(1, 20);
    await api.social.unblock('507f1f77bcf86cd799439011');
    await api.social.getFollowers('507f1f77bcf86cd799439011', 2, 15);
    await api.social.getFollowing('507f1f77bcf86cd799439011', 1, 15);

    await api.videos.initChunkUpload('507f1f77bcf86cd799439012', {
      originalName: 'pitch.mp4',
      mimeType: 'video/mp4',
      totalSizeBytes: 12000,
      chunkSizeBytes: 4000,
    });
    const partFd = new FormData();
    partFd.append('chunk', new Blob(['hello']), 'part-0.bin');
    await api.videos.uploadChunkPart('sess-1', 0, partFd, 'abc123');
    await api.videos.completeChunkUpload('sess-1', {
      submitForReview: true,
      trimStartSeconds: 1,
      trimEndSeconds: 20,
    });
    await api.videos.abortChunkUpload('sess-1');

    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET http://localhost:5000/api/v1/users/policies',
      'POST http://localhost:5000/api/v1/users/me/consent',
      'GET http://localhost:5000/api/v1/users/me/export',
      'POST http://localhost:5000/api/v1/users/me/delete-account',
      'POST http://localhost:5000/api/v1/users/507f1f77bcf86cd799439011/block',
      'GET http://localhost:5000/api/v1/users/me/blocked?page=1&limit=20',
      'DELETE http://localhost:5000/api/v1/users/507f1f77bcf86cd799439011/block',
      'GET http://localhost:5000/api/v1/users/507f1f77bcf86cd799439011/followers?page=2&limit=15',
      'GET http://localhost:5000/api/v1/users/507f1f77bcf86cd799439011/following?page=1&limit=15',
      'POST http://localhost:5000/api/v1/videos/507f1f77bcf86cd799439012/upload-chunks/init',
      'POST http://localhost:5000/api/v1/videos/upload-chunks/sess-1/part?chunkIndex=0&sha256=abc123',
      'POST http://localhost:5000/api/v1/videos/upload-chunks/sess-1/complete',
      'DELETE http://localhost:5000/api/v1/videos/upload-chunks/sess-1',
    ]);
  });

  it('rejects javascript: and data: social links client-side via shared validation schema', () => {
    const res = upsertProfessionalProfileSchema.safeParse({
      socialLinks: { linkedin: 'javascript:alert(1)' },
    });
    expect(res.success).toBe(false);
  });
});
