import http from 'http';
import bcrypt from 'bcryptjs';
import { io as createSocketClient, Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES, MessageItem, SOCKET_EVENTS } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { ConversationModel } from '../src/modules/messaging/models/conversation.model';
import { ConversationMemberModel } from '../src/modules/messaging/models/conversationMember.model';
import { MessageModel } from '../src/modules/messaging/models/message.model';
import { MessageReactionModel } from '../src/modules/messaging/models/messageReaction.model';
import { MessageReadReceiptModel } from '../src/modules/messaging/models/messageReadReceipt.model';
import { MessageReportModel } from '../src/modules/messaging/models/messageReport.model';
import { UserPresenceModel } from '../src/modules/messaging/models/userPresence.model';
import { initializeSocketServer } from '../src/modules/messaging/socket';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { ProjectModel } from '../src/modules/projects/models/project.model';
import { ProjectApplicationModel } from '../src/modules/projects/models/projectApplication.model';
import { ProjectCollaboratorModel } from '../src/modules/projects/models/projectCollaborator.model';
import { ProjectConfigModel } from '../src/modules/projects/models/projectConfig.model';
import { ProjectUpdateModel } from '../src/modules/projects/models/projectUpdate.model';
import { RoleModel } from '../src/modules/roles/role.model';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverOrigin = '';
let serverApiUrl = '';
const openSockets: ClientSocket[] = [];

function trackSocket(socket: ClientSocket): ClientSocket {
  openSockets.push(socket);
  return socket;
}

function connectUserSocket(token?: string): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const socket = trackSocket(
      createSocketClient(serverOrigin, {
        transports: ['websocket'],
        forceNew: true,
        reconnection: false,
        auth: token ? { token } : undefined,
      }),
    );

    const timer = setTimeout(() => {
      reject(new Error('Socket connect timeout'));
    }, 8000);

    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function emitAck<T = unknown>(
  socket: ClientSocket,
  event: string,
  payload: unknown,
): Promise<{ ok: boolean; data?: T; code?: string; message?: string }> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: { ok: boolean; data?: T; code?: string; message?: string }) =>
      resolve(res),
    );
  });
}

describe('VYONEX Backend Phase 4 Real-Time Messaging Integration Tests (MongoDB Atlas)', () => {
  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    const app = createApp();
    server = http.createServer(app);
    initializeSocketServer(server);

    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          serverOrigin = `http://127.0.0.1:${addr.port}`;
          serverApiUrl = `${serverOrigin}/api/v1`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    openSockets.forEach((s) => s.disconnect());
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await teardownAtlasTestEnvironment();
  });

  beforeEach(async () => {
    while (openSockets.length > 0) {
      openSockets.pop()?.disconnect();
    }
    const models = [
      UserModel,
      ProfileModel,
      RefreshTokenModel,
      AdminAuditLogModel,
      NotificationModel,
      ProjectModel,
      ProjectApplicationModel,
      ProjectCollaboratorModel,
      ProjectConfigModel,
      ProjectUpdateModel,
      ConversationModel,
      ConversationMemberModel,
      MessageModel,
      MessageReactionModel,
      MessageReadReceiptModel,
      MessageReportModel,
      UserPresenceModel,
      RoleModel,
    ];
    for (const model of models) {
      await model.deleteMany({});
    }
  });

  async function seedActors() {
    const app = createApp();
    const aliceReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Alice Founder',
        email: 'alice.msg@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.PROJECT_OWNER, ACCOUNT_ROLES.COMPANY_OWNER],
      });

    const bobReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Bob Developer',
        email: 'bob.msg@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER],
      });

    const carolReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Carol Outsider',
        email: 'carol.msg@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER],
      });

    const adminHash = await bcrypt.hash('AdminPass123!', 10);
    await UserModel.create({
      fullName: 'Safety Moderator',
      email: 'safety.admin@vyonex.io',
      passwordHash: adminHash,
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
      preferredLanguage: 'English',
      authProviders: ['EMAIL'],
    });

    const adminLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'safety.admin@vyonex.io', password: 'AdminPass123!' });

    const aliceClient = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
    });
    const bobClient = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
    });
    const carolClient = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
    });
    const adminClient = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
    });

    await aliceClient.setTokens(aliceReg.body.data.tokens);
    await bobClient.setTokens(bobReg.body.data.tokens);
    await carolClient.setTokens(carolReg.body.data.tokens);
    await adminClient.setTokens(adminLogin.body.data.tokens);

    return {
      app,
      aliceId: aliceReg.body.data.user.id as string,
      aliceToken: aliceReg.body.data.tokens.accessToken as string,
      bobId: bobReg.body.data.user.id as string,
      bobToken: bobReg.body.data.tokens.accessToken as string,
      carolId: carolReg.body.data.user.id as string,
      carolToken: carolReg.body.data.tokens.accessToken as string,
      adminToken: adminLogin.body.data.tokens.accessToken as string,
      aliceClient,
      bobClient,
      carolClient,
      adminClient,
    };
  }

  it('prevents duplicate direct conversations, blocks unauthorized users, and supports socket auth & real-time messaging', async () => {
    const {
      aliceId,
      aliceToken,
      bobId,
      bobToken,
      carolToken,
      aliceClient,
      bobClient,
      carolClient,
    } = await seedActors();

    // Reject unauthenticated & invalid Socket.IO connections
    await expect(connectUserSocket()).rejects.toThrow();
    await expect(connectUserSocket('invalid.jwt.token')).rejects.toThrow();

    // Duplicate direct conversation prevention (Alice->Bob == Bob->Alice)
    const convA = await aliceClient.messages.createOrGetDirectConversation(bobId);
    const convB = await bobClient.messages.createOrGetDirectConversation(aliceId);
    expect(convA.data.id).toBe(convB.data.id);
    expect(convA.data.type).toBe('DIRECT');

    // Connect Alice, Bob, Carol via Socket.IO
    const aliceSock = await connectUserSocket(aliceToken);
    const bobSock = await connectUserSocket(bobToken);
    const carolSock = await connectUserSocket(carolToken);

    // Carol cannot join Alice-Bob conversation (Socket or REST)
    const carolJoin = await emitAck(carolSock, SOCKET_EVENTS.JOIN_CONVERSATION, {
      conversationId: convA.data.id,
    });
    expect(carolJoin.ok).toBe(false);
    await expect(carolClient.messages.getConversation(convA.data.id)).rejects.toThrow();

    // Alice and Bob join room
    expect(
      (await emitAck(aliceSock, SOCKET_EVENTS.JOIN_CONVERSATION, { conversationId: convA.data.id }))
        .ok,
    ).toBe(true);
    expect(
      (await emitAck(bobSock, SOCKET_EVENTS.JOIN_CONVERSATION, { conversationId: convA.data.id }))
        .ok,
    ).toBe(true);

    const bobReceivedPromise = new Promise<MessageItem>((resolve) => {
      bobSock.once(SOCKET_EVENTS.NEW_MESSAGE, (msg: MessageItem) => resolve(msg));
    });

    // Even if client passes spoofed senderId, server ignores it and derives from JWT
    const sendAck = await emitAck<MessageItem>(aliceSock, SOCKET_EVENTS.SEND_MESSAGE, {
      conversationId: convA.data.id,
      senderId: carolToken,
      content: 'Hello Bob, interested in collaborating on the SaaS launch?',
      clientMessageId: 'dedup_msg_001',
    });
    expect(sendAck.ok).toBe(true);
    expect(sendAck.data?.senderId).toBe(aliceId);

    const bobReceived = await bobReceivedPromise;
    expect(bobReceived.id).toBe(sendAck.data?.id);
    expect(bobReceived.content).toContain('SaaS launch');

    // Duplicate clientMessageId returns same persisted message without duplicating DB rows
    const dupAck = await emitAck<MessageItem>(aliceSock, SOCKET_EVENTS.SEND_MESSAGE, {
      conversationId: convA.data.id,
      content: 'Hello Bob, interested in collaborating on the SaaS launch?',
      clientMessageId: 'dedup_msg_001',
    });
    expect(dupAck.ok).toBe(true);
    expect(dupAck.data?.id).toBe(sendAck.data?.id);
    const count = await MessageModel.countDocuments({ conversationId: convA.data.id });
    expect(count).toBe(1);
  });

  it('syncs project chat rooms with Phase 3 collaborator membership and revokes removed/rejected access', async () => {
    const {
      aliceToken,
      bobId,
      bobToken,
      carolToken,
      aliceClient,
      bobClient,
      carolClient,
    } = await seedActors();

    // Alice creates and publishes a project
    const projRes = await aliceClient.projects.create({
      title: 'FinTech API Integration',
      shortDescription: 'Build compliant payment ledger services.',
      detailedDescription: 'Looking for a senior backend engineer to implement ledger APIs.',
      category: 'Technology & Software',
      requiredSkills: ['TypeScript', 'Node.js'],
      workMode: 'REMOTE',
      compensationType: 'FIXED_BUDGET',
      expectedDuration: '1-3 Months',
      collaboratorsNeeded: 2,
      requiredRoles: ['DEVELOPER'],
      status: 'PUBLISHED',
    });
    const projectId = projRes.data.id;

    // Bob and Carol both apply; Bob is ACCEPTED, Carol is REJECTED
    const bobApp = await bobClient.projects.submitApplication(projectId, {
      appliedRole: 'DEVELOPER',
      introduction: 'Built high-throughput TypeScript fintech APIs across startups.',
      relevantExperience: '5 years backend engineering with Node.js and MongoDB.',
      availability: '30 hrs/week',
    });
    const carolApp = await carolClient.projects.submitApplication(projectId, {
      appliedRole: 'DEVELOPER',
      introduction: 'Interested in contributing to your backend fintech project.',
      relevantExperience: '2 years backend Node.js services experience.',
      availability: '15 hrs/week',
    });

    await aliceClient.projects.updateApplicationStatus(bobApp.data.id, 'ACCEPTED');
    await aliceClient.projects.updateApplicationStatus(carolApp.data.id, 'REJECTED');

    // Bob has immediate access to Project Chat Room; Carol is denied
    const projChatRes = await bobClient.messages.getProjectChat(projectId);
    expect(projChatRes.data.type).toBe('PROJECT_GROUP');
    expect(projChatRes.data.participants.map((p) => p.userId)).toContain(bobId);
    await expect(carolClient.messages.getProjectChat(projectId)).rejects.toThrow();

    // Posting a workspace update injects a PROJECT_UPDATE message into the project chat
    await aliceClient.projects.postUpdate(projectId, {
      title: 'Sprint 1 Kickoff',
      content: 'Repository & specs uploaded for review.',
    });

    const msgsRes = await bobClient.messages.listMessages(projChatRes.data.id);
    expect(msgsRes.data.items.some((m) => m.type === 'PROJECT_UPDATE')).toBe(true);

    // Connect Carol over Socket.IO and ensure she cannot join the project chat
    const carolSock = await connectUserSocket(carolToken);
    const carolJoin = await emitAck(carolSock, SOCKET_EVENTS.JOIN_CONVERSATION, {
      conversationId: projChatRes.data.id,
    });
    expect(carolJoin.ok).toBe(false);

    // Simulate Bob removal from project collaborators -> loses chat access immediately
    await ProjectCollaboratorModel.deleteOne({ projectId, userId: bobId });
    await expect(bobClient.messages.getProjectChat(projectId)).rejects.toThrow();
    const bobSock = await connectUserSocket(bobToken);
    const bobJoinAfterRemoval = await emitAck(bobSock, SOCKET_EVENTS.JOIN_CONVERSATION, {
      conversationId: projChatRes.data.id,
    });
    expect(bobJoinAfterRemoval.ok).toBe(false);

    // Owner Alice still has full access
    const aliceSock = await connectUserSocket(aliceToken);
    expect(
      (
        await emitAck(aliceSock, SOCKET_EVENTS.JOIN_CONVERSATION, {
          conversationId: projChatRes.data.id,
        })
      ).ok,
    ).toBe(true);
  });

  it('supports pagination, read receipts, editing, soft delete, reactions, search, archive/mute, and smart notifications', async () => {
    const { bobId, bobToken, aliceClient, bobClient } = await seedActors();
    const convRes = await aliceClient.messages.createOrGetDirectConversation(bobId);
    const convId = convRes.data.id;

    // Send 4 messages -> first creates notification for offline/inactive Bob
    for (let i = 1; i <= 4; i++) {
      await aliceClient.messages.sendMessage(convId, { content: `Proposal step ${i}` });
    }

    const notifsAfterSend = await NotificationModel.countDocuments({
      recipientId: bobId,
      type: 'NEW_DIRECT_MESSAGE',
    });
    expect(notifsAfterSend).toBeGreaterThanOrEqual(1);

    // Mute suppresses subsequent notifications
    await bobClient.messages.muteConversation(convId, true);
    await aliceClient.messages.sendMessage(convId, { content: 'Muted message #5' });
    const notifsAfterMute = await NotificationModel.countDocuments({
      recipientId: bobId,
      type: 'NEW_DIRECT_MESSAGE',
    });
    expect(notifsAfterMute).toBe(notifsAfterSend);

    // Cursor pagination (limit 2) returns older messages when passing nextBefore
    const page1 = await bobClient.messages.listMessages(convId, { limit: 2 });
    expect(page1.data.items).toHaveLength(2);
    expect(page1.data.hasMore).toBe(true);
    const page2 = await bobClient.messages.listMessages(convId, {
      limit: 2,
      before: page1.data.nextBefore!,
    });
    expect(page2.data.items).toHaveLength(2);

    // Search messages
    const searchRes = await bobClient.messages.listMessages(convId, { q: 'step 2' });
    expect(searchRes.data.items.some((m) => m.content.includes('Proposal step 2'))).toBe(true);

    // Read receipts
    const readRes = await bobClient.messages.markConversationRead(convId);
    expect(readRes.data.readCount).toBe(5);
    const convAfterRead = await bobClient.messages.getConversation(convId);
    expect(convAfterRead.data.unreadCount).toBe(0);

    // Edit & React & Soft Delete
    const targetMsgId = page1.data.items[0].id;
    const edited = await aliceClient.messages.editMessage(targetMsgId, 'Proposal step 4 (revised)');
    expect(edited.data.isEdited).toBe(true);
    expect(edited.data.content).toBe('Proposal step 4 (revised)');

    // Bob cannot edit Alice's message
    await expect(bobClient.messages.editMessage(targetMsgId, 'Hijacked')).rejects.toThrow();

    // Reaction
    const reacted = await bobClient.messages.addReaction(targetMsgId, '🚀');
    expect(reacted.data.reactions.find((r) => r.emoji === '🚀')?.count).toBe(1);

    // Soft delete hides content
    const deleted = await aliceClient.messages.deleteMessage(targetMsgId);
    expect(deleted.data.isDeleted).toBe(true);
    expect(deleted.data.content).toBe('[Message deleted]');

    // Reconnect test: Bob socket connects, joins, sends message & receives ack
    const bobSock = await connectUserSocket(bobToken);
    await emitAck(bobSock, SOCKET_EVENTS.JOIN_CONVERSATION, { conversationId: convId });
    bobSock.disconnect();
    const reconnectedBob = await connectUserSocket(bobToken);
    await emitAck(reconnectedBob, SOCKET_EVENTS.JOIN_CONVERSATION, { conversationId: convId });
    const postReconnectAck = await emitAck<MessageItem>(reconnectedBob, SOCKET_EVENTS.SEND_MESSAGE, {
      conversationId: convId,
      content: 'Back online and ready.',
    });
    expect(postReconnectAck.ok).toBe(true);

    // Archive & Delete from personal view
    const archived = await bobClient.messages.archiveConversation(convId, true);
    expect(archived.data.isArchived).toBe(true);
    await bobClient.messages.deleteConversationForMe(convId);
    const bobInbox = await bobClient.messages.listConversations({ archived: true });
    expect(bobInbox.data.items.some((c) => c.id === convId)).toBe(false);
    // Alice still retains her conversation view
    const aliceInbox = await aliceClient.messages.listConversations({});
    expect(aliceInbox.data.items.some((c) => c.id === convId)).toBe(true);
  });

  it('enforces admin moderation permissions, audit-logged privileged inspection, suspension, and rate limiting', async () => {
    const {
      aliceId,
      aliceToken,
      bobId,
      bobToken,
      aliceClient,
      bobClient,
      adminClient,
    } = await seedActors();

    const conv = await aliceClient.messages.createOrGetDirectConversation(bobId);
    const badMsg = await bobClient.messages.sendMessage(conv.data.id, {
      content: 'Click external suspicious link now',
    });

    // Alice reports Bob's message
    const reportRes = await aliceClient.messages.reportMessage(
      badMsg.data.id,
      'Phishing attempt',
      'Suspicious unsolicited link',
    );
    expect(reportRes.data.status).toBe('OPEN');

    // Non-admin user cannot access admin messaging endpoints
    await expect(aliceClient.admin.listMessageReports('OPEN')).rejects.toThrow();

    // Super Admin views analytics and inspects context (records mandatory audit log)
    const analytics = await adminClient.admin.getMessagingAnalytics();
    expect(analytics.data.openMessageReports).toBe(1);

    const inspected = await adminClient.admin.inspectReportedConversation(reportRes.data.id);
    expect(inspected.data.contextMessages.some((m) => m.id === badMsg.data.id)).toBe(true);

    const auditLogs = await AdminAuditLogModel.find({
      action: 'ADMIN_PRIVILEGED_MESSAGE_ACCESS',
      targetId: reportRes.data.id,
    });
    expect(auditLogs).toHaveLength(1);

    // Super Admin suspends Bob's messaging privileges & resolves report
    await adminClient.admin.setMessagingPrivilege(bobId, true, 'Confirmed phishing attempt');
    const resolved = await adminClient.admin.resolveMessageReport(
      reportRes.data.id,
      'ACTION_TAKEN',
      'Sender suspended',
    );
    expect(resolved.data.status).toBe('ACTION_TAKEN');

    // Suspended Bob cannot send messages via REST or Socket.IO
    await expect(
      bobClient.messages.sendMessage(conv.data.id, { content: 'Should fail' }),
    ).rejects.toThrow();
    const bobSock = await connectUserSocket(bobToken);
    const sockSendAfterSuspend = await emitAck(bobSock, SOCKET_EVENTS.SEND_MESSAGE, {
      conversationId: conv.data.id,
      content: 'Should also fail on socket',
    });
    expect(sockSendAfterSuspend.ok).toBe(false);

    // Rate limiting check for Alice REST send endpoint
    process.env.ENABLE_TEST_MESSAGE_RATE_LIMIT = '1';
    process.env.RATE_LIMIT_MESSAGE_MAX = '2';
    try {
      const app = createApp();
      await request(app)
        .post(`/api/v1/messages/conversations/${conv.data.id}/messages`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ content: 'Rate check 1' })
        .expect(201);
      await request(app)
        .post(`/api/v1/messages/conversations/${conv.data.id}/messages`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ content: 'Rate check 2' })
        .expect(201);
      const blocked = await request(app)
        .post(`/api/v1/messages/conversations/${conv.data.id}/messages`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ content: 'Rate check 3 - should be rate limited' });
      expect(blocked.status).toBe(429);
      expect(blocked.body.code).toBe('MESSAGE_RATE_LIMIT_EXCEEDED');
    } finally {
      delete process.env.ENABLE_TEST_MESSAGE_RATE_LIMIT;
      delete process.env.RATE_LIMIT_MESSAGE_MAX;
    }

    // Silence unused var warning for aliceId if any
    expect(aliceId).toBeTruthy();
  });
});
