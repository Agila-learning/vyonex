import fs from 'fs';
import http from 'http';
import path from 'path';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { ProjectModel } from '../src/modules/projects/models/project.model';
import { ProjectApplicationModel } from '../src/modules/projects/models/projectApplication.model';
import { ProjectCollaboratorModel } from '../src/modules/projects/models/projectCollaborator.model';
import { ProjectConfigModel } from '../src/modules/projects/models/projectConfig.model';
import { ProjectInvitationModel } from '../src/modules/projects/models/projectInvitation.model';
import { ProjectMilestoneModel } from '../src/modules/projects/models/projectMilestone.model';
import { ProjectReportModel } from '../src/modules/projects/models/projectReport.model';
import { ProjectSavedItemModel } from '../src/modules/projects/models/projectSavedItem.model';
import { ProjectTaskModel } from '../src/modules/projects/models/projectTask.model';
import { ProjectUpdateModel } from '../src/modules/projects/models/projectUpdate.model';
import { RoleModel } from '../src/modules/roles/role.model';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverUrl = '';

describe('VYONEX Backend Phase 3 Project Marketplace Integration Tests (MongoDB Atlas)', () => {
  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          serverUrl = `http://127.0.0.1:${addr.port}/api/v1`;
          process.env.PUBLIC_BASE_URL = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await teardownAtlasTestEnvironment();
    const uploadDir = path.resolve(process.cwd(), '.test-uploads');
    if (fs.existsSync(uploadDir)) {
      fs.rmSync(uploadDir, { recursive: true, force: true });
    }
  });

  beforeEach(async () => {
    const models = [
      UserModel,
      ProfileModel,
      RefreshTokenModel,
      AdminAuditLogModel,
      NotificationModel,
      ProjectModel,
      ProjectApplicationModel,
      ProjectInvitationModel,
      ProjectCollaboratorModel,
      ProjectTaskModel,
      ProjectMilestoneModel,
      ProjectUpdateModel,
      ProjectSavedItemModel,
      ProjectReportModel,
      ProjectConfigModel,
    ];
    for (const model of models) {
      await model.deleteMany({});
    }
    // Ensure fresh Phase 3 role permissions on roles collection
    await RoleModel.deleteMany({});
  });

  async function seedActors() {
    const app = createApp();
    const ownerReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Vikram Founder',
        email: 'vikram.owner@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.PROJECT_OWNER, ACCOUNT_ROLES.COMPANY_OWNER],
      });

    const freelancerReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Meera Dev',
        email: 'meera.dev@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER],
      });

    const outsiderReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Karan Outsider',
        email: 'karan.outsider@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.INFLUENCER],
      });

    const adminHash = await bcrypt.hash('AdminPass123!', 10);
    await UserModel.create({
      fullName: 'Project Governance Admin',
      email: 'proj.admin@vyonex.io',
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
      .send({ email: 'proj.admin@vyonex.io', password: 'AdminPass123!' });

    return {
      app,
      ownerId: ownerReg.body.data.user.id as string,
      ownerToken: ownerReg.body.data.tokens.accessToken as string,
      freelancerId: freelancerReg.body.data.user.id as string,
      freelancerToken: freelancerReg.body.data.tokens.accessToken as string,
      outsiderId: outsiderReg.body.data.user.id as string,
      outsiderToken: outsiderReg.body.data.tokens.accessToken as string,
      adminToken: adminLogin.body.data.tokens.accessToken as string,
    };
  }

  it('creates drafts, publishes, discovers with filters, enforces private access, and deletes/archives projects', async () => {
    const { app, ownerToken, freelancerToken, outsiderToken } = await seedActors();

    // 1. Create Draft project (private until published)
    const draftRes = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'NextGen Logistics ERP Platform',
        shortDescription: 'Building a scalable B2B logistics coordination suite.',
        detailedDescription:
          'We need full-stack TypeScript developers and a UI designer to build a multi-warehouse tracking MVP.',
        category: 'Technology & Software',
        industry: 'Logistics',
        requiredSkills: ['TypeScript', 'React Native', 'Node.js'],
        location: { city: 'Bengaluru', country: 'India' },
        workMode: 'REMOTE',
        budgetRange: { min: 50000, max: 150000, currency: 'INR' },
        compensationType: 'FIXED_BUDGET',
        expectedDuration: '3 months',
        collaboratorsNeeded: 3,
        requiredRoles: ['DEVELOPER', 'DESIGNER'],
        experienceLevel: 'INTERMEDIATE',
        visibility: 'PUBLIC',
        status: 'DRAFT',
      });
    expect(draftRes.status).toBe(201);
    expect(draftRes.body.data.status).toBe('DRAFT');
    const projectId = draftRes.body.data.id as string;

    // 2. Non-owner cannot view DRAFT project
    const draftForbidden = await request(app)
      .get(`/api/v1/projects/${projectId}`)
      .set('Authorization', `Bearer ${freelancerToken}`);
    expect(draftForbidden.status).toBe(403);

    // 3. Publish project & upload attachment
    const pubRes = await request(app)
      .patch(`/api/v1/projects/${projectId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'PUBLISHED' });
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.status).toBe('PUBLISHED');

    const attachRes = await request(app)
      .post(`/api/v1/projects/${projectId}/attachments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('file', Buffer.from('%PDF-1.4 mock scope doc'), {
        filename: 'scope.pdf',
        contentType: 'application/pdf',
      });
    expect(attachRes.status).toBe(201);
    expect(attachRes.body.data.name).toBe('scope.pdf');

    // 4. Discovery search & filters
    const discoverMatch = await request(app)
      .get('/api/v1/projects?section=seeking_freelancers&q=Logistics&workMode=REMOTE')
      .set('Authorization', `Bearer ${freelancerToken}`);
    expect(discoverMatch.status).toBe(200);
    expect(discoverMatch.body.data.items.length).toBe(1);
    expect(discoverMatch.body.data.items[0].id).toBe(projectId);

    const discoverEmpty = await request(app)
      .get('/api/v1/projects?section=seeking_investors')
      .set('Authorization', `Bearer ${freelancerToken}`);
    expect(discoverEmpty.status).toBe(200);
    expect(discoverEmpty.body.data.items.length).toBe(0);

    // 5. Non-owner cannot delete project
    const badDelete = await request(app)
      .delete(`/api/v1/projects/${projectId}`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(badDelete.status).toBe(403);

    // 6. Owner deletes unused draft/published project
    const secondDraft = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Temporary Idea Project',
        shortDescription: 'Testing project deletion flow cleanly.',
        detailedDescription: 'Detailed explanation of temporary project to verify deletion.',
        category: 'Other',
        expectedDuration: '1 month',
        requiredRoles: ['BUSINESS_PARTNER'],
        status: 'DRAFT',
      });
    const delRes = await request(app)
      .delete(`/api/v1/projects/${secondDraft.body.data.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.deleted).toBe(true);
  });

  it('enforces proposal submission, duplicate prevention, status transitions, workspace tasks, milestones, and notifications', async () => {
    const {
      app,
      ownerToken,
      freelancerId,
      freelancerToken,
      outsiderId,
      outsiderToken,
    } = await seedActors();

    const projRes = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'FinTech Compliance Dashboard',
        shortDescription: 'Build compliance reporting for Indian SMEs.',
        detailedDescription:
          'We are seeking an experienced developer and consultant to deliver a compliance web app.',
        category: 'Finance & Investment',
        requiredSkills: ['TypeScript', 'MongoDB'],
        workMode: 'REMOTE',
        budgetRange: { min: 40000, max: 90000, currency: 'INR' },
        compensationType: 'FIXED_BUDGET',
        expectedDuration: '6 weeks',
        collaboratorsNeeded: 2,
        requiredRoles: ['DEVELOPER', 'CONSULTANT'],
        status: 'PUBLISHED',
      });
    const projectId = projRes.body.data.id as string;

    // 1. Freelancer submits proposal
    const applyRes = await request(app)
      .post(`/api/v1/projects/${projectId}/applications`)
      .set('Authorization', `Bearer ${freelancerToken}`)
      .send({
        appliedRole: 'DEVELOPER',
        introduction: 'I have built 4 production FinTech dashboards in TypeScript and MongoDB.',
        relevantExperience: '5 years full-stack SaaS and payment reconciliation engineering.',
        portfolioLinks: ['https://github.com/meeradev'],
        expectedCompensation: 'INR 75,000',
        availability: 'Immediate, 30 hrs/week',
      });
    expect(applyRes.status).toBe(201);
    const appId = applyRes.body.data.id as string;

    // 2. Duplicate application blocked
    const dupApply = await request(app)
      .post(`/api/v1/projects/${projectId}/applications`)
      .set('Authorization', `Bearer ${freelancerToken}`)
      .send({
        appliedRole: 'CONSULTANT',
        introduction: 'Applying again as consultant role for testing duplicate rule.',
        relevantExperience: 'Consulting background in compliance workflows.',
        availability: 'Immediate',
      });
    expect(dupApply.status).toBe(409);

    // 3. Outsider cannot modify freelancer's application or view project applications
    const outsiderEditApp = await request(app)
      .patch(`/api/v1/projects/applications/${appId}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ expectedCompensation: 'INR 100' });
    expect(outsiderEditApp.status).toBe(403);

    const outsiderListApps = await request(app)
      .get(`/api/v1/projects/${projectId}/applications`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderListApps.status).toBe(403);

    // 4. Freelancer cannot access workspace before acceptance
    const preWorkspace = await request(app)
      .get(`/api/v1/projects/${projectId}/workspace`)
      .set('Authorization', `Bearer ${freelancerToken}`);
    expect(preWorkspace.status).toBe(403);

    // 5. Owner shortlists -> accepts proposal (adds freelancer to workspace!)
    const shortlistRes = await request(app)
      .patch(`/api/v1/projects/applications/${appId}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'SHORTLISTED', ownerNotes: 'Strong TypeScript portfolio' });
    expect(shortlistRes.status).toBe(200);
    expect(shortlistRes.body.data.status).toBe('SHORTLISTED');

    const acceptRes = await request(app)
      .patch(`/api/v1/projects/applications/${appId}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'ACCEPTED', ownerNotes: 'Welcome aboard' });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.status).toBe('ACCEPTED');

    // 6. Outsider still denied workspace; freelancer now granted workspace access!
    const outsiderWs = await request(app)
      .get(`/api/v1/projects/${projectId}/workspace`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderWs.status).toBe(403);

    const freelancerWs = await request(app)
      .get(`/api/v1/projects/${projectId}/workspace`)
      .set('Authorization', `Bearer ${freelancerToken}`);
    expect(freelancerWs.status).toBe(200);
    expect(freelancerWs.body.data.members.length).toBe(2);

    // 7. Owner creates & assigns task; freelancer advances task status
    const taskRes = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Build GST Ledger API',
        priority: 'HIGH',
        assignedToId: freelancerId,
      });
    expect(taskRes.status).toBe(201);
    const taskId = taskRes.body.data.id as string;

    const taskUpdate = await request(app)
      .patch(`/api/v1/projects/${projectId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${freelancerToken}`)
      .send({ status: 'COMPLETED' });
    expect(taskUpdate.status).toBe(200);
    expect(taskUpdate.body.data.status).toBe('COMPLETED');

    // 8. Milestone workflow: owner creates -> freelancer submits -> freelancer blocked from approving -> owner approves -> owner records external payment ref
    const msRes = await request(app)
      .post(`/api/v1/projects/${projectId}/milestones`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Phase 1 API Delivery',
        amount: 35000,
        currency: 'INR',
        assignedMemberId: freelancerId,
        deliverables: 'GST endpoints and tests',
      });
    expect(msRes.status).toBe(201);
    const msId = msRes.body.data.id as string;

    const msSubmit = await request(app)
      .patch(`/api/v1/projects/${projectId}/milestones/${msId}`)
      .set('Authorization', `Bearer ${freelancerToken}`)
      .send({ status: 'SUBMITTED', submissionNotes: 'All tests passing' });
    expect(msSubmit.status).toBe(200);

    const msSelfApprove = await request(app)
      .patch(`/api/v1/projects/${projectId}/milestones/${msId}`)
      .set('Authorization', `Bearer ${freelancerToken}`)
      .send({ status: 'APPROVED' });
    expect(msSelfApprove.status).toBe(403);

    const msApprove = await request(app)
      .patch(`/api/v1/projects/${projectId}/milestones/${msId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'APPROVED', approvalNotes: 'Verified deliverable' });
    expect(msApprove.status).toBe(200);

    const msPaid = await request(app)
      .patch(`/api/v1/projects/${projectId}/milestones/${msId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        status: 'PAID',
        paymentProvider: 'MANUAL_RECORD',
        externalPaymentRef: 'UTR-20261222-7741',
      });
    expect(msPaid.status).toBe(200);
    expect(msPaid.body.data.status).toBe('PAID');
    expect(msPaid.body.data.paymentTrackingStatus).toBe('CONFIRMED_EXTERNALLY');

    // 9. Notifications created for owner & freelancer
    const [ownerNotifs, devNotifs] = await Promise.all([
      request(app).get('/api/v1/notifications').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/v1/notifications').set('Authorization', `Bearer ${freelancerToken}`),
    ]);
    expect(ownerNotifs.body.data.items.some((n: { type: string }) => n.type === 'PROPOSAL_RECEIVED')).toBe(true);
    expect(ownerNotifs.body.data.items.some((n: { type: string }) => n.type === 'MILESTONE_SUBMITTED')).toBe(true);
    expect(devNotifs.body.data.items.some((n: { type: string }) => n.type === 'PROPOSAL_ACCEPTED')).toBe(true);
    expect(devNotifs.body.data.items.some((n: { type: string }) => n.type === 'TASK_ASSIGNED')).toBe(true);
    expect(devNotifs.body.data.items.some((n: { type: string }) => n.type === 'MILESTONE_APPROVED')).toBe(true);

    // 10. Collaboration invitation flow
    const invRes = await request(app)
      .post(`/api/v1/projects/${projectId}/invitations`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ inviteeId: outsiderId, role: 'MARKETING_PARTNER', message: 'Join our GTM team' });
    expect(invRes.status).toBe(201);
    const respondInv = await request(app)
      .post(`/api/v1/projects/invitations/${invRes.body.data.id}/respond`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ accept: true });
    expect(respondInv.status).toBe(200);
    expect(respondInv.body.data.status).toBe('ACCEPTED');
  });

  it('enforces admin moderation, privilege suspension, report resolution, config updates, and shared api-client access', async () => {
    const { app, ownerId, ownerToken, freelancerToken, adminToken } = await seedActors();

    const projRes = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Suspicious Fast Returns Scheme',
        shortDescription: 'Testing project reporting and admin removal governance.',
        detailedDescription: 'Detailed body for moderation and reporting integration verification.',
        category: 'Other',
        expectedDuration: '2 weeks',
        requiredRoles: ['INVESTOR'],
        status: 'PUBLISHED',
      });
    const projectId = projRes.body.data.id as string;

    // Report project
    const reportRes = await request(app)
      .post(`/api/v1/projects/${projectId}/reports`)
      .set('Authorization', `Bearer ${freelancerToken}`)
      .send({ reason: 'Misleading investment claims', details: 'Unverified financial promises' });
    expect(reportRes.status).toBe(201);

    // Non-admin blocked from admin project endpoints
    const nonAdmin = await request(app)
      .get('/api/v1/admin/projects')
      .set('Authorization', `Bearer ${freelancerToken}`);
    expect(nonAdmin.status).toBe(403);

    // Admin removes project, resolves report, suspends owner's publishing privilege
    const removeRes = await request(app)
      .post(`/api/v1/admin/projects/${projectId}/remove`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Violates VYONEX business integrity policy' });
    expect(removeRes.status).toBe(200);
    expect(removeRes.body.data.status).toBe('REMOVED');

    const resolveRes = await request(app)
      .patch(`/api/v1/admin/projects/reports/${reportRes.body.data.id}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ACTION_TAKEN', resolutionNotes: 'Project removed' });
    expect(resolveRes.status).toBe(200);

    const suspendRes = await request(app)
      .patch(`/api/v1/admin/users/${ownerId}/project-privileges`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ suspended: true, reason: 'Policy violation' });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.projectPublishingSuspended).toBe(true);

    // Suspended owner cannot publish a new public project
    const blockedPublish = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Blocked New Project',
        shortDescription: 'Should be rejected because publishing is suspended.',
        detailedDescription: 'Detailed explanation of project blocked by admin suspension.',
        category: 'Other',
        expectedDuration: '1 month',
        requiredRoles: ['DEVELOPER'],
        status: 'PUBLISHED',
      });
    expect(blockedPublish.status).toBe(403);

    // Admin analytics & shared @vyonex/api-client check
    const adminClient = new VyonexApiClient({
      baseUrl: serverUrl,
      tokenStorage: new MemoryTokenStorage(),
    });
    await adminClient.admin.login({ email: 'proj.admin@vyonex.io', password: 'AdminPass123!' });
    const analytics = await adminClient.admin.getProjectAnalytics();
    expect(analytics.data.removedProjects).toBe(1);
    const cfg = await adminClient.admin.updateProjectConfig({ requireVerifiedToPublish: true });
    expect(cfg.data.requireVerifiedToPublish).toBe(true);
  });
});
