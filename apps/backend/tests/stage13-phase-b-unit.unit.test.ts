import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { UserVideoHistoryModel } from '../src/modules/analytics/userVideoHistory.model';
import { scoreVideoForRecommendation } from '../src/modules/videos/videoRecommendation.service';

describe('Stage 13 Phase B: Reels Feed Architecture & Recommendation Scoring (Unit)', () => {
  it('NEW-04: configures snapped Reels viewport, active video gating, mute persistence, subtitle reset, and preserves card mode', () => {
    const homeSource = fs.readFileSync(
      path.resolve(process.cwd(), '../user-mobile/src/screens/HomeScreen.tsx'),
      'utf8',
    );
    const cardSource = fs.readFileSync(
      path.resolve(process.cwd(), '../user-mobile/src/components/VideoFeedCard.tsx'),
      'utf8',
    );

    // HomeScreen Reels snapping & focus/background lifecycle
    expect(homeSource).toContain('pagingEnabled={reelViewportHeight > 0}');
    expect(homeSource).toContain('snapToInterval={reelViewportHeight > 0 ? reelViewportHeight : undefined}');
    expect(homeSource).toContain('decelerationRate="fast"');
    expect(homeSource).toContain('disableIntervalMomentum');
    expect(homeSource).toContain('itemVisiblePercentThreshold: 80');
    expect(homeSource).toContain('mode="reel"');
    expect(homeSource).toContain('isMuted={feedMuted}');
    expect(homeSource).toMatch(
      /isActive=\{\s*isScreenFocused\s*&&\s*isAppActive\s*&&\s*!storyViewerOpen\s*&&\s*!drawerOpen\s*&&\s*item\.id === activeVideoId/,
    );

    // VideoFeedCard preserves card mode default, resets subtitle/dubbed state on video.id change, and positions overlays
    expect(cardSource).toContain("mode = 'card'");
    expect(cardSource).toContain('setActiveSubLang(\'OFF\')');
    expect(cardSource).toContain('userOverrodeLangRef.current = false');
    expect(cardSource).toContain('shouldPlay={isActive && !pausedByUser && !fullScreenOpen}');
    expect(cardSource).toContain('shouldPlay={isActive && fullScreenOpen}');
  });

  it('NEW-06: defines UserVideoHistoryModel unique and cooldown/TTL indexes cleanly', () => {
    const indexes = UserVideoHistoryModel.schema.indexes();
    expect(indexes.some(([spec, opts]) => spec.userId === 1 && spec.videoId === 1 && opts?.unique)).toBe(
      true,
    );
    expect(
      indexes.some(
        ([spec]) => spec.userId === 1 && spec.cooldownUntil === 1 && spec.lastShownAt === -1,
      ),
    ).toBe(true);
    expect(
      indexes.some(([spec, opts]) => spec.lastShownAt === 1 && (opts?.expireAfterSeconds ?? 0) > 0),
    ).toBe(true);
  });

  it('NEW-06: ranks fresh unseen relevant videos above older expired-history items deterministically', () => {
    const now = new Date('2026-12-28T12:00:00.000Z');
    const freshMatchedScore = scoreVideoForRecommendation({
      video: {
        _id: '65f001122334455667788901' as unknown as Parameters<typeof scoreVideoForRecommendation>[0]['video']['_id'],
        creatorId: '65f001122334455667788801' as unknown as Parameters<typeof scoreVideoForRecommendation>[0]['video']['creatorId'],
        title: 'AI SaaS Startup Pitch',
        description: 'SaaS pitch',
        category: 'Technology',
        hashtags: ['saas', 'ai'],
        originalLanguage: 'Tamil',
        viewsCount: 50,
        likesCount: 10,
        commentsCount: 3,
        sharesCount: 1,
        publishedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
        createdAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      },
      viewerUserId: 'viewer_1',
      hasExpiredHistory: false,
      ctx: {
        interestsLower: ['saas'],
        roles: ['FREELANCER'],
        preferredLanguage: 'Tamil',
        followedCreatorIds: new Set(['65f001122334455667788801']),
      },
      now,
    });

    const staleExpiredScore = scoreVideoForRecommendation({
      video: {
        _id: '65f001122334455667788902' as unknown as Parameters<typeof scoreVideoForRecommendation>[0]['video']['_id'],
        creatorId: '65f001122334455667788802' as unknown as Parameters<typeof scoreVideoForRecommendation>[0]['video']['creatorId'],
        title: 'Old Generic Clip',
        description: 'Old clip',
        category: 'Agriculture',
        hashtags: [],
        originalLanguage: 'English',
        viewsCount: 100,
        likesCount: 5,
        commentsCount: 0,
        sharesCount: 0,
        publishedAt: new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000),
        createdAt: new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000),
      },
      viewerUserId: 'viewer_1',
      hasExpiredHistory: true,
      ctx: {
        interestsLower: ['saas'],
        roles: ['FREELANCER'],
        preferredLanguage: 'Tamil',
        followedCreatorIds: new Set(),
      },
      now,
    });

    expect(freshMatchedScore).toBeGreaterThan(staleExpiredScore);
  });
});
