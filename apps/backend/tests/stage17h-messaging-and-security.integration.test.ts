import fs from 'fs';
import http from 'http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { io as createSocketClient, Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SOCKET_EVENTS } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { getEnv } from '../src/config/env';
import { FollowModel } from '../src/modules/interactions/follow.model';
import { UserBlockModel } from '../src/modules/interactions/userBlock.model';
import { ConversationModel } from '../src/modules/messaging/models/conversation.model';
import { ConversationMemberModel } from '../src/modules/messaging/models/conversationMember.model';
import { MessageModel } from '../src/modules/messaging/models/message.model';
import { UserPresenceModel } from '../src/modules/messaging/models/userPresence.model';
import { initializeSocketServer } from '../src/modules/messaging/socket';
import { messagingService } from '../src/modules/messaging/messaging.service';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { roleService } from '../src/modules/roles/role.service';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `s17h-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const TINY_M4A_BUFFER = Buffer.from([
  0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20, 0x00, 0x00, 0x00, 0x00,
]);

describe.sequential('Stage 17H Messaging Edit/Delete & Privacy Hardening Integration Tests (vyonex_test)', () => {
  const app = createApp();
  let server: http.Server | null = null;
  let serverOrigin = '';

  const openSockets: ClientSocket[] = [];
  const createdUserIds: mongoose.Types.ObjectId[] = [];
  const createdConvIds: mongoose.Types.ObjectId[] = [];

  function assertSafetyPreconditions() {
    expect(mongoose.connection.name).toBe('vyonex_test');
    expect(getActiveEmailProvider().providerName).toBe('noop');
  }

  async function createSyntheticUser(suffix: string, usernameSuffix?: string) {
    assertSafetyPreconditions();
    const email = `s17h-${RUN_TAG}-${suffix}@vyonex.test.local`;
    const passwordHash = await bcrypt.hash('TestPass@123', 4);
    const user = await UserModel.create({
      fullName: `Stage17H ${suffix}`,
      email,
      passwordHash,
      roles: ['FREELANCER'],
      activeRole: 'FREELANCER',
      status: 'ACTIVE',
      isEmailVerified: true,
    });
    createdUserIds.push(user._id);

    const handle = `${RUN_TAG.replace(/[^a-z0-9]/gi, '')}_${usernameSuffix ?? suffix}`.slice(0, 28);
    await ProfileModel.create({
      userId: user._id,
      username: handle,
      privacy: { profileVisibility: 'PUBLIC', allowMessagesFrom: 'EVERYONE' },
    });

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'TestPass@123' });
    expect(loginRes.status).toBe(200);

    return {
      user,
      userId: user._id.toString(),
      accessToken: loginRes.body.data.tokens.accessToken as string,
      refreshToken: loginRes.body.data.tokens.refreshToken as string,
    };
  }

  async function connectSocket(accessToken: string): Promise<ClientSocket> {
    const sock = createSocketClient(serverOrigin, {
      auth: { token: accessToken },
      transports: ['websocket'],
      forceNew: true,
    });
    openSockets.push(sock);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Socket connection timed out')), 8000);
      sock.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      sock.once('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    return sock;
  }

  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    assertSafetyPreconditions();
    await roleService.ensureDefaultRolesAndPermissions();

    server = http.createServer(app);
    initializeSocketServer(server);
    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    serverOrigin = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    for (const sock of openSockets) {
      sock.disconnect();
    }
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }

    if (mongoose.connection.readyState === 1) {
      expect(mongoose.connection.name).toBe('vyonex_test');
      if (createdConvIds.length > 0) {
        await MessageModel.deleteMany({ conversationId: { $in: createdConvIds } });
        await ConversationMemberModel.deleteMany({ conversationId: { $in: createdConvIds } });
        await ConversationModel.deleteMany({ _id: { $in: createdConvIds } });
      }
      if (createdUserIds.length > 0) {
        await FollowModel.deleteMany({
          $or: [{ followerId: { $in: createdUserIds } }, { followingId: { $in: createdUserIds } }],
        });
        await UserBlockModel.deleteMany({
          $or: [{ blockerId: { $in: createdUserIds } }, { blockedId: { $in: createdUserIds } }],
        });
        await UserPresenceModel.deleteMany({ userId: { $in: createdUserIds } });
        await RefreshTokenModel.deleteMany({ userId: { $in: createdUserIds } });
        await ProfileModel.deleteMany({ userId: { $in: createdUserIds } });
        await UserModel.deleteMany({ _id: { $in: createdUserIds } });
      }
    }
    await teardownAtlasTestEnvironment();
  });

  it('enforces message editing ownership, script sanitization, conversation preview sync, deleted-message blocking, and edit window', async () => {
    const alice = await createSyntheticUser('edit-alice', 'ealice');
    const bob = await createSyntheticUser('edit-bob', 'ebob');

    const convRes = await request(app)
      .post('/api/v1/messages/conversations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ participantId: bob.userId });
    expect(convRes.status).toBe(201);
    const convId = convRes.body.data.id as string;
    createdConvIds.push(new mongoose.Types.ObjectId(convId));

    const sendRes = await request(app)
      .post(`/api/v1/messages/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ content: 'Initial proposal draft' });
    expect(sendRes.status).toBe(201);
    const msgId = sendRes.body.data.id as string;

    // Sender edits message -> updates isEdited, editedAt, and conversation preview
    const editRes = await request(app)
      .patch(`/api/v1/messages/${msgId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ content: 'Updated proposal v2' });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.content).toBe('Updated proposal v2');
    expect(editRes.body.data.isEdited).toBe(true);
    expect(typeof editRes.body.data.editedAt).toBe('string');

    const inboxAlice = await request(app)
      .get('/api/v1/messages/conversations')
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(inboxAlice.body.data.items.find((c: { id: string }) => c.id === convId)?.lastMessagePreview).toBe(
      'Updated proposal v2',
    );

    // Rejects script-only payload that becomes empty after sanitization
    const scriptEdit = await request(app)
      .patch(`/api/v1/messages/${msgId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ content: '<script></script>' });
    expect(scriptEdit.status).toBe(400);

    // Recipient cannot edit sender's message
    const bobEdit = await request(app)
      .patch(`/api/v1/messages/${msgId}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ content: 'Bob hijacked' });
    expect(bobEdit.status).toBe(403);

    // Cannot edit after 15m window expires
    await MessageModel.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(msgId) },
      { $set: { createdAt: new Date(Date.now() - 20 * 60 * 1000) } },
    );
    const expiredEdit = await request(app)
      .patch(`/api/v1/messages/${msgId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ content: 'Late edit' });
    expect(expiredEdit.status).toBe(400);
    expect(expiredEdit.body.code).toBe('EDIT_WINDOW_EXPIRED');

    // Reset createdAt and verify deleted message cannot be edited
    await MessageModel.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(msgId) },
      { $set: { createdAt: new Date() } },
    );
    const delRes = await request(app)
      .delete(`/api/v1/messages/${msgId}?mode=FOR_EVERYONE`)
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.isDeleted).toBe(true);

    const editAfterDelete = await request(app)
      .patch(`/api/v1/messages/${msgId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ content: 'Edit deleted msg' });
    expect(editAfterDelete.status).toBe(400);
    expect(editAfterDelete.body.code).toBe('MESSAGE_NOT_EDITABLE');
  });

  it('supports Delete for me vs Delete for everyone, authorization, voice-attachment revocation, pagination, and socket sync', async () => {
    const alice = await createSyntheticUser('del-alice', 'dalice');
    const bob = await createSyntheticUser('del-bob', 'dbob');

    const convRes = await request(app)
      .post('/api/v1/messages/conversations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ participantId: bob.userId });
    const convId = convRes.body.data.id as string;
    createdConvIds.push(new mongoose.Types.ObjectId(convId));

    const aliceSock = await connectSocket(alice.accessToken);
    const bobSock = await connectSocket(bob.accessToken);
    await new Promise<void>((resolve) =>
      aliceSock.emit(SOCKET_EVENTS.JOIN_CONVERSATION, { conversationId: convId }, () => resolve()),
    );
    await new Promise<void>((resolve) =>
      bobSock.emit(SOCKET_EVENTS.JOIN_CONVERSATION, { conversationId: convId }, () => resolve()),
    );

    const sentIds: string[] = [];
    for (let i = 1; i <= 5; i += 1) {
      const m = await request(app)
        .post(`/api/v1/messages/conversations/${convId}/messages`)
        .set('Authorization', `Bearer ${alice.accessToken}`)
        .send({ content: `Msg-${i}` });
      expect(m.status).toBe(201);
      sentIds.push(m.body.data.id as string);
    }

    // Socket synchronization checks
    const bobUpdatedEvents: Array<{ id: string; content: string; isEdited: boolean }> = [];
    const aliceDeletedEvents: Array<{ id: string; deletedForMe?: boolean; isDeleted?: boolean }> = [];
    const bobDeletedEvents: Array<{ id: string; deletedForMe?: boolean; isDeleted?: boolean }> = [];
    bobSock.on(SOCKET_EVENTS.MESSAGE_UPDATED, (p) => bobUpdatedEvents.push(p));
    aliceSock.on(SOCKET_EVENTS.MESSAGE_DELETED, (p) => aliceDeletedEvents.push(p));
    bobSock.on(SOCKET_EVENTS.MESSAGE_DELETED, (p) => bobDeletedEvents.push(p));

    // Edit Msg-4 triggers MESSAGE_UPDATED
    await request(app)
      .patch(`/api/v1/messages/${sentIds[3]}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ content: 'Msg-4 edited' });

    await new Promise((r) => setTimeout(r, 250));
    expect(bobUpdatedEvents.some((e) => e.id === sentIds[3] && e.content === 'Msg-4 edited' && e.isEdited)).toBe(
      true,
    );

    // Sender deletes Msg-5 FOR_ME -> Alice inbox falls back to Msg-4 edited, Bob still sees Msg-5
    const delForMeSender = await request(app)
      .delete(`/api/v1/messages/${sentIds[4]}?mode=FOR_ME`)
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(delForMeSender.status).toBe(200);
    expect(delForMeSender.body.data.deletedForMe).toBe(true);

    await new Promise((r) => setTimeout(r, 250));
    expect(aliceDeletedEvents.some((e) => e.id === sentIds[4] && e.deletedForMe === true)).toBe(true);
    expect(bobDeletedEvents.some((e) => e.id === sentIds[4])).toBe(false);

    const aliceInbox = await request(app)
      .get('/api/v1/messages/conversations')
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(aliceInbox.body.data.items.find((c: { id: string }) => c.id === convId)?.lastMessagePreview).toBe(
      'Msg-4 edited',
    );
    const bobInbox = await request(app)
      .get('/api/v1/messages/conversations')
      .set('Authorization', `Bearer ${bob.accessToken}`);
    expect(bobInbox.body.data.items.find((c: { id: string }) => c.id === convId)?.lastMessagePreview).toBe(
      'Msg-5',
    );

    // Alice also deletes Msg-3 FOR_ME -> verify pagination across deletion skips hidden items cleanly
    await request(app)
      .delete(`/api/v1/messages/${sentIds[2]}?mode=FOR_ME`)
      .set('Authorization', `Bearer ${alice.accessToken}`);

    const page1Alice = await request(app)
      .get(`/api/v1/messages/conversations/${convId}/messages?limit=2`)
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(page1Alice.status).toBe(200);
    expect(page1Alice.body.data.items.map((m: { id: string }) => m.id)).toEqual([sentIds[1], sentIds[3]]);
    expect(page1Alice.body.data.hasMore).toBe(true);

    const page2Alice = await request(app)
      .get(
        `/api/v1/messages/conversations/${convId}/messages?limit=2&before=${encodeURIComponent(page1Alice.body.data.nextBefore)}`,
      )
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(page2Alice.body.data.items.map((m: { id: string }) => m.id)).toEqual([sentIds[0]]);
    expect(page2Alice.body.data.hasMore).toBe(false);

    // Recipient Bob still sees all 5 messages
    const bobMsgs = await request(app)
      .get(`/api/v1/messages/conversations/${convId}/messages?limit=10`)
      .set('Authorization', `Bearer ${bob.accessToken}`);
    expect(bobMsgs.body.data.items.length).toBe(5);

    // Unauthorized Delete for Everyone by recipient Bob -> 403
    const unauthDelAll = await request(app)
      .delete(`/api/v1/messages/${sentIds[0]}?mode=FOR_EVERYONE`)
      .set('Authorization', `Bearer ${bob.accessToken}`);
    expect(unauthDelAll.status).toBe(403);

    // Bob deletes Msg-1 FOR_ME -> succeeds only for Bob
    const bobDelMe = await request(app)
      .delete(`/api/v1/messages/${sentIds[0]}?mode=FOR_ME`)
      .set('Authorization', `Bearer ${bob.accessToken}`);
    expect(bobDelMe.status).toBe(200);
    const bobMsgsAfterMe = await request(app)
      .get(`/api/v1/messages/conversations/${convId}/messages?limit=10`)
      .set('Authorization', `Bearer ${bob.accessToken}`);
    expect(bobMsgsAfterMe.body.data.items.some((m: { id: string }) => m.id === sentIds[0])).toBe(false);

    // Upload voice attachment -> verify Delete for Me revokes viewer media access, Delete for Everyone revokes all & deletes file
    const voiceUpload = await request(app)
      .post(`/api/v1/messages/conversations/${convId}/attachments`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .attach('file', TINY_M4A_BUFFER, { filename: 'voice-test.m4a', contentType: 'audio/mp4' });
    expect(voiceUpload.status).toBe(201);
    const att = voiceUpload.body.data;

    const voiceMsgRes = await request(app)
      .post(`/api/v1/messages/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ content: '', attachments: [att] });
    expect(voiceMsgRes.status).toBe(201);
    const voiceMsgId = voiceMsgRes.body.data.id as string;

    const bobVoiceList = await request(app)
      .get(`/api/v1/messages/conversations/${convId}/messages?limit=5`)
      .set('Authorization', `Bearer ${bob.accessToken}`);
    const bobVoiceItem = bobVoiceList.body.data.items.find((m: { id: string }) => m.id === voiceMsgId);
    const bobMediaRel = new URL(bobVoiceItem.attachments[0].url).pathname + new URL(bobVoiceItem.attachments[0].url).search;
    const aliceMediaRel = new URL(voiceMsgRes.body.data.attachments[0].url).pathname + new URL(voiceMsgRes.body.data.attachments[0].url).search;

    expect((await request(app).get(bobMediaRel)).status).toBe(200);
    expect((await request(app).get(aliceMediaRel)).status).toBe(200);

    // Bob deletes voice message FOR_ME -> Bob's signed media URL returns 404, Alice still plays 200
    await request(app)
      .delete(`/api/v1/messages/${voiceMsgId}?mode=FOR_ME`)
      .set('Authorization', `Bearer ${bob.accessToken}`);
    expect((await request(app).get(bobMediaRel)).status).toBe(404);
    expect((await request(app).get(aliceMediaRel)).status).toBe(200);

    // Concurrent delete for everyone + edit race
    const raceResults = await Promise.allSettled([
      messagingService.deleteMessage(sentIds[1], alice.userId, 'FOR_EVERYONE'),
      messagingService.deleteMessage(sentIds[1], alice.userId, 'FOR_EVERYONE'),
      messagingService.editMessage(sentIds[1], alice.userId, 'Race edit'),
    ]);
    const succeededDeletes = raceResults.slice(0, 2).filter((r) => r.status === 'fulfilled');
    expect(succeededDeletes.length).toBe(1);
    const raceMsgDoc = await MessageModel.findById(sentIds[1]).lean();
    expect(raceMsgDoc?.isDeleted).toBe(true);
    expect(raceMsgDoc?.content).toBe('[Message deleted]');

    // Alice deletes voice message FOR_EVERYONE -> placeholder synced, preview updated, storage file deleted, signed URL 404
    const delVoiceAll = await request(app)
      .delete(`/api/v1/messages/${voiceMsgId}?mode=FOR_EVERYONE`)
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(delVoiceAll.status).toBe(200);
    expect(delVoiceAll.body.data.isDeleted).toBe(true);
    expect(delVoiceAll.body.data.attachments).toEqual([]);
    expect((await request(app).get(aliceMediaRel)).status).toBe(404);

    await new Promise((r) => setTimeout(r, 250));
    expect(
      bobDeletedEvents.some((e) => e.id === voiceMsgId && e.isDeleted === true),
    ).toBe(true);

    // Policy: Cannot delete for everyone after 24 hours
    await MessageModel.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(sentIds[3]) },
      { $set: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) } },
    );
    const expiredDelAll = await request(app)
      .delete(`/api/v1/messages/${sentIds[3]}?mode=FOR_EVERYONE`)
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(expiredDelAll.status).toBe(400);
    expect(expiredDelAll.body.code).toBe('DELETE_WINDOW_EXPIRED');
  });

  it('enforces /network/followers privacy and tokenValidAfter bearer revocation on logout-all', async () => {
    const privateUser = await createSyntheticUser('priv-target', 'ptarget');
    const viewer = await createSyntheticUser('priv-viewer', 'pviewer');

    await ProfileModel.updateOne(
      { userId: privateUser.userId },
      { $set: { 'privacy.profileVisibility': 'PRIVATE' } },
    );

    const netFollowers = await request(app)
      .get(`/api/v1/network/followers?userId=${privateUser.userId}`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(netFollowers.status).toBe(403);

    const netFollowing = await request(app)
      .get(`/api/v1/network/following?userId=${privateUser.userId}`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(netFollowing.status).toBe(403);

    // Owner still accesses own list cleanly
    const ownFollowers = await request(app)
      .get(`/api/v1/network/followers?userId=${privateUser.userId}`)
      .set('Authorization', `Bearer ${privateUser.accessToken}`);
    expect(ownFollowers.status).toBe(200);

    // logout-all revokes old bearer tokens issued strictly before tokenValidAfter
    const preIat = Math.floor(Date.now() / 1000) - 5;
    const oldToken = jwt.sign(
      {
        sub: viewer.userId,
        email: viewer.user.email,
        roles: viewer.user.roles,
        scope: 'USER',
        type: 'access',
        iat: preIat,
      },
      getEnv().JWT_ACCESS_SECRET,
      { expiresIn: '15m' },
    );

    const logoutAllRes = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(logoutAllRes.status).toBe(200);

    const afterLogoutMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${oldToken}`);
    expect(afterLogoutMe.status).toBe(401);
  });
});
