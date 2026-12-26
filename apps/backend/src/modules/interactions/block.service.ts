import mongoose from 'mongoose';
import { BlockedUserItem, PaginatedResponse } from '@vyonex/shared-types';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../common/errors/AppError';
import { ProfileModel } from '../profiles/profile.model';
import { UserModel } from '../users/user.model';
import { FollowModel } from './follow.model';
import { UserBlockModel } from './userBlock.model';

export const blockService = {
  async isBlockedEitherWay(userA: string, userB: string): Promise<boolean> {
    if (!mongoose.isValidObjectId(userA) || !mongoose.isValidObjectId(userB)) {
      return false;
    }
    const exists = await UserBlockModel.exists({
      $or: [
        { blockerId: userA, blockedId: userB },
        { blockerId: userB, blockedId: userA },
      ],
    });
    return Boolean(exists);
  },

  async hasUserBlockedViewer(blockerUserId: string, viewerUserId: string): Promise<boolean> {
    if (!mongoose.isValidObjectId(blockerUserId) || !mongoose.isValidObjectId(viewerUserId)) {
      return false;
    }
    return Boolean(
      await UserBlockModel.exists({ blockerId: blockerUserId, blockedId: viewerUserId }),
    );
  },

  async getBlockedUserIdsFor(userId?: string): Promise<string[]> {
    if (!userId || !mongoose.isValidObjectId(userId)) return [];
    const docs = await UserBlockModel.find({
      $or: [{ blockerId: userId }, { blockedId: userId }],
    })
      .select('blockerId blockedId')
      .lean();
    const ids = new Set<string>();
    for (const d of docs) {
      const b1 = d.blockerId.toString();
      const b2 = d.blockedId.toString();
      if (b1 !== userId) ids.add(b1);
      if (b2 !== userId) ids.add(b2);
    }
    return Array.from(ids);
  },

  async assertNotBlocked(userA: string, userB: string, message?: string): Promise<void> {
    if (userA === userB) return;
    const blocked = await this.isBlockedEitherWay(userA, userB);
    if (blocked) {
      throw new ForbiddenError(
        message ?? 'This interaction is unavailable because one user has blocked the other',
        'USER_BLOCKED',
      );
    }
  },

  async blockUser(
    blockerId: string,
    targetUserId: string,
    reason?: string,
  ): Promise<{ blocked: boolean; blockedUserId: string }> {
    if (blockerId === targetUserId) {
      throw new BadRequestError('You cannot block your own account', 'CANNOT_BLOCK_SELF');
    }
    const target = await UserModel.findById(targetUserId).select('_id').lean();
    if (!target) {
      throw new NotFoundError('User account not found', 'USER_NOT_FOUND');
    }

    await UserBlockModel.findOneAndUpdate(
      { blockerId, blockedId: targetUserId },
      {
        $setOnInsert: { blockerId, blockedId: targetUserId },
        ...(reason ? { $set: { reason: reason.trim().slice(0, 300) } } : {}),
      },
      { upsert: true, new: true },
    );

    // Sever follow relationships in both directions and sync counts
    const [removedAB, removedBA] = await Promise.all([
      FollowModel.findOneAndDelete({ followerId: blockerId, followingId: targetUserId }),
      FollowModel.findOneAndDelete({ followerId: targetUserId, followingId: blockerId }),
    ]);

    const updates: Array<Promise<unknown>> = [];
    if (removedAB) {
      updates.push(
        ProfileModel.updateOne(
          { userId: blockerId, followingCount: { $gt: 0 } },
          { $inc: { followingCount: -1 } },
        ),
        ProfileModel.updateOne(
          { userId: targetUserId, followersCount: { $gt: 0 } },
          { $inc: { followersCount: -1 } },
        ),
      );
    }
    if (removedBA) {
      updates.push(
        ProfileModel.updateOne(
          { userId: targetUserId, followingCount: { $gt: 0 } },
          { $inc: { followingCount: -1 } },
        ),
        ProfileModel.updateOne(
          { userId: blockerId, followersCount: { $gt: 0 } },
          { $inc: { followersCount: -1 } },
        ),
      );
    }
    if (updates.length > 0) {
      await Promise.all(updates);
    }

    return { blocked: true, blockedUserId: targetUserId };
  },

  async unblockUser(
    blockerId: string,
    targetUserId: string,
  ): Promise<{ blocked: boolean; blockedUserId: string }> {
    await UserBlockModel.deleteOne({ blockerId, blockedId: targetUserId });
    return { blocked: false, blockedUserId: targetUserId };
  },

  async listBlockedUsers(
    blockerId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<BlockedUserItem>> {
    const skip = (page - 1) * limit;
    const [blocks, total] = await Promise.all([
      UserBlockModel.find({ blockerId }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      UserBlockModel.countDocuments({ blockerId }),
    ]);
    const blockedIds = blocks.map((b) => b.blockedId);
    const [users, profiles] =
      blockedIds.length > 0
        ? await Promise.all([
            UserModel.find({ _id: { $in: blockedIds } })
              .select('fullName avatarUrl activeRole')
              .lean(),
            ProfileModel.find({ userId: { $in: blockedIds } })
              .select('userId username')
              .lean(),
          ])
        : [[], []];

    const userMap = new Map(users.map((u) => [u._id.toString(), u]));
    const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));

    const items: BlockedUserItem[] = blocks.map((b) => {
      const uid = b.blockedId.toString();
      const u = userMap.get(uid);
      const p = profileMap.get(uid);
      return {
        userId: uid,
        fullName: u?.fullName ?? 'VYONEX User',
        username: p?.username ?? uid.slice(-8),
        avatarUrl: u?.avatarUrl,
        reason: b.reason,
        blockedAt: b.createdAt.toISOString(),
      };
    });

    return {
      items,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },
};
