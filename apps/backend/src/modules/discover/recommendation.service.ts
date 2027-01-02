import mongoose from 'mongoose';
import {
  RecommendationDismissTarget,
  RecommendationOverviewResponse,
  RecommendationSection,
  RecommendationSectionPage,
} from '@vyonex/shared-types';
import { UserVideoHistoryModel } from '../analytics/userVideoHistory.model';
import { blockService } from '../interactions/block.service';
import { FollowModel } from '../interactions/follow.model';
import { JobApplicationModel, JobPostingModel } from '../jobs/job.model';
import { hydrateJobPostings } from '../jobs/job.service';
import { UserPresenceModel } from '../messaging/models/userPresence.model';
import { ConnectionModel } from '../network/connection.model';
import { hydrateNetworkUsers } from '../network/network.service';
import { FeedPostModel } from '../posts/feedPost.model';
import { hydrateFeedPosts } from '../posts/feedPost.service';
import { ProfileModel } from '../profiles/profile.model';
import { projectService } from '../projects/services/project.service';
import { UserModel } from '../users/user.model';
import { VideoModel } from '../videos/video.model';
import { hydrateVideoItems } from '../videos/video.service';
import { RecommendationFeedbackModel } from './recommendationFeedback.model';

interface RecommendationCursorPayload {
  seenIds: string[];
  page?: number;
}

function encodeRecommendationCursor(payload: RecommendationCursorPayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function decodeRecommendationCursor(cursor?: string): RecommendationCursorPayload {
  if (!cursor) return { seenIds: [] };
  try {
    const parsed = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as RecommendationCursorPayload;
    return {
      seenIds: Array.isArray(parsed.seenIds)
        ? parsed.seenIds.filter((id) => mongoose.isValidObjectId(id)).slice(0, 200)
        : [],
      page: typeof parsed.page === 'number' && parsed.page >= 1 ? parsed.page : undefined,
    };
  } catch {
    return { seenIds: [] };
  }
}

async function loadRecommendationContext(viewerUserId: string) {
  const recentHistoryCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [
    viewer,
    blockedIds,
    viewerConns,
    viewerFollows,
    dismissals,
    appliedJobIds,
    recentHistoryVideoIds,
  ] = await Promise.all([
    UserModel.findById(viewerUserId)
      .select('skills interests industry location activeRole roles preferredLanguage')
      .lean(),
    blockService.getBlockedUserIdsFor(viewerUserId),
    ConnectionModel.find({
      $or: [{ userAId: viewerUserId }, { userBId: viewerUserId }],
    })
      .select('userAId userBId')
      .lean(),
    FollowModel.find({ followerId: viewerUserId }).distinct('followingId'),
    RecommendationFeedbackModel.find({
      userId: viewerUserId,
      expiresAt: { $gt: new Date() },
    })
      .select('targetType targetId')
      .lean(),
    JobApplicationModel.find({ applicantId: viewerUserId }).distinct('jobId'),
    UserVideoHistoryModel.find({
      userId: viewerUserId,
      lastShownAt: { $gte: recentHistoryCutoff },
    })
      .limit(200)
      .distinct('videoId'),
  ]);

  const dismissedByType: Record<RecommendationDismissTarget, Set<string>> = {
    PROFILE: new Set(),
    JOB: new Set(),
    PROJECT: new Set(),
    VIDEO: new Set(),
    POST: new Set(),
  };
  for (const d of dismissals) {
    dismissedByType[d.targetType]?.add(d.targetId.toString());
  }

  const connectedIds = new Set(
    viewerConns.map((c) =>
      c.userAId.toString() === viewerUserId ? c.userBId.toString() : c.userAId.toString(),
    ),
  );
  const blockedIdStrs = new Set(blockedIds.map((id) => id.toString()));

  return {
    viewer,
    blockedIds,
    blockedIdStrs,
    connectedIds,
    followedSet: new Set(viewerFollows.map((id) => id.toString())),
    skillsLower: (viewer?.skills ?? []).map((s) => s.toLowerCase()),
    interestsLower: (viewer?.interests ?? []).map((i) => i.toLowerCase()),
    viewerStateLower: viewer?.location?.state?.toLowerCase(),
    viewerIndustryLower: viewer?.industry?.toLowerCase(),
    viewerRoles: new Set(viewer?.roles ?? []),
    dismissedByType,
    appliedJobIdStrs: new Set(appliedJobIds.map((id) => id.toString())),
    recentHistoryVideoIds: recentHistoryVideoIds as mongoose.Types.ObjectId[],
  };
}

export const recommendationService = {
  async dismiss(
    viewerUserId: string,
    targetType: RecommendationDismissTarget,
    targetId: string,
  ): Promise<{ dismissed: boolean }> {
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await RecommendationFeedbackModel.updateOne(
      { userId: viewerUserId, targetType, targetId },
      { $set: { action: 'DISMISSED', expiresAt } },
      { upsert: true },
    );
    return { dismissed: true };
  },

  async getSection(
    viewerUserId: string,
    section: RecommendationSection,
    cursor?: string,
    limit = 10,
  ): Promise<RecommendationSectionPage> {
    const safeLimit = Math.min(25, Math.max(1, limit));
    const parsedCursor = decodeRecommendationCursor(cursor);
    const seenSet = new Set(parsedCursor.seenIds);
    const ctx = await loadRecommendationContext(viewerUserId);

    if (section === 'professionals') {
      const excludeUserIds = Array.from(
        new Set<string>([
          viewerUserId,
          ...ctx.blockedIdStrs,
          ...ctx.connectedIds,
          ...ctx.dismissedByType.PROFILE,
          ...seenSet,
        ]),
      );

      const candidateUsers = await UserModel.find({
        _id: { $nin: excludeUserIds },
        status: 'ACTIVE',
        roles: { $ne: 'SUPER_ADMIN' },
        deletionRequestedAt: { $exists: false },
        privacyAnonymizedAt: { $exists: false },
      })
        .sort({ isVerified: -1, createdAt: -1 })
        .limit(safeLimit * 6)
        .lean();

      const candIds = candidateUsers.map((u) => u._id);
      const [candProfiles, candPresences] = await Promise.all([
        ProfileModel.find({ userId: { $in: candIds } })
          .select('userId privacy openToWork')
          .lean(),
        UserPresenceModel.find({ userId: { $in: candIds } })
          .select('userId availability showOnlineStatus')
          .lean(),
      ]);
      const profMap = new Map(candProfiles.map((p) => [p.userId.toString(), p]));
      const presMap = new Map(candPresences.map((p) => [p.userId.toString(), p]));

      const visibleCandidates = candidateUsers.filter((u) => {
        const uid = u._id.toString();
        if (seenSet.has(uid)) return false;
        const vis = profMap.get(uid)?.privacy?.profileVisibility ?? 'PUBLIC';
        return vis !== 'PRIVATE';
      });

      const scored = visibleCandidates
        .map((u) => {
          const uid = u._id.toString();
          const prof = profMap.get(uid);
          const pres = presMap.get(uid);
          let score = u.isVerified ? 15 : 0;
          if (ctx.viewerIndustryLower && u.industry?.toLowerCase() === ctx.viewerIndustryLower) {
            score += 20;
          }
          if (
            ctx.viewerStateLower &&
            u.location?.state?.toLowerCase() === ctx.viewerStateLower
          ) {
            score += 12;
          }
          const uSkills = (u.skills ?? []).map((s) => s.toLowerCase());
          const skillHits = uSkills.filter(
            (s) => ctx.skillsLower.includes(s) || ctx.interestsLower.includes(s),
          ).length;
          score += Math.min(24, skillHits * 8);
          if (prof?.openToWork) score += 6;
          if (
            prof?.privacy?.showAvailability !== false &&
            pres?.showOnlineStatus !== false &&
            pres?.availability === 'AVAILABLE'
          ) {
            score += 6;
          }
          if (u.roles?.some((r) => ctx.viewerRoles.has(r))) score += 5;
          return { uid, score };
        })
        .sort((a, b) => b.score - a.score || b.uid.localeCompare(a.uid));

      const picked = scored.slice(0, safeLimit);
      const items = await hydrateNetworkUsers(
        picked.map((x) => x.uid),
        viewerUserId,
      );
      const nextSeen = Array.from(new Set([...seenSet, ...items.map((i) => i.userId)]));
      const hasMore = scored.length > safeLimit && items.length > 0;
      return {
        section,
        items,
        hasMore,
        nextCursor: hasMore ? encodeRecommendationCursor({ seenIds: nextSeen }) : null,
      };
    }

    if (section === 'jobs') {
      const excludeJobs = Array.from(
        new Set([...ctx.dismissedByType.JOB, ...ctx.appliedJobIdStrs, ...seenSet]),
      );
      const jobDocs = await JobPostingModel.find({
        status: 'OPEN',
        posterId: { $nin: [...ctx.blockedIds, viewerUserId] },
        ...(excludeJobs.length > 0 ? { _id: { $nin: excludeJobs } } : {}),
        $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }],
      })
        .sort({ createdAt: -1 })
        .limit(safeLimit * 4);

      const scoredJobs = jobDocs
        .map((j) => {
          let score = 0;
          const reqSkills = (j.requiredSkills ?? []).map((s) => s.toLowerCase());
          score +=
            reqSkills.filter(
              (s) => ctx.skillsLower.includes(s) || ctx.interestsLower.includes(s),
            ).length * 10;
          if (
            ctx.viewerStateLower &&
            j.location?.state?.toLowerCase() === ctx.viewerStateLower
          ) {
            score += 8;
          }
          if (j.workMode === 'REMOTE') score += 4;
          if (ctx.viewerRoles.has('FREELANCER') && j.employmentType === 'FREELANCE_RETAINER') {
            score += 8;
          }
          return { doc: j, score, id: j._id.toString() };
        })
        .sort((a, b) => b.score - a.score || b.id.localeCompare(a.id));

      const pageDocs = scoredJobs.slice(0, safeLimit).map((x) => x.doc);
      const items = await hydrateJobPostings(pageDocs, viewerUserId);
      const nextSeen = Array.from(new Set([...seenSet, ...items.map((i) => i.id)]));
      const hasMore = scoredJobs.length > safeLimit;
      return {
        section,
        items,
        hasMore,
        nextCursor: hasMore ? encodeRecommendationCursor({ seenIds: nextSeen }) : null,
      };
    }

    if (section === 'projects') {
      const pageNum = parsedCursor.page ?? 1;
      const projectPage = await projectService.discoverProjects(
        { section: 'recommended', page: pageNum, limit: safeLimit * 2 },
        viewerUserId,
      );
      const filtered = projectPage.items.filter(
        (p) =>
          !seenSet.has(p.id) &&
          !ctx.dismissedByType.PROJECT.has(p.id) &&
          !ctx.blockedIdStrs.has(p.ownerId),
      );
      const items = filtered.slice(0, safeLimit);
      const nextSeen = Array.from(new Set([...seenSet, ...items.map((i) => i.id)]));
      const hasMore =
        filtered.length > safeLimit || pageNum < projectPage.pagination.totalPages;
      return {
        section,
        items,
        hasMore,
        nextCursor: hasMore
          ? encodeRecommendationCursor({ seenIds: nextSeen, page: pageNum + 1 })
          : null,
      };
    }

    if (section === 'business_ideas' || section === 'reels') {
      const excludeVideoIds = Array.from(
        new Set([
          ...Array.from(ctx.dismissedByType.VIDEO),
          ...ctx.recentHistoryVideoIds.map((id) => id.toString()),
          ...seenSet,
        ]),
      );
      const baseFilter: Record<string, unknown> = {
        status: 'PUBLISHED',
        ...(section === 'business_ideas'
          ? {
              category: {
                $in: [
                  'Startup Ideas',
                  'Business Opportunities',
                  'Product Innovation',
                  'IT Projects',
                ],
              },
            }
          : {}),
        ...(ctx.blockedIds.length > 0 ? { creatorId: { $nin: ctx.blockedIds } } : {}),
        ...(excludeVideoIds.length > 0 ? { _id: { $nin: excludeVideoIds } } : {}),
      };
      const videoDocs = await VideoModel.find(baseFilter)
        .sort({ viewsCount: -1, publishedAt: -1, _id: -1 })
        .limit(safeLimit + 1);
      const hasMore = videoDocs.length > safeLimit;
      const items = await hydrateVideoItems(videoDocs.slice(0, safeLimit), viewerUserId);
      const nextSeen = Array.from(new Set([...seenSet, ...items.map((i) => i.id)]));
      return {
        section,
        items,
        hasMore,
        nextCursor: hasMore ? encodeRecommendationCursor({ seenIds: nextSeen }) : null,
      };
    }

    // 'posts'
    const excludePostIds = Array.from(new Set([...ctx.dismissedByType.POST, ...seenSet]));
    const networkBoostSet = new Set([
      ...ctx.connectedIds,
      ...ctx.followedSet,
    ]);
    const postDocs = await FeedPostModel.find({
      status: 'PUBLISHED',
      ...(ctx.blockedIds.length > 0 ? { authorId: { $nin: ctx.blockedIds } } : {}),
      ...(excludePostIds.length > 0 ? { _id: { $nin: excludePostIds } } : {}),
    })
      .sort({ createdAt: -1 })
      .limit(safeLimit * 4);

    const scoredPosts = postDocs
      .map((p) => {
        let score = (p.likesCount ?? 0) * 2 + (p.commentsCount ?? 0) * 3;
        if (networkBoostSet.has(p.authorId.toString())) score += 20;
        const postTags = (p.hashtags ?? []).map((h) => h.toLowerCase());
        score +=
          postTags.filter(
            (t) => ctx.skillsLower.includes(t) || ctx.interestsLower.includes(t),
          ).length * 6;
        return { doc: p, score, id: p._id.toString() };
      })
      .sort((a, b) => b.score - a.score || b.id.localeCompare(a.id));

    const items = await hydrateFeedPosts(
      scoredPosts.slice(0, safeLimit).map((x) => x.doc),
      viewerUserId,
    );
    const nextSeen = Array.from(new Set([...seenSet, ...items.map((i) => i.id)]));
    const hasMore = scoredPosts.length > safeLimit;
    return {
      section: 'posts',
      items,
      hasMore,
      nextCursor: hasMore ? encodeRecommendationCursor({ seenIds: nextSeen }) : null,
    };
  },

  async getOverview(viewerUserId: string, limit = 8): Promise<RecommendationOverviewResponse> {
    const safeLimit = Math.min(20, Math.max(1, limit));
    const [profPage, jobPage, projPage, ideaPage, postPage] = await Promise.all([
      this.getSection(viewerUserId, 'professionals', undefined, safeLimit),
      this.getSection(viewerUserId, 'jobs', undefined, safeLimit),
      this.getSection(viewerUserId, 'projects', undefined, safeLimit),
      this.getSection(viewerUserId, 'business_ideas', undefined, safeLimit),
      this.getSection(viewerUserId, 'posts', undefined, safeLimit),
    ]);

    return {
      profiles: profPage.items as RecommendationOverviewResponse['profiles'],
      jobs: jobPage.items as RecommendationOverviewResponse['jobs'],
      projects: projPage.items as RecommendationOverviewResponse['projects'],
      businessIdeas: ideaPage.items as RecommendationOverviewResponse['businessIdeas'],
      posts: postPage.items as RecommendationOverviewResponse['posts'],
    };
  },
};
