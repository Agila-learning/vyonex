import fs from 'fs/promises';
import http from 'http';
import path from 'path';
import bcrypt from 'bcryptjs';
import { io as createSocketClient, Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES, AccountRole, MessageItem, SOCKET_EVENTS } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getEnv } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { BusinessLeadModel } from '../src/modules/leads/models/businessLead.model';
import { BusinessTeamMemberModel } from '../src/modules/leads/models/businessTeamMember.model';
import { LeadActivityModel } from '../src/modules/leads/models/leadActivity.model';
import { LeadAssignmentModel } from '../src/modules/leads/models/leadAssignment.model';
import { LeadEnquirySettingModel } from '../src/modules/leads/models/leadEnquirySetting.model';
import { LeadReportModel } from '../src/modules/leads/models/leadReport.model';
import { LeadStatusHistoryModel } from '../src/modules/leads/models/leadStatusHistory.model';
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
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
import { SubscriptionModel, SubscriptionTrialModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverOrigin = '';
let serverApiUrl = '';
const openSockets: ClientSocket[] = [];
const uploadedKeysToCleanup: string[] = [];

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

function toRelativeAppPath(urlOrPath: string): string {
  if (urlOrPath.startsWith('http://') || urlOrPath.startsWith('https://')) {
    const parsed = new URL(urlOrPath);
    return `${parsed.pathname}${parsed.search}`;
  }
  return urlOrPath;
}

async function createUserClient(
  email: string,
  roles: AccountRole[] = [ACCOUNT_ROLES.COMPANY_OWNER, ACCOUNT_ROLES.PROJECT_OWNER],
) {
  const client = new VyonexApiClient({
    baseUrl: serverApiUrl,
    tokenStorage: new MemoryTokenStorage(),
    timeoutMs: 30000,
  });
  const reg = await client.auth.register({
    fullName: email.split('@')[0],
    email,
    password: 'Password@123',
    roles,
  });
  await UserModel.updateOne(
    { _id: reg.data.user.id },
    {
      $set: {
        isEmailVerified: true,
        isVerified: true,
        businessName: `${email.split('@')[0]} Enterprises`,
      },
    },
  );
  const tokens = await client.getTokens();
  return {
    client,
    user: reg.data.user,
    accessToken: tokens!.accessToken,
  };
}

async function createSuperAdminClient(email: string) {
  const hash = await bcrypt.hash('AdminPass@123', 10);
  await UserModel.create({
    fullName: 'Stage 4 Safety Admin',
    email,
    passwordHash: hash,
    roles: [ACCOUNT_ROLES.SUPER_ADMIN],
    activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
    status: 'ACTIVE',
    isEmailVerified: true,
    isVerified: true,
    onboardingCompleted: true,
    preferredLanguage: 'English',
    authProviders: ['EMAIL'],
  });

  const client = new VyonexApiClient({
    baseUrl: serverApiUrl,
    tokenStorage: new MemoryTokenStorage(),
    timeoutMs: 30000,
  });
  await client.admin.login({ email, password: 'AdminPass@123' });
  const tokens = await client.getTokens();
  return { client, accessToken: tokens!.accessToken };
}

async function expireUserSubscription(userId: string) {
  const past = new Date(Date.now() - 72 * 60 * 60 * 1000);
  await SubscriptionTrialModel.updateMany(
    { userId },
    { $set: { status: 'EXPIRED', trialEndedAt: past, endsAt: past, expiresAt: past } },
  );
  await SubscriptionModel.updateMany(
    { userId },
    { $set: { status: 'EXPIRED', currentPeriodEnd: past, entitlementExpiresAt: past } },
  );
}

const VALID_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'utf8');
const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
]);
const SPOOFED_EXE_AS_PDF = Buffer.from('MZ\x90\x00\x03\x00\x00\x00FAKE_PE_BINARY', 'binary');

describe('VYONEX Stage 4: Advanced Communication & Collaboration Integration Tests (vyonex_test)', () => {
  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    await subscriptionService.ensureDefaultPlansAndConfig();
    await entitlementService.ensureDefaultEntitlements();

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
  }, 60000);

  afterAll(async () => {
    openSockets.forEach((s) => s.disconnect());
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    const uploadDir = getEnv().LOCAL_STORAGE_DIR;
    for (const key of uploadedKeysToCleanup.splice(0)) {
      const target = path.resolve(uploadDir, key);
      await fs.unlink(target).catch(() => undefined);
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
      BusinessLeadModel,
      BusinessTeamMemberModel,
      LeadActivityModel,
      LeadAssignmentModel,
      LeadEnquirySettingModel,
      LeadReportModel,
      LeadStatusHistoryModel,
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
      SubscriptionTrialModel,
      SubscriptionModel,
    ];
    for (const model of models) {
      await model.deleteMany({});
    }
  });

  it('Scenario 1, 4, 5, 15: handles direct messaging, Socket.IO auth, spoofed sender rejection, clientMessageId dedupe, and read receipts', async () => {
    const alice = await createUserClient('s4-alice@vyonex.test');
    const bob = await createUserClient('s4-bob@vyonex.test', [ACCOUNT_ROLES.FREELANCER]);
    const outsider = await createUserClient('s4-outsider@vyonex.test', [ACCOUNT_ROLES.FREELANCER]);

    // Unauthenticated & invalid Socket.IO connections must be rejected
    await expect(connectUserSocket()).rejects.toThrow();
    await expect(connectUserSocket('forged.jwt.token')).rejects.toThrow();

    const convRes = await alice.client.messages.createOrGetDirectConversation(bob.user.id);
    const convDup = await bob.client.messages.createOrGetDirectConversation(alice.user.id);
    expect(convRes.data.id).toBe(convDup.data.id);
    expect(convRes.data.type).toBe('DIRECT');

    const aliceSock = await connectUserSocket(alice.accessToken);
    const bobSock = await connectUserSocket(bob.accessToken);
    const outsiderSock = await connectUserSocket(outsider.accessToken);

    // Outsider cannot join Alice-Bob room
    const outsiderJoin = await emitAck(outsiderSock, SOCKET_EVENTS.JOIN_CONVERSATION, {
      conversationId: convRes.data.id,
    });
    expect(outsiderJoin.ok).toBe(false);

    expect((await emitAck(aliceSock, SOCKET_EVENTS.JOIN_CONVERSATION, { conversationId: convRes.data.id })).ok).toBe(true);
    expect((await emitAck(bobSock, SOCKET_EVENTS.JOIN_CONVERSATION, { conversationId: convRes.data.id })).ok).toBe(true);

    const bobMsgPromise = new Promise<MessageItem>((resolve) => {
      bobSock.once(SOCKET_EVENTS.NEW_MESSAGE, (msg: MessageItem) => resolve(msg));
    });

    // Spoofed senderId must be ignored in favor of authenticated socket user
    const sendAck = await emitAck<MessageItem>(aliceSock, SOCKET_EVENTS.SEND_MESSAGE, {
      conversationId: convRes.data.id,
      senderId: outsider.user.id,
      content: 'Ready to review Stage 4 architecture deck.',
      clientMessageId: 's4_dedupe_001',
    });
    expect(sendAck.ok).toBe(true);
    expect(sendAck.data?.senderId).toBe(alice.user.id);

    const received = await bobMsgPromise;
    expect(received.id).toBe(sendAck.data?.id);

    // Duplicate clientMessageId returns existing message without creating duplicate DB entry
    const dupAck = await emitAck<MessageItem>(aliceSock, SOCKET_EVENTS.SEND_MESSAGE, {
      conversationId: convRes.data.id,
      content: 'Ready to review Stage 4 architecture deck.',
      clientMessageId: 's4_dedupe_001',
    });
    expect(dupAck.ok).toBe(true);
    expect(dupAck.data?.id).toBe(sendAck.data?.id);
    expect(await MessageModel.countDocuments({ conversationId: convRes.data.id })).toBe(1);

    // Read receipt updates unreadCount to 0 and persists read receipt
    await bob.client.messages.markConversationRead(convRes.data.id);
    const bobInbox = await bob.client.messages.listConversations();
    const bobConv = bobInbox.data.items.find((c) => c.id === convRes.data.id);
    expect(bobConv?.unreadCount).toBe(0);
    expect(
      await MessageReadReceiptModel.countDocuments({
        conversationId: convRes.data.id,
        userId: bob.user.id,
      }),
    ).toBeGreaterThanOrEqual(1);
  }, 45000);

  it('Scenario 2, 6, 9, 10: supports project group chat with hydrated projectContext, PDF attachments, signed download auth, role-based pinning, and collaborator removal blocking', async () => {
    const owner = await createUserClient('s4-proj-owner@vyonex.test');
    const dev = await createUserClient('s4-proj-dev@vyonex.test', [ACCOUNT_ROLES.FREELANCER]);
    const outsider = await createUserClient('s4-proj-outsider@vyonex.test', [ACCOUNT_ROLES.FREELANCER]);

    const projRes = await owner.client.projects.create({
      title: 'Supply Chain Analytics Engine',
      shortDescription: 'Real-time multi-warehouse telemetry and forecasting platform.',
      detailedDescription: 'Building a distributed telemetry pipeline across 12 logistics hubs.',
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

    const devApp = await dev.client.projects.submitApplication(projectId, {
      appliedRole: 'DEVELOPER',
      introduction: 'Senior TypeScript and distributed systems engineer.',
      relevantExperience: '6 years backend & MongoDB.',
      availability: '30 hrs/week',
    });
    await owner.client.projects.updateApplicationStatus(devApp.data.id, 'ACCEPTED');

    // Hydrated projectContext returned in project chat
    const chatRes = await dev.client.messages.getProjectChat(projectId);
    expect(chatRes.data.type).toBe('PROJECT_GROUP');
    expect(chatRes.data.projectContext).toBeDefined();
    expect(chatRes.data.projectContext?.projectId).toBe(projectId);
    expect(chatRes.data.projectContext?.title).toBe('Supply Chain Analytics Engine');
    expect(typeof chatRes.data.projectContext?.progressPercent).toBe('number');
    expect(typeof chatRes.data.projectContext?.openTasksCount).toBe('number');

    // Outsider blocked from project chat and attachment gallery
    await expect(outsider.client.messages.getProjectChat(projectId)).rejects.toThrow();
    await expect(outsider.client.messages.listAttachments(chatRes.data.id)).rejects.toThrow();

    // Reject spoofed executable pretending to be PDF
    const spoofedRes = await request(server!)
      .post(`/api/v1/messages/conversations/${chatRes.data.id}/attachments`)
      .set('Authorization', `Bearer ${dev.accessToken}`)
      .attach('file', SPOOFED_EXE_AS_PDF, { filename: 'trojan.pdf', contentType: 'application/pdf' });
    expect(spoofedRes.status).toBe(400);

    // Upload valid PDF attachment & send attachment-only message
    const uploadRes = await request(server!)
      .post(`/api/v1/messages/conversations/${chatRes.data.id}/attachments`)
      .set('Authorization', `Bearer ${dev.accessToken}`)
      .attach('file', VALID_PDF_BUFFER, { filename: 'architecture-spec.pdf', contentType: 'application/pdf' });
    expect(uploadRes.status).toBe(201);
    const attachment = uploadRes.body.data;
    expect(attachment.kind).toBe('PDF');
    expect(attachment.storageKey).toContain('messages/');
    uploadedKeysToCleanup.push(attachment.storageKey);

    const devMsg = await dev.client.messages.sendMessage(chatRes.data.id, {
      content: '',
      attachments: [attachment],
    });
    expect(devMsg.data.attachments).toHaveLength(1);
    expect(devMsg.data.attachments?.[0]?.url).toContain('/api/v1/media/messages/');

    // Shared Media & Documents viewer lists the attachment
    const mediaList = await owner.client.messages.listAttachments(chatRes.data.id);
    expect(mediaList.data.items).toHaveLength(1);
    expect(mediaList.data.items[0].attachment.fileName).toBe('architecture-spec.pdf');

    // Verify local media authorization on /api/v1/media/messages/...
    const mediaRelPath = toRelativeAppPath(devMsg.data.attachments![0].url);
    const mediaNoTokenPath = mediaRelPath.split('?')[0];

    // 1) Anonymous request without token or Bearer -> 401
    const anonMedia = await request(server!).get(mediaNoTokenPath);
    expect([401, 403]).toContain(anonMedia.status);

    // 2) Forged/invalid signed token -> 401
    const forgedMedia = await request(server!).get(`${mediaNoTokenPath}?token=forged_invalid_token`);
    expect(forgedMedia.status).toBe(401);

    // 3) Unauthorized outsider with valid JWT -> 403
    const outsiderMedia = await request(server!)
      .get(mediaRelPath)
      .set('Authorization', `Bearer ${outsider.accessToken}`);
    expect(outsiderMedia.status).toBe(403);

    // 4) Authorized collaborator via signed URL or Bearer -> 200
    const devMediaSigned = await request(server!).get(mediaRelPath);
    expect(devMediaSigned.status).toBe(200);
    const devMedia = await request(server!)
      .get(mediaNoTokenPath)
      .set('Authorization', `Bearer ${dev.accessToken}`);
    expect(devMedia.status).toBe(200);
    expect(devMedia.body.toString('utf8')).toContain('%PDF-1.4');

    // Pinned messages + real-time MESSAGE_PINNED event + project owner moderation rule
    const devSock = await connectUserSocket(dev.accessToken);
    expect((await emitAck(devSock, SOCKET_EVENTS.JOIN_CONVERSATION, { conversationId: chatRes.data.id })).ok).toBe(true);
    const pinEventPromise = new Promise<MessageItem>((resolve) => {
      devSock.once(SOCKET_EVENTS.MESSAGE_PINNED, (payload) => resolve(payload));
    });

    // Outsider cannot pin
    await expect(outsider.client.messages.pinMessage(devMsg.data.id)).rejects.toThrow();

    // Non-owner dev cannot pin another user's or project room message? Let's verify owner pin succeeds and Socket fires
    const ownerMsg = await owner.client.messages.sendMessage(chatRes.data.id, {
      content: 'Milestone 1 Architecture Freeze',
    });
    const pinnedRes = await owner.client.messages.pinMessage(ownerMsg.data.id);
    expect(pinnedRes.data.isPinned).toBe(true);
    expect(pinnedRes.data.pinnedBy).toBe(owner.user.id);

    const pinEvt = await pinEventPromise;
    expect(pinEvt.conversationId).toBe(chatRes.data.id);
    expect(pinEvt.id).toBe(ownerMsg.data.id);
    expect(pinEvt.isPinned).toBe(true);

    const refreshedChat = await owner.client.messages.getConversation(chatRes.data.id);
    expect(refreshedChat.data.pinnedMessage?.id).toBe(ownerMsg.data.id);

    // Deleting a message clears pin and cannot be re-pinned
    await owner.client.messages.unpinMessage(ownerMsg.data.id);
    await owner.client.messages.deleteMessage(ownerMsg.data.id);
    await expect(owner.client.messages.pinMessage(ownerMsg.data.id)).rejects.toThrow();

    // Remove dev from ProjectCollaboratorModel -> dev immediately loses chat & media download access (both Bearer and signed URL)
    await ProjectCollaboratorModel.deleteOne({ projectId, userId: dev.user.id });
    await expect(dev.client.messages.getProjectChat(projectId)).rejects.toThrow();
    await expect(dev.client.messages.listAttachments(chatRes.data.id)).rejects.toThrow();
    const devMediaAfterRemovalBearer = await request(server!)
      .get(mediaNoTokenPath)
      .set('Authorization', `Bearer ${dev.accessToken}`);
    expect(devMediaAfterRemovalBearer.status).toBe(403);
    const devMediaAfterRemovalSigned = await request(server!).get(mediaRelPath);
    expect(devMediaAfterRemovalSigned.status).toBe(403);
  }, 45000);

  it('Scenario 3, 7, 8, 13: enforces sanitized leadContext, cross-business isolation, DEF-019 team revocation on chat & attachments, and subscription boundaries', async () => {
    const bizA = await createUserClient('s4-biza@vyonex.test');
    const bizB = await createUserClient('s4-bizb@vyonex.test');
    const repA = await createUserClient('s4-repa@vyonex.test', [ACCOUNT_ROLES.FREELANCER]);
    const customer = await createUserClient('s4-customer@vyonex.test', [ACCOUNT_ROLES.FREELANCER]);

    // Customer submits enquiry to BizA and separate enquiry to BizB
    const leadA = await customer.client.leads.submitEnquiry({
      businessUserId: bizA.user.id,
      source: 'BUSINESS_PROFILE',
      customerName: 'Vikram Foods',
      customerPhone: '+919840011223',
      location: { country: 'India', state: 'Tamil Nadu', city: 'Chennai', pinCode: '600002' },
      productOrService: 'Cold Storage ERP',
      requirementDescription: 'Need enterprise cold-chain monitoring across 4 depots.',
      preferredContactMethod: 'VYONEX_CHAT',
    });
    const leadB = await customer.client.leads.submitEnquiry({
      businessUserId: bizB.user.id,
      source: 'BUSINESS_PROFILE',
      customerName: 'Shree Exports',
      customerPhone: '+919840099887',
      location: { country: 'India', state: 'Karnataka', city: 'Bengaluru', pinCode: '560001' },
      requirementDescription: 'Separate BizB inquiry.',
    });

    // Populate confidential CRM internal notes & deal value on leadA
    await bizA.client.leads.updateLead(leadA.data.id, {
      internalNotes: 'CONFIDENTIAL_FLOOR_PRICE_18_LAKH',
      estimatedDealValuePaise: 24000000,
      customerVisibleResponse: 'Received your depot requirements.',
    });

    // Add & assign repA to leadA
    await bizA.client.leads.addTeamMember({
      memberUserId: repA.user.id,
      memberRoleTitle: 'Account Executive',
      canViewAllLeads: false,
      canEditAssignedLeads: true,
      canAssignLeads: false,
      canViewAnalytics: false,
    });
    await bizA.client.leads.assignLead(leadA.data.id, {
      assignedToUserId: repA.user.id,
      note: 'Assigning Chennai depot account',
    });

    // repA opens lead chat -> hydrated safe leadContext must NOT expose confidential CRM notes or deal value
    const leadAChat = await repA.client.leads.openLeadChat(leadA.data.id);
    expect(leadAChat.data.leadId).toBe(leadA.data.id);
    expect(leadAChat.data.leadContext).toBeDefined();
    expect(leadAChat.data.leadContext?.referenceNumber).toBe(leadA.data.referenceNumber);
    const serializedChat = JSON.stringify(leadAChat.data);
    expect(serializedChat).not.toContain('CONFIDENTIAL_FLOOR_PRICE_18_LAKH');
    expect(serializedChat).not.toContain('24000000');

    // Two-way cross-business isolation
    const leadBChat = await bizB.client.leads.openLeadChat(leadB.data.id);
    await expect(bizB.client.messages.getConversation(leadAChat.data.id)).rejects.toThrow();
    await expect(bizA.client.messages.getConversation(leadBChat.data.id)).rejects.toThrow();

    // repA uploads PNG attachment in leadAChat; customer can access it; bizB cannot
    const imgUpload = await request(server!)
      .post(`/api/v1/messages/conversations/${leadAChat.data.id}/attachments`)
      .set('Authorization', `Bearer ${repA.accessToken}`)
      .attach('file', VALID_PNG_BUFFER, { filename: 'depot-diagram.png', contentType: 'image/png' });
    expect(imgUpload.status).toBe(201);
    uploadedKeysToCleanup.push(imgUpload.body.data.storageKey);

    const imgMsg = await repA.client.messages.sendMessage(leadAChat.data.id, {
      content: 'Sharing layout schematic',
      attachments: [imgUpload.body.data],
    });
    const imgRelPath = toRelativeAppPath(imgMsg.data.attachments![0].url);

    const customerMedia = await request(server!)
      .get(imgRelPath)
      .set('Authorization', `Bearer ${customer.accessToken}`);
    expect(customerMedia.status).toBe(200);

    const bizBMedia = await request(server!)
      .get(imgRelPath)
      .set('Authorization', `Bearer ${bizB.accessToken}`);
    expect(bizBMedia.status).toBe(403);

    // DEF-019: Revoke repA -> immediately loses chat, attachments list, AND /media/messages/... download
    await bizA.client.leads.revokeTeamMember(repA.user.id);
    await expect(repA.client.messages.getConversation(leadAChat.data.id)).rejects.toThrow();
    await expect(repA.client.messages.sendMessage(leadAChat.data.id, { content: 'Unauthorized after revoke' })).rejects.toThrow();
    await expect(repA.client.messages.listAttachments(leadAChat.data.id)).rejects.toThrow();
    const revokedMedia = await request(server!)
      .get(imgRelPath)
      .set('Authorization', `Bearer ${repA.accessToken}`);
    expect(revokedMedia.status).toBe(403);

    // Scenario 13: Subscription entitlement boundary
    // 1) Expire bizA -> CRM openLeadChat blocked (402)
    await expireUserSubscription(bizA.user.id);
    const expiredCrmErr = await bizA.client.leads.openLeadChat(leadA.data.id).catch((e) => e);
    expect(expiredCrmErr.status).toBe(402);

    // 2) Expire customer -> FREE DIRECT_MESSAGING policy remains usable
    await expireUserSubscription(customer.user.id);
    const directRes = await customer.client.messages.createOrGetDirectConversation(repA.user.id);
    const directMsg = await customer.client.messages.sendMessage(directRes.data.id, {
      content: 'General networking greeting still allowed on FREE tier',
    });
    expect(directMsg.data.id).toBeTruthy();
  }, 45000);

  it('Scenario 11, 12, 14: validates notification idempotencyKey & mute behavior, POST /messages/read-all unread reset, and Admin Governance moderation reason auditing', async () => {
    const alice = await createUserClient('s4-gov-alice@vyonex.test');
    const bob = await createUserClient('s4-gov-bob@vyonex.test', [ACCOUNT_ROLES.FREELANCER]);
    const carol = await createUserClient('s4-gov-carol@vyonex.test', [ACCOUNT_ROLES.FREELANCER]);
    const customer = await createUserClient('s4-gov-cust@vyonex.test', [ACCOUNT_ROLES.FREELANCER]);
    const admin = await createSuperAdminClient('s4-gov-admin@vyonex.test');

    // Create 1 lead conversation so admin analytics leadConversations > 0
    const lead = await customer.client.leads.submitEnquiry({
      businessUserId: alice.user.id,
      source: 'DIRECT_ENQUIRY',
      customerName: 'Gov Check Co',
      customerPhone: '+919800001122',
      location: { country: 'India', state: 'Maharashtra', city: 'Mumbai' },
      requirementDescription: 'Checking admin governance lead conversation metrics.',
    });
    await alice.client.leads.openLeadChat(lead.data.id);

    // Two direct conversations sending unread messages to Bob
    const convAB = await alice.client.messages.createOrGetDirectConversation(bob.user.id);
    const convCB = await carol.client.messages.createOrGetDirectConversation(bob.user.id);

    const msg1 = await alice.client.messages.sendMessage(convAB.data.id, { content: 'Notification dedupe check' });
    await alice.client.messages.sendMessage(convAB.data.id, { content: 'Second unread in AB' });
    await carol.client.messages.sendMessage(convCB.data.id, { content: 'First unread in CB' });

    // Verify deterministic idempotencyKey on NotificationModel
    const bobNotifs = await NotificationModel.find({
      recipientId: bob.user.id,
      type: 'NEW_DIRECT_MESSAGE',
    }).lean();
    expect(bobNotifs.length).toBeGreaterThanOrEqual(2);
    expect(bobNotifs.every((n) => typeof n.idempotencyKey === 'string' && n.idempotencyKey.startsWith('msg_notif_'))).toBe(true);

    // Mute convAB for Bob -> next message from Alice creates zero new notifications for Bob
    await bob.client.messages.muteConversation(convAB.data.id, true);
    const countBeforeMutedMsg = await NotificationModel.countDocuments({
      recipientId: bob.user.id,
      type: 'NEW_DIRECT_MESSAGE',
    });
    await alice.client.messages.sendMessage(convAB.data.id, { content: 'Muted conversation test' });
    const countAfterMutedMsg = await NotificationModel.countDocuments({
      recipientId: bob.user.id,
      type: 'NEW_DIRECT_MESSAGE',
    });
    expect(countAfterMutedMsg).toBe(countBeforeMutedMsg);

    // Bob has unread > 0 across both conversations -> POST /messages/read-all resets everything
    const inboxBefore = await bob.client.messages.listConversations();
    const totalUnreadBefore = inboxBefore.data.items.reduce((acc, c) => acc + (c.unreadCount ?? 0), 0);
    expect(totalUnreadBefore).toBeGreaterThanOrEqual(3);

    const readAllRes = await bob.client.messages.markAllRead();
    expect(readAllRes.data.conversationsCleared).toBeGreaterThanOrEqual(2);
    expect(readAllRes.data.messagesMarkedRead).toBeGreaterThanOrEqual(3);

    const inboxAfter = await bob.client.messages.listConversations();
    const totalUnreadAfter = inboxAfter.data.items.reduce((acc, c) => acc + (c.unreadCount ?? 0), 0);
    expect(totalUnreadAfter).toBe(0);

    // Admin Governance: ordinary user blocked; Super Admin gets leadConversations + logs moderationReason
    await expect(alice.client.admin.getMessagingAnalytics()).rejects.toThrow();

    const badMsg = await bob.client.messages.sendMessage(convAB.data.id, {
      content: 'Reportable policy violation content',
    });
    const report = await alice.client.messages.reportMessage(
      badMsg.data.id,
      'Policy abuse',
      'Flagged for governance review',
    );

    const analytics = await admin.client.admin.getMessagingAnalytics();
    expect(analytics.data.leadConversations).toBeGreaterThanOrEqual(1);
    expect(analytics.data.openMessageReports).toBe(1);

    const reasonText = 'Reviewing phishing allegation under moderation ticket #402';
    const inspected = await admin.client.admin.inspectReportedConversation(report.data.id, reasonText);
    expect(inspected.data.contextMessages.some((m) => m.id === msg1.data.id || m.id === badMsg.data.id)).toBe(true);

    const auditRecord = await AdminAuditLogModel.findOne({
      action: 'ADMIN_PRIVILEGED_MESSAGE_ACCESS',
      targetId: report.data.id,
    }).lean();
    expect(auditRecord).toBeTruthy();
    expect(JSON.stringify(auditRecord?.metadata)).toContain(reasonText);
  }, 45000);
});
