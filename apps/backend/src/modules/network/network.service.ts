import mongoose from 'mongoose';
import {
  AvailabilityStatus,
  ConnectionRequestItem,
  ConnectionStatus,
  NetworkUserItem,
  PaginatedResponse,
  ProfileViewItem,
  ProfileViewsOverviewResponse,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import { blockService } from '../interactions/block.service';
import { FollowModel } from '../interactions/follow.model';
import { UserPresenceModel } from '../messaging/models/userPresence.model';
import { notificationService } from '../notifications/notification.service';
import { ProfileModel } from '../profiles/profile.model';
import { assertCanViewFollowList } from '../interactions/interaction.service';
import { profileService } from '../profiles/profile.service';
import { UserModel } from '../users/user.model';
import {
  buildConnectionPairKey,
  ConnectionModel,
  ConnectionRequestDocument,
  ConnectionRequestModel,
} from './connection.model';
import { ProfileViewModel } from './profileView.model';

function isActiveStatusNote(profile?: {
  statusMessage?: string;
  statusEmoji?: string;
  statusExpiresAt?: Date;
} | null): {
  statusMessage?: string;
  statusEmoji?: string;
} {
  if (!profile?.statusMessage) return {};
  if (profile.statusExpiresAt && profile.statusExpiresAt.getTime() <= Date.now()) {
    return {};
  }
  return {
    statusMessage: profile.statusMessage,
    ...(profile.statusEmoji ? { statusEmoji: profile.statusEmoji } : {}),
  };
}

function getEffectiveAvailability(
  presence: { availability?: AvailabilityStatus; showOnlineStatus?: boolean; dndUntil?: Date | null } | undefined,
): AvailabilityStatus | undefined {
  if (!presence) return undefined;
  if (presence.showOnlineStatus === false) return 'OFFLINE';
  if (
    presence.availability === 'DO_NOT_DISTURB' &&
    presence.dndUntil &&
    presence.dndUntil.getTime() <= Date.now()
  ) {
    return 'AVAILABLE';
  }
  return presence.availability;
}

export async function getRelationshipSummary(
  viewerUserId: string,
  peerUserId: string,
): Promise<{
  connectionStatus: ConnectionStatus;
  connectionRequestId?: string;
  isFollowing: boolean;
  isFollower: boolean;
  mutualConnectionsCount: number;
}> {
  const pairKey = buildConnectionPairKey(viewerUserId, peerUserId);
  const [conn, pendingReq, followingDoc, followerDoc, viewerConns, peerConns] = await Promise.all([
    ConnectionModel.findOne({ pairKey }).select('_id').lean(),
    ConnectionRequestModel.findOne({ pairKey, status: 'PENDING' })
      .select('_id senderId')
      .lean(),
    FollowModel.exists({ followerId: viewerUserId, followingId: peerUserId }),
    FollowModel.exists({ followerId: peerUserId, followingId: viewerUserId }),
    ConnectionModel.find({
      $or: [{ userAId: viewerUserId }, { userBId: viewerUserId }],
    })
      .select('userAId userBId')
      .lean(),
    ConnectionModel.find({
      $or: [{ userAId: peerUserId }, { userBId: peerUserId }],
    })
      .select('userAId userBId')
      .lean(),
  ]);

  let connectionStatus: ConnectionStatus = 'NONE';
  let connectionRequestId: string | undefined;
  if (conn) {
    connectionStatus = 'CONNECTED';
  } else if (pendingReq) {
    connectionStatus =
      pendingReq.senderId.toString() === viewerUserId ? 'PENDING_SENT' : 'PENDING_RECEIVED';
    connectionRequestId = pendingReq._id.toString();
  }

  const viewerSet = new Set(
    viewerConns.map((c) =>
      c.userAId.toString() === viewerUserId ? c.userBId.toString() : c.userAId.toString(),
    ),
  );
  let mutualConnectionsCount = 0;
  for (const c of peerConns) {
    const other = c.userAId.toString() === peerUserId ? c.userBId.toString() : c.userAId.toString();
    if (viewerSet.has(other)) mutualConnectionsCount += 1;
  }

  return {
    connectionStatus,
    ...(connectionRequestId ? { connectionRequestId } : {}),
    isFollowing: Boolean(followingDoc),
    isFollower: Boolean(followerDoc),
    mutualConnectionsCount,
  };
}

export async function hydrateNetworkUsers(
  userIds: string[],
  viewerUserId: string,
  extraMeta?: Map<string, { connectedAt?: Date }>,
): Promise<NetworkUserItem[]> {
  const uniqueIds = Array.from(new Set(userIds));
  if (uniqueIds.length === 0) return [];

  const pairKeys = uniqueIds.map((uid) => buildConnectionPairKey(viewerUserId, uid));

  const [users, profiles, presences, follows, conns, pendingReqs, viewerConns] = await Promise.all([
    UserModel.find({
      _id: { $in: uniqueIds },
      status: 'ACTIVE',
      deletionRequestedAt: { $exists: false },
      privacyAnonymizedAt: { $exists: false },
    }).lean(),
    ProfileModel.find({ userId: { $in: uniqueIds } }).lean(),
    UserPresenceModel.find({ userId: { $in: uniqueIds } }).lean(),
    FollowModel.find({ followerId: viewerUserId, followingId: { $in: uniqueIds } }).lean(),
    ConnectionModel.find({ pairKey: { $in: pairKeys } }).lean(),
    ConnectionRequestModel.find({ pairKey: { $in: pairKeys }, status: 'PENDING' }).lean(),
    ConnectionModel.find({
      $or: [{ userAId: viewerUserId }, { userBId: viewerUserId }],
    })
      .select('userAId userBId')
      .lean(),
  ]);

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const presenceMap = new Map(presences.map((p) => [p.userId.toString(), p]));
  const followingSet = new Set(follows.map((f) => f.followingId.toString()));
  const connPairSet = new Set(conns.map((c) => c.pairKey));
  const pendingMap = new Map(pendingReqs.map((r) => [r.pairKey, r]));

  const viewerFriends = new Set(
    viewerConns.map((c) =>
      c.userAId.toString() === viewerUserId ? c.userBId.toString() : c.userAId.toString(),
    ),
  );

  // Batch mutual connections lookup only when rendering lists
  const peerConns = await ConnectionModel.find({
    $or: [{ userAId: { $in: uniqueIds } }, { userBId: { $in: uniqueIds } }],
  })
    .select('userAId userBId')
    .lean();

  const peerFriendSets = new Map<string, Set<string>>();
  for (const c of peerConns) {
    const a = c.userAId.toString();
    const b = c.userBId.toString();
    if (!peerFriendSets.has(a)) peerFriendSets.set(a, new Set());
    if (!peerFriendSets.has(b)) peerFriendSets.set(b, new Set());
    peerFriendSets.get(a)!.add(b);
    peerFriendSets.get(b)!.add(a);
  }

  const out: NetworkUserItem[] = [];
  for (const uid of uniqueIds) {
    const u = userMap.get(uid);
    if (!u) continue;
    const prof = profileMap.get(uid);
    const pairKey = buildConnectionPairKey(viewerUserId, uid);
    const isConnected = connPairSet.has(pairKey);
    const pending = pendingMap.get(pairKey);

    let connectionStatus: ConnectionStatus = 'NONE';
    if (uid === viewerUserId) {
      connectionStatus = 'NONE';
    } else if (isConnected) {
      connectionStatus = 'CONNECTED';
    } else if (pending) {
      connectionStatus =
        pending.senderId.toString() === viewerUserId ? 'PENDING_SENT' : 'PENDING_RECEIVED';
    }

    let mutualConnectionsCount = 0;
    const pFriends = peerFriendSets.get(uid);
    if (pFriends) {
      for (const fid of pFriends) {
        if (fid !== uid && fid !== viewerUserId && viewerFriends.has(fid)) {
          mutualConnectionsCount += 1;
        }
      }
    }

    const isOwner = uid === viewerUserId;
    const isFollowing = followingSet.has(uid);
    const vis = prof?.privacy?.profileVisibility ?? 'PUBLIC';
    const privacyRestricted =
      !isOwner &&
      (vis === 'PRIVATE' ||
        (vis === 'FOLLOWERS_ONLY' && !isFollowing) ||
        (vis === 'CONNECTIONS_ONLY' && !isConnected));
    const showAvailability = !privacyRestricted && prof?.privacy?.showAvailability !== false;
    const note = showAvailability ? isActiveStatusNote(prof) : {};
    const meta = extraMeta?.get(uid);

    out.push({
      userId: uid,
      fullName: u.fullName,
      username: prof?.username ?? uid.slice(-8),
      avatarUrl: u.avatarUrl,
      ...(privacyRestricted
        ? {}
        : {
            headline: prof?.headline,
            businessName: u.businessName,
            industry: u.industry,
          }),
      activeRole: u.activeRole,
      roles: u.roles,
      isVerified: u.isVerified,
      openToWork: privacyRestricted ? false : Boolean(prof?.openToWork),
      ...(showAvailability ? { availability: getEffectiveAvailability(presenceMap.get(uid)) } : {}),
      ...note,
      followersCount: prof?.followersCount ?? 0,
      connectionsCount: prof?.connectionsCount ?? 0,
      isFollowing,
      isConnected,
      ...(privacyRestricted ? { privacyRestricted: true } : {}),
      connectionStatus,
      ...(pending ? { connectionRequestId: pending._id.toString() } : {}),
      mutualConnectionsCount,
      ...(meta?.connectedAt ? { connectedAt: meta.connectedAt.toISOString() } : {}),
    });
  }

  return out;
}

async function createConnectionFromRequest(
  reqDoc: ConnectionRequestDocument,
  senderId: string,
  recipientId: string,
): Promise<ConnectionRequestDocument> {
  const [userAId, userBId] = [senderId, recipientId].sort();
  const pairKey = buildConnectionPairKey(senderId, recipientId);

  const upsertRes = await ConnectionModel.updateOne(
    { pairKey },
    {
      $setOnInsert: {
        userAId,
        userBId,
        pairKey,
        originRequestId: reqDoc._id,
        connectedAt: new Date(),
      },
    },
    { upsert: true },
  );

  reqDoc.status = 'ACCEPTED';
  reqDoc.respondedAt = new Date();
  await reqDoc.save();

  if (upsertRes.upsertedCount > 0) {
    await ProfileModel.updateMany(
      { userId: { $in: [senderId, recipientId] } },
      { $inc: { connectionsCount: 1 } },
    );
  }

  return reqDoc;
}

export const networkService = {
  async sendConnectionRequest(
    senderId: string,
    recipientId: string,
    note?: string,
  ): Promise<ConnectionRequestItem> {
    if (senderId === recipientId) {
      throw new BadRequestError('Cannot send a connection request to yourself', 'INVALID_CONNECTION_TARGET');
    }

    const [sender, recipient] = await Promise.all([
      UserModel.findById(senderId),
      UserModel.findById(recipientId),
    ]);
    if (
      !sender ||
      !recipient ||
      recipient.status === 'BLOCKED' ||
      Boolean(recipient.deletionRequestedAt) ||
      Boolean(recipient.privacyAnonymizedAt)
    ) {
      throw new NotFoundError('Target user not found', 'USER_NOT_FOUND');
    }
    if (recipient.status !== 'ACTIVE') {
      throw new ForbiddenError('Cannot connect with an inactive account', 'USER_UNAVAILABLE');
    }

    await blockService.assertNotBlocked(
      senderId,
      recipientId,
      'Connection requests are blocked between these accounts',
    );

    const pairKey = buildConnectionPairKey(senderId, recipientId);
    const existingConn = await ConnectionModel.findOne({ pairKey }).lean();
    if (existingConn) {
      throw new ConflictError('You are already connected with this member', 'ALREADY_CONNECTED');
    }

    const existingPending = await ConnectionRequestModel.findOne({ pairKey, status: 'PENDING' });
    if (existingPending) {
      if (existingPending.senderId.toString() === senderId) {
        throw new ConflictError('Connection request already pending', 'CONNECTION_REQUEST_EXISTS');
      }
      // Reciprocal request already exists -> accept mutually
      await Promise.all([
        profileService.ensureProfileForUser(sender),
        profileService.ensureProfileForUser(recipient),
      ]);
      const accepted = await createConnectionFromRequest(
        existingPending,
        existingPending.senderId.toString(),
        existingPending.recipientId.toString(),
      );
      await notificationService.notify({
        recipientId: existingPending.senderId.toString(),
        actorId: senderId,
        actorName: sender.fullName,
        actorAvatarUrl: sender.avatarUrl,
        type: 'CONNECTION_ACCEPTED',
        title: 'Connection Accepted',
        message: `${sender.fullName} accepted your connection request on FIC VYONEX`,
        entityType: 'PROFILE',
        entityId: senderId,
      });
      const [peer] = await hydrateNetworkUsers([recipientId], senderId);
      return {
        id: accepted._id.toString(),
        senderId: accepted.senderId.toString(),
        recipientId: accepted.recipientId.toString(),
        note: accepted.note,
        status: accepted.status,
        peer,
        createdAt: accepted.createdAt.toISOString(),
        respondedAt: accepted.respondedAt?.toISOString(),
      };
    }

    let reqDoc: ConnectionRequestDocument;
    try {
      reqDoc = await ConnectionRequestModel.create({
        senderId,
        recipientId,
        pairKey,
        ...(note?.trim() ? { note: note.trim() } : {}),
        status: 'PENDING',
      });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        throw new ConflictError('Connection request already pending', 'CONNECTION_REQUEST_EXISTS');
      }
      throw err;
    }

    await notificationService.notify({
      recipientId,
      actorId: senderId,
      actorName: sender.fullName,
      actorAvatarUrl: sender.avatarUrl,
      type: 'CONNECTION_REQUEST_RECEIVED',
      title: 'New Connection Request',
      message: `${sender.fullName} wants to connect with you on FIC VYONEX`,
      entityType: 'CONNECTION_REQUEST',
      entityId: reqDoc._id.toString(),
    });

    const [peer] = await hydrateNetworkUsers([recipientId], senderId);
    return {
      id: reqDoc._id.toString(),
      senderId,
      recipientId,
      note: reqDoc.note,
      status: reqDoc.status,
      peer,
      createdAt: reqDoc.createdAt.toISOString(),
    };
  },

  async respondConnectionRequest(
    requestId: string,
    actorUserId: string,
    action: 'ACCEPT' | 'REJECT' | 'WITHDRAW',
  ): Promise<{ request: ConnectionRequestItem; status: ConnectionStatus }> {
    if (!mongoose.isValidObjectId(requestId)) {
      throw new NotFoundError('Connection request not found', 'CONNECTION_REQUEST_NOT_FOUND');
    }
    const reqDoc = await ConnectionRequestModel.findById(requestId);
    if (!reqDoc) {
      throw new NotFoundError('Connection request not found', 'CONNECTION_REQUEST_NOT_FOUND');
    }

    const senderId = reqDoc.senderId.toString();
    const recipientId = reqDoc.recipientId.toString();

    if (action === 'WITHDRAW') {
      if (senderId !== actorUserId) {
        throw new ForbiddenError('Only the request sender can withdraw this request', 'FORBIDDEN');
      }
    } else {
      if (recipientId !== actorUserId) {
        throw new ForbiddenError('Only the recipient can accept or reject this request', 'FORBIDDEN');
      }
    }

    if (reqDoc.status !== 'PENDING') {
      throw new ConflictError(
        `Connection request has already been ${reqDoc.status.toLowerCase()}`,
        'CONNECTION_REQUEST_ALREADY_RESOLVED',
      );
    }

    if (action === 'ACCEPT') {
      await blockService.assertNotBlocked(
        senderId,
        recipientId,
        'Cannot accept connection because one user blocked the other',
      );
      const [sender, recipient] = await Promise.all([
        UserModel.findById(senderId),
        UserModel.findById(recipientId),
      ]);
      if (
        !sender ||
        sender.status !== 'ACTIVE' ||
        sender.deletionRequestedAt ||
        sender.privacyAnonymizedAt ||
        !recipient
      ) {
        throw new NotFoundError('Request sender account is unavailable', 'USER_NOT_FOUND');
      }
      await Promise.all([
        profileService.ensureProfileForUser(sender),
        profileService.ensureProfileForUser(recipient),
      ]);
      await createConnectionFromRequest(reqDoc, senderId, recipientId);
      if (recipient) {
        await notificationService.notify({
          recipientId: senderId,
          actorId: recipientId,
          actorName: recipient.fullName,
          actorAvatarUrl: recipient.avatarUrl,
          type: 'CONNECTION_ACCEPTED',
          title: 'Connection Accepted',
          message: `${recipient.fullName} accepted your connection request`,
          entityType: 'PROFILE',
          entityId: recipientId,
        });
      }
    } else {
      reqDoc.status = action === 'REJECT' ? 'REJECTED' : 'WITHDRAWN';
      reqDoc.respondedAt = new Date();
      await reqDoc.save();
    }

    const peerId = actorUserId === senderId ? recipientId : senderId;
    const [peer] = await hydrateNetworkUsers([peerId], actorUserId);
    const nextStatus: ConnectionStatus = action === 'ACCEPT' ? 'CONNECTED' : 'NONE';
    return {
      request: {
        id: reqDoc._id.toString(),
        senderId,
        recipientId,
        note: reqDoc.note,
        status: reqDoc.status,
        peer,
        createdAt: reqDoc.createdAt.toISOString(),
        respondedAt: reqDoc.respondedAt?.toISOString(),
      },
      status: nextStatus,
    };
  },

  async removeConnection(userId: string, peerUserId: string): Promise<{ removed: boolean }> {
    const pairKey = buildConnectionPairKey(userId, peerUserId);
    const deleted = await ConnectionModel.findOneAndDelete({ pairKey });
    if (!deleted) {
      return { removed: false };
    }
    await Promise.all([
      ProfileModel.updateOne(
        { userId, connectionsCount: { $gt: 0 } },
        { $inc: { connectionsCount: -1 } },
      ),
      ProfileModel.updateOne(
        { userId: peerUserId, connectionsCount: { $gt: 0 } },
        { $inc: { connectionsCount: -1 } },
      ),
    ]);
    return { removed: true };
  },

  async listConnections(
    userId: string,
    query: { search?: string; page?: number; limit?: number } = {},
  ): Promise<PaginatedResponse<NetworkUserItem>> {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(50, Math.max(1, query.limit ?? 20));
    const blockedIds = (await blockService.getBlockedUserIdsFor(userId)).map((id) => id.toString());
    const blockedSet = new Set(blockedIds);

    const docs = await ConnectionModel.find({
      $or: [{ userAId: userId }, { userBId: userId }],
    })
      .sort({ connectedAt: -1 })
      .lean();

    const meta = new Map<string, { connectedAt?: Date }>();
    const peerIds: string[] = [];
    for (const c of docs) {
      const peerId = c.userAId.toString() === userId ? c.userBId.toString() : c.userAId.toString();
      if (!blockedSet.has(peerId)) {
        peerIds.push(peerId);
        meta.set(peerId, { connectedAt: c.connectedAt });
      }
    }

    const hydrated = await hydrateNetworkUsers(peerIds, userId, meta);
    const searchLower = query.search?.trim().toLowerCase();
    const filtered = searchLower
      ? hydrated.filter(
          (u) =>
            u.fullName.toLowerCase().includes(searchLower) ||
            u.username.toLowerCase().includes(searchLower) ||
            (u.headline ?? '').toLowerCase().includes(searchLower) ||
            (u.industry ?? '').toLowerCase().includes(searchLower),
        )
      : hydrated;

    const total = filtered.length;
    const start = (page - 1) * limit;
    return {
      items: filtered.slice(start, start + limit),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async listConnectionRequests(
    userId: string,
    direction: 'incoming' | 'outgoing' = 'incoming',
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<ConnectionRequestItem>> {
    const blockedIds = await blockService.getBlockedUserIdsFor(userId);
    const filter: Record<string, unknown> =
      direction === 'incoming'
        ? {
            recipientId: userId,
            status: 'PENDING',
            ...(blockedIds.length ? { senderId: { $nin: blockedIds } } : {}),
          }
        : {
            senderId: userId,
            status: 'PENDING',
            ...(blockedIds.length ? { recipientId: { $nin: blockedIds } } : {}),
          };

    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const skip = (safePage - 1) * safeLimit;

    const [docs, total] = await Promise.all([
      ConnectionRequestModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(safeLimit)
        .lean(),
      ConnectionRequestModel.countDocuments(filter),
    ]);

    const peerIds = docs.map((d) =>
      direction === 'incoming' ? d.senderId.toString() : d.recipientId.toString(),
    );
    const hydratedPeers = await hydrateNetworkUsers(peerIds, userId);
    const peerMap = new Map(hydratedPeers.map((p) => [p.userId, p]));

    const items: ConnectionRequestItem[] = [];
    for (const d of docs) {
      const peerId = direction === 'incoming' ? d.senderId.toString() : d.recipientId.toString();
      const peer = peerMap.get(peerId);
      if (!peer) continue;
      items.push({
        id: d._id.toString(),
        senderId: d.senderId.toString(),
        recipientId: d.recipientId.toString(),
        note: d.note,
        status: d.status,
        peer,
        createdAt: d.createdAt.toISOString(),
        respondedAt: d.respondedAt?.toISOString(),
      });
    }

    return {
      items,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async listNetworkFollowers(
    targetUserId: string,
    viewerUserId: string,
    page = 1,
    limit = 20,
    viewerIsAdmin = false,
  ): Promise<PaginatedResponse<NetworkUserItem>> {
    await assertCanViewFollowList(targetUserId, viewerUserId, viewerIsAdmin);
    const blockedIds = viewerIsAdmin ? [] : await blockService.getBlockedUserIdsFor(viewerUserId);
    const query: Record<string, unknown> = { followingId: targetUserId };
    if (blockedIds.length > 0) query.followerId = { $nin: blockedIds };

    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const [docs, total] = await Promise.all([
      FollowModel.find(query)
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .lean(),
      FollowModel.countDocuments(query),
    ]);

    const items = await hydrateNetworkUsers(
      docs.map((d) => d.followerId.toString()),
      viewerUserId,
    );
    return {
      items,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async listNetworkFollowing(
    targetUserId: string,
    viewerUserId: string,
    page = 1,
    limit = 20,
    viewerIsAdmin = false,
  ): Promise<PaginatedResponse<NetworkUserItem>> {
    await assertCanViewFollowList(targetUserId, viewerUserId, viewerIsAdmin);
    const blockedIds = viewerIsAdmin ? [] : await blockService.getBlockedUserIdsFor(viewerUserId);
    const query: Record<string, unknown> = { followerId: targetUserId };
    if (blockedIds.length > 0) query.followingId = { $nin: blockedIds };

    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const [docs, total] = await Promise.all([
      FollowModel.find(query)
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .lean(),
      FollowModel.countDocuments(query),
    ]);

    const items = await hydrateNetworkUsers(
      docs.map((d) => d.followingId.toString()),
      viewerUserId,
    );
    return {
      items,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async recordProfileView(
    profileOwnerId: string,
    viewerId: string,
  ): Promise<{ recorded: boolean }> {
    if (!mongoose.isValidObjectId(profileOwnerId) || profileOwnerId === viewerId) {
      return { recorded: false };
    }

    const [owner, viewer, viewerProfile] = await Promise.all([
      UserModel.findById(profileOwnerId)
        .select('status deletionRequestedAt privacyAnonymizedAt')
        .lean(),
      UserModel.findById(viewerId)
        .select('fullName avatarUrl status activeRole industry deletionRequestedAt privacyAnonymizedAt')
        .lean(),
      ProfileModel.findOne({ userId: viewerId }).select('privacy.profileViewVisibility').lean(),
    ]);

    if (
      !owner ||
      owner.status !== 'ACTIVE' ||
      owner.deletionRequestedAt ||
      owner.privacyAnonymizedAt ||
      !viewer ||
      viewer.status !== 'ACTIVE'
    ) {
      return { recorded: false };
    }

    const isBlocked =
      (await blockService.hasUserBlockedViewer(profileOwnerId, viewerId)) ||
      (await blockService.hasUserBlockedViewer(viewerId, profileOwnerId));
    if (isBlocked) {
      return { recorded: false };
    }

    const mode = viewerProfile?.privacy?.profileViewVisibility ?? 'FULL';
    const now = new Date();
    const dayBucket = now.toISOString().slice(0, 10);

    const res = await ProfileViewModel.updateOne(
      { profileOwnerId, viewerId, dayBucket },
      {
        $set: { viewerVisibilityMode: mode, viewedAt: now },
        $setOnInsert: { profileOwnerId, viewerId, dayBucket },
      },
      { upsert: true },
    );

    if (res.upsertedCount > 0 && mode !== 'PRIVATE') {
      const displayActor =
        mode === 'FULL'
          ? viewer.fullName
          : `Someone in ${viewer.industry ?? 'the FIC VYONEX network'}`;
      await notificationService
        .notify({
          recipientId: profileOwnerId,
          ...(mode === 'FULL'
            ? {
                actorId: viewerId,
                actorName: viewer.fullName,
                actorAvatarUrl: viewer.avatarUrl,
                entityType: 'PROFILE_VIEW' as const,
                entityId: viewerId,
              }
            : {
                entityType: 'PROFILE_VIEW' as const,
              }),
          type: 'PROFILE_VIEWED',
          title: 'Profile Viewed',
          message: `${displayActor} viewed your professional profile`,
          idempotencyKey: `profile_view:${profileOwnerId}:${viewerId}:${dayBucket}`,
        })
        .catch(() => {});
    }

    return { recorded: true };
  },

  async listMyProfileViews(
    userId: string,
    page = 1,
    limit = 20,
  ): Promise<ProfileViewsOverviewResponse> {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const cutoff = new Date(Date.now() - 30 * 86400_000);
    const blockedIds = await blockService.getBlockedUserIdsFor(userId);

    const baseFilter: Record<string, unknown> = {
      profileOwnerId: userId,
      viewedAt: { $gte: cutoff },
      ...(blockedIds.length > 0 ? { viewerId: { $nin: blockedIds } } : {}),
    };

    const [myProf, total, uniqueViewers, docs] = await Promise.all([
      ProfileModel.findOne({ userId }).select('privacy.profileViewVisibility').lean(),
      ProfileViewModel.countDocuments(baseFilter),
      ProfileViewModel.distinct('viewerId', baseFilter),
      ProfileViewModel.find(baseFilter)
        .sort({ viewedAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .lean(),
    ]);

    const nonPrivateIds = docs
      .filter((d) => d.viewerVisibilityMode !== 'PRIVATE')
      .map((d) => d.viewerId.toString());

    const [users, profiles, conns] = await Promise.all([
      nonPrivateIds.length
        ? UserModel.find({
            _id: { $in: nonPrivateIds },
            status: 'ACTIVE',
            privacyAnonymizedAt: { $exists: false },
          }).lean()
        : Promise.resolve([]),
      nonPrivateIds.length
        ? ProfileModel.find({ userId: { $in: nonPrivateIds } }).select('userId username').lean()
        : Promise.resolve([]),
      nonPrivateIds.length
        ? ConnectionModel.find({
            pairKey: { $in: nonPrivateIds.map((vid) => buildConnectionPairKey(userId, vid)) },
          }).lean()
        : Promise.resolve([]),
    ]);

    const userMap = new Map(users.map((u) => [u._id.toString(), u]));
    const profMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
    const connPairSet = new Set(conns.map((c) => c.pairKey));

    const items: ProfileViewItem[] = docs.map((d) => {
      const vid = d.viewerId.toString();
      if (d.viewerVisibilityMode === 'PRIVATE') {
        return {
          id: d._id.toString(),
          viewerVisibilityMode: 'PRIVATE',
          viewerName: 'Anonymous FIC VYONEX Member',
          dayBucket: d.dayBucket,
          viewedAt: d.viewedAt.toISOString(),
        };
      }
      const u = userMap.get(vid);
      if (!u) {
        return {
          id: d._id.toString(),
          viewerVisibilityMode: 'PRIVATE',
          viewerName: 'FIC VYONEX Member',
          dayBucket: d.dayBucket,
          viewedAt: d.viewedAt.toISOString(),
        };
      }
      if (d.viewerVisibilityMode === 'ROLE_SUMMARY') {
        return {
          id: d._id.toString(),
          viewerVisibilityMode: 'ROLE_SUMMARY',
          viewerName: u.industry
            ? `Professional in ${u.industry}`
            : 'Verified FIC VYONEX Professional',
          viewerRole: u.activeRole,
          viewerIndustry: u.industry,
          dayBucket: d.dayBucket,
          viewedAt: d.viewedAt.toISOString(),
        };
      }
      const p = profMap.get(vid);
      return {
        id: d._id.toString(),
        viewerId: vid,
        viewerVisibilityMode: 'FULL',
        viewerName: u.fullName,
        viewerUsername: p?.username,
        viewerAvatarUrl: u.avatarUrl,
        viewerRole: u.activeRole,
        viewerIndustry: u.industry,
        dayBucket: d.dayBucket,
        viewedAt: d.viewedAt.toISOString(),
        connectionStatus: connPairSet.has(buildConnectionPairKey(userId, vid))
          ? 'CONNECTED'
          : 'NONE',
      };
    });

    return {
      totalViewsLast30d: total,
      uniqueViewersLast30d: uniqueViewers.length,
      myVisibilityMode: myProf?.privacy?.profileViewVisibility ?? 'FULL',
      items,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },
};
