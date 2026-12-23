import fs from 'fs';
import http from 'http';
import path from 'path';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import {
  ACCOUNT_ROLES,
  TranscriptSegment,
  TranslationLanguageCode,
} from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { AppError } from '../src/common/errors/AppError';
import { resetEnvCache } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { RoleModel } from '../src/modules/roles/role.model';
import { roleService } from '../src/modules/roles/role.service';
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
import { SubscriptionEntitlementModel } from '../src/modules/subscriptions/models/planAndConfig.model';
import { SubscriptionTrialModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { VideoModel } from '../src/modules/videos/video.model';
import {
  VideoDubbedAudioAssetModel,
  VideoSubtitleAssetModel,
  VideoTranslationReportModel,
  VideoTranslationUsageModel,
} from '../src/modules/videoTranslations/models/assetsUsageAndReports.model';
import {
  VideoTranscriptModel,
  VideoTranscriptVersionModel,
  VideoTranslationModel,
  VideoTranslationSegmentModel,
} from '../src/modules/videoTranslations/models/transcriptsAndTranslations.model';
import {
  VideoTranslationJobModel,
  VideoTranslationProviderConfigModel,
} from '../src/modules/videoTranslations/models/translationConfigAndJobs.model';
import { setTranslationProviderOverrides } from '../src/modules/videoTranslations/providers/providerRegistry';
import { validateSubtitleContent } from '../src/modules/videoTranslations/subtitleFormatter';
import { ensureDefaultTranslationConfig } from '../src/modules/videoTranslations/translationConfig.service';
import {
  flushTranslationQueueForTests,
  recoverStaleTranslationJobs,
  stopTranslationWorkerLoop,
} from '../src/modules/videoTranslations/translationQueue.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverUrl = '';
let serverApiUrl = '';

const mockControl = {
  detectedLang: 'TA' as TranslationLanguageCode,
  confidence: 0.92,
  simulateRateLimitOnce: false,
  segments: [
    {
      segmentId: 'seg_1',
      index: 0,
      startMs: 0,
      endMs: 2500,
      text: 'வணக்கம் VYONEX founders, today we scale our B2B SaaS to ₹10 Crore ARR.',
      confidence: 0.94,
    },
    {
      segmentId: 'seg_2',
      index: 1,
      startMs: 2600,
      endMs: 5200,
      text: 'Enterprise partnerships drive predictable revenue across Chennai and Bengaluru.',
      confidence: 0.91,
    },
  ] as TranscriptSegment[],
};

const TRANSLATION_FIXTURES: Record<TranslationLanguageCode, string[]> = {
  EN: [
    'Hello VYONEX founders, today we scale our B2B SaaS to ₹10 Crore ARR.',
    'Enterprise partnerships drive predictable revenue across Chennai and Bengaluru.',
  ],
  TA: [
    'வணக்கம் VYONEX நிறுவனர்களே, இன்று எங்கள் B2B SaaS-ஐ ₹10 கோடி ARR-க்கு உயர்த்துகிறோம்.',
    'சென்னை மற்றும் பெங்களூருவில் நிறுவன கூட்டாண்மைகள் நிலையான வருவாயை உருவாக்குகின்றன.',
  ],
  HI: [
    'नमस्ते VYONEX संस्थापकों, आज हम अपने B2B SaaS को ₹10 करोड़ ARR तक बढ़ा रहे हैं।',
    'चेन्नई और बेंगलुरु में एंटरप्राइज साझेदारी स्थिर राजस्व लाती है।',
  ],
  TE: [
    'నమస్కారం VYONEX వ్యవస్థాపకులారా, ఈరోజు మేము మా B2B SaaS ను ₹10 కోట్ల ARR కు పెంచుతున్నాము.',
    'చెన్నై మరియు బెంగళూరులో ఎంటర్‌ప్రైజ్ భాగస్వామ్యాలు స్థిరమైన ఆదాయాన్ని అందిస్తాయి.',
  ],
  KN: [
    'ನಮಸ್ಕಾರ VYONEX ಸ್ಥಾಪಕರೇ, ಇಂದು ನಾವು ನಮ್ಮ B2B SaaS ಅನ್ನು ₹10 ಕೋಟಿ ARR ಗೆ ವಿಸ್ತರಿಸುತ್ತಿದ್ದೇವೆ.',
    'ಚೆನ್ನೈ ಮತ್ತು ಬೆಂಗಳೂರಿನಲ್ಲಿ ಎಂಟರ್‌ಪ್ರೈಸ್ ಪಾಲುದಾರಿಕೆಗಳು ಸ್ಥಿರ ಆದಾಯವನ್ನು ತರುತ್ತವೆ.',
  ],
  ML: [
    'നമസ്കാരം VYONEX സ്ഥാപകരേ, ഇന്ന് ഞങ്ങൾ B2B SaaS ₹10 കോടി ARR-ലേക്ക് വളർത്തുന്നു.',
    'ചെന്നൈയിലും ബെംഗളൂരുവിലും എന്റർപ്രൈസ് പങ്കാളിത്തം സ്ഥിരമായ വരുമാനം നൽകുന്നു.',
  ],
  MR: [
    'नमस्कार VYONEX संस्थापकांनो, आज आपण आपले B2B SaaS ₹10 कोटी ARR पर्यंत वाढवत आहोत.',
    'चेन्नई आणि बेंगळुरूमध्ये एंटरप्राइझ भागीदारी स्थिर महसूल देतात.',
  ],
  UR: [
    'سلام VYONEX بانیوں، آج ہم اپنے B2B SaaS کو ₹10 کروڑ ARR تک بڑھا رہے ہیں۔',
    'چنئی اور بنگلور میں انٹرپرائز شراکت داری مستحکم آمدنی فراہم کرتی ہے۔',
  ],
  BN: [
    'নমস্কার VYONEX প্রতিষ্ঠাতাগণ, আজ আমরা আমাদের B2B SaaS ₹10 কোটি ARR-এ নিয়ে যাচ্ছি।',
    'চেন্নাই ও বেঙ্গালুরুতে এন্টারপ্রাইজ অংশীদারিত্ব স্থিতিশীল আয় নিশ্চিত করে।',
  ],
  GU: [
    'નમસ્તે VYONEX સ્થાપકો, આજે આપણે આપણા B2B SaaS ને ₹10 કરોડ ARR સુધી લઈ જઈએ છીએ.',
    'ચેન્નાઈ અને બેંગલુરુમાં એન્ટરપ્રાઈઝ ભાગીદારી સ્થિર આવક લાવે છે.',
  ],
  PA: [
    'ਸਤ ਸ੍ਰੀ ਅਕਾਲ VYONEX ਸੰਸਥਾਪਕੋ, ਅੱਜ ਅਸੀਂ ਆਪਣੇ B2B SaaS ਨੂੰ ₹10 ਕਰੋੜ ARR ਤੱਕ ਵਧਾ ਰਹੇ ਹਾਂ।',
    'ਚੇਨਈ ਅਤੇ ਬੈਂਗਲੁਰੂ ਵਿੱਚ ਐਂਟਰਪ੍ਰਾਈਜ਼ ਸਾਂਝੇਦਾਰੀ ਸਥਿਰ ਆਮਦਨ ਦਿੰਦੀ ਹੈ।',
  ],
};

function installDeterministicMockProviders(): void {
  setTranslationProviderOverrides({
    audioProcessing: {
      name: 'MOCK_AUDIO',
      async extractAudioFromVideo({ outputAudioPath }) {
        await fs.promises.writeFile(outputAudioPath, Buffer.from('ID3_MOCK_EXTRACTED_MP3_AUDIO'));
        return { durationSeconds: 42, sampleRateHz: 16000, channels: 1, sizeBytes: 12000 };
      },
      async assembleDubbedAudioTrack({ outputAudioPath, totalDurationSeconds }) {
        const buf = Buffer.from('ID3_MOCK_DUBBED_MASTER_MP3_STREAM_VALID');
        await fs.promises.writeFile(outputAudioPath, buf);
        return { audioBuffer: buf, durationSeconds: totalDurationSeconds, sizeBytes: buf.length };
      },
    },
    languageDetection: {
      name: 'MOCK_DETECTOR',
      async detectLanguage() {
        return {
          languageCode: mockControl.detectedLang,
          confidence: mockControl.confidence,
          mixedLanguagesDetected: ['EN'],
          providerName: 'MOCK_DETECTOR',
        };
      },
    },
    speechToText: {
      name: 'MOCK_STT',
      async transcribeAudio() {
        return {
          detectedLanguageCode: mockControl.detectedLang,
          confidence: mockControl.confidence,
          segments: mockControl.segments,
          fullText: mockControl.segments.map((s) => s.text).join(' '),
          providerName: 'MOCK_STT',
          providerJobId: 'stt_mock_001',
          costUsdCents: 2,
        };
      },
    },
    translation: {
      name: 'MOCK_TRANSLATOR',
      async translateSegments({ targetLanguageCode, segments }) {
        if (mockControl.simulateRateLimitOnce) {
          mockControl.simulateRateLimitOnce = false;
          throw new AppError({
            message: 'Simulated provider 429 rate limit',
            statusCode: 429,
            code: 'PROVIDER_RATE_LIMITED',
          });
        }
        const bank = TRANSLATION_FIXTURES[targetLanguageCode];
        let charCount = 0;
        const translated = segments.map((s, idx) => {
          const out = bank[idx] ?? `[${targetLanguageCode}] ${s.text}`;
          charCount += s.text.length + out.length;
          return {
            segmentId: s.segmentId,
            index: s.index,
            startMs: s.startMs,
            endMs: s.endMs,
            sourceText: s.text,
            translatedText: out,
          };
        });
        return {
          segments: translated,
          providerName: 'MOCK_TRANSLATOR',
          characterCount: charCount,
          costUsdCents: 1,
        };
      },
    },
    textToSpeech: {
      name: 'MOCK_TTS',
      async synthesizeSpeech({ text, languageCode, voiceProfile }) {
        return {
          audioBuffer: Buffer.from(`MOCK_TTS_${languageCode}_${text.slice(0, 12)}`),
          mimeType: 'audio/mpeg',
          voiceLabel: `mock-${voiceProfile.toLowerCase()}`,
          providerName: 'MOCK_TTS',
          characterCount: text.length,
          costUsdCents: 3,
        };
      },
    },
  });
}

describe('VYONEX Phase 6B AI Multilingual Video Translation & Dubbing Integration Tests', () => {
  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    resetEnvCache();
    installDeterministicMockProviders();

    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          serverUrl = `http://127.0.0.1:${addr.port}`;
          serverApiUrl = `${serverUrl}/api/v1`;
          process.env.PUBLIC_BASE_URL = serverUrl;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    stopTranslationWorkerLoop();
    setTranslationProviderOverrides(null);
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
    mockControl.detectedLang = 'TA';
    mockControl.confidence = 0.92;
    mockControl.simulateRateLimitOnce = false;

    const models = [
      UserModel,
      RefreshTokenModel,
      AdminAuditLogModel,
      NotificationModel,
      RoleModel,
      VideoModel,
      SubscriptionTrialModel,
      SubscriptionEntitlementModel,
      VideoTranslationProviderConfigModel,
      VideoTranslationJobModel,
      VideoTranscriptModel,
      VideoTranscriptVersionModel,
      VideoTranslationModel,
      VideoTranslationSegmentModel,
      VideoSubtitleAssetModel,
      VideoDubbedAudioAssetModel,
      VideoTranslationUsageModel,
      VideoTranslationReportModel,
    ];
    for (const model of models) {
      await model.deleteMany({});
    }
    await roleService.ensureDefaultRolesAndPermissions();
    await subscriptionService.ensureDefaultPlansAndConfig();
    await entitlementService.ensureDefaultEntitlements();
    await ensureDefaultTranslationConfig();
  });

  async function createUserAndVideo(email: string) {
    const tokenStorage = new MemoryTokenStorage();
    const client = new VyonexApiClient({ baseUrl: serverApiUrl, tokenStorage });
    const reg = await client.auth.register({
      fullName: 'Tamil SaaS Founder',
      email,
      password: 'Password@123',
      roles: [ACCOUNT_ROLES.CONTENT_CREATOR],
      preferredLanguage: 'Tamil',
    });

    const draft = await client.videos.createDraft({
      title: 'B2B SaaS Growth Playbook in Tamil',
      description: 'Scaling recurring enterprise SaaS revenue in India.',
      category: 'Startup Ideas',
      hashtags: ['saas', 'b2b'],
      originalLanguage: 'Tamil',
      durationSeconds: 42,
    });

    const tokens = await tokenStorage.getTokens();
    await request(serverUrl)
      .post(`/api/v1/videos/${draft.data.id}/upload`)
      .set('Authorization', `Bearer ${tokens!.accessToken}`)
      .attach('video', Buffer.from('FAKE_MP4_CONTAINER_BYTES'), {
        filename: 'pitch.mp4',
        contentType: 'video/mp4',
      });

    return { client, user: reg.data.user, videoId: draft.data.id };
  }

  async function createAdminClient() {
    const passHash = await bcrypt.hash('Admin@12345', 10);
    await UserModel.create({
      fullName: 'Super Admin',
      email: 'superadmin6b@vyonex.in',
      passwordHash: passHash,
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
      preferredLanguage: 'English',
      authProviders: ['EMAIL'],
    });
    const login = await request(serverUrl)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'superadmin6b@vyonex.in', password: 'Admin@12345' });
    const adminClient = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
    });
    await adminClient.setTokens(login.body.data.tokens);
    return adminClient;
  }

  it('1. Exposes all 11 languages, detects mixed Tamil/English speech, generates valid Unicode VTT/SRT, Urdu RTL, and dubbed audio while gating unapproved videos', async () => {
    const { client: creatorClient, videoId } = await createUserAndVideo('creator1@vyonex.in');
    const { client: viewerClient } = await createUserAndVideo('viewer1@vyonex.in');
    const adminClient = await createAdminClient();

    // Lists all 11 languages
    const langsRes = await creatorClient.videoTranslations.listLanguages();
    expect(langsRes.data.map((l) => l.code)).toEqual([
      'EN', 'TA', 'HI', 'TE', 'KN', 'ML', 'MR', 'UR', 'BN', 'GU', 'PA',
    ]);

    // Enqueue Tamil -> EN, HI, UR subtitles + EN, HI dubbed audio asynchronously
    const jobRes = await creatorClient.videoTranslations.requestTranslation(videoId, {
      autoDetectLanguage: true,
      targetSubtitleLanguages: ['EN', 'HI', 'UR'],
      generateDubbedAudio: true,
      targetAudioLanguages: ['EN', 'HI'],
      style: 'PROFESSIONAL_BUSINESS',
      voiceProfile: 'PROFESSIONAL',
    });
    expect(jobRes.data.status).toBe('QUEUED');

    // Duplicate identical active request is rejected (409)
    await expect(
      creatorClient.videoTranslations.requestTranslation(videoId, {
        autoDetectLanguage: true,
        targetSubtitleLanguages: ['EN', 'HI', 'UR'],
        generateDubbedAudio: true,
        targetAudioLanguages: ['EN', 'HI'],
        style: 'PROFESSIONAL_BUSINESS',
        voiceProfile: 'PROFESSIONAL',
      }),
    ).rejects.toMatchObject({ status: 409, code: 'DUPLICATE_TRANSLATION_JOB' });

    // Run deterministic background worker pass
    await flushTranslationQueueForTests();

    const finishedJob = await creatorClient.videoTranslations.getJobById(jobRes.data.id);
    expect(finishedJob.data.status).toBe('COMPLETED');
    expect(finishedJob.data.detectedLanguageCode).toBe('TA');
    expect(finishedJob.data.audioDurationSeconds).toBe(42);

    // Public viewer CANNOT access subtitles or audio while original video is PENDING_REVIEW
    await expect(
      viewerClient.videoTranslations.getSubtitles(videoId, 'EN', 'VTT'),
    ).rejects.toMatchObject({ status: 403, code: 'VIDEO_NOT_PUBLIC' });
    await expect(
      viewerClient.videoTranslations.getDubbedAudio(videoId, 'EN'),
    ).rejects.toMatchObject({ status: 403, code: 'VIDEO_NOT_PUBLIC' });

    // Creator can inspect Hindi VTT + SRT + Urdu RTL + dubbed audio
    const hiVtt = await creatorClient.videoTranslations.getSubtitles(videoId, 'HI', 'VTT');
    expect(hiVtt.data.rtl).toBe(false);
    expect(hiVtt.data.content).toContain('नमस्ते VYONEX');
    expect(validateSubtitleContent(hiVtt.data.content, 'VTT').valid).toBe(true);

    const hiSrt = await creatorClient.videoTranslations.getSubtitles(videoId, 'HI', 'SRT');
    expect(validateSubtitleContent(hiSrt.data.content, 'SRT').valid).toBe(true);

    const urVtt = await creatorClient.videoTranslations.getSubtitles(videoId, 'UR', 'VTT');
    expect(urVtt.data.rtl).toBe(true);
    expect(urVtt.data.content).toContain('\u202B');
    expect(urVtt.data.content).toContain('بانیوں');

    const enAudio = await creatorClient.videoTranslations.getDubbedAudio(videoId, 'EN');
    expect(enAudio.data.audioUrl).toContain('/media/dubbed-audio/');
    expect(enAudio.data.aiGeneratedLabel).toContain('AI-generated');

    // Super Admin approves video -> viewer now gains access without re-translating
    await adminClient.admin.approveVideo(videoId, 'Approved business video');
    const pubSub = await viewerClient.videoTranslations.getSubtitles(videoId, 'EN', 'VTT');
    expect(pubSub.data.content).toContain('₹10 Crore ARR');
  });

  it('2. Tracks transcript versions, marks outdated translations on edit, supports low-confidence alert, retry on 429 rate limit, cancellation & worker restart recovery', async () => {
    const { client, videoId } = await createUserAndVideo('creator2@vyonex.in');
    mockControl.confidence = 0.48; // Trigger low-confidence notification
    mockControl.simulateRateLimitOnce = true;

    const job = await client.videoTranslations.requestTranslation(videoId, {
      autoDetectLanguage: true,
      targetSubtitleLanguages: ['EN'],
      generateDubbedAudio: false,
      targetAudioLanguages: [],
    });

    await flushTranslationQueueForTests();

    // First pass hit 429 -> scheduled retry with attempts = 1
    const afterRateLimit = await VideoTranslationJobModel.findById(job.data.id);
    expect(afterRateLimit?.status).toBe('QUEUED');
    expect(afterRateLimit?.errorCode).toBe('PROVIDER_RATE_LIMITED');
    expect(afterRateLimit?.attempts).toBe(1);

    // Simulate worker crash/restart stale lock recovery and run retry immediately
    await VideoTranslationJobModel.updateOne(
      { _id: job.data.id },
      { $set: { status: 'TRANSLATING', lockUntil: new Date(Date.now() - 60_000) } },
    );
    const recoveredCount = await recoverStaleTranslationJobs();
    expect(recoveredCount).toBe(1);

    await flushTranslationQueueForTests();
    const completed = await client.videoTranslations.getJobById(job.data.id);
    expect(completed.data.status).toBe('COMPLETED');
    expect(completed.data.requiresLanguageConfirmation).toBe(true);

    // Creator edits original transcript -> creates v2 and flags EN translation as OUTDATED
    const origTr = await client.videoTranslations.getTranscript(videoId);
    expect(origTr.data.activeVersion).toBe(1);

    await client.videoTranslations.updateTranscript(videoId, {
      sourceLanguageCode: 'TA',
      confirmDetectedLanguage: true,
      changeNote: 'Clarified ARR figure',
      segments: origTr.data.segments.map((s) => ({
        segmentId: s.segmentId,
        startMs: s.startMs,
        endMs: s.endMs,
        text: s.text.replace('₹10 Crore', '₹12 Crore'),
      })),
    });

    const versions = await client.videoTranslations.getTranscriptVersions(videoId);
    expect(versions.data).toHaveLength(2);
    expect(versions.data[0].versionNumber).toBe(2);

    const overview = await client.videoTranslations.getVideoTranslations(videoId);
    expect(overview.data.translations[0].status).toBe('OUTDATED');
    expect(overview.data.translations[0].isOutdated).toBe(true);

    // Creator directly edits translated EN subtitle and rebuilds VTT cleanly
    const updatedTr = await client.videoTranslations.updateTranslatedTranscript(videoId, 'EN', {
      regenerateAssets: true,
      segments: overview.data.translations[0].segments.map((s) => ({
        segmentId: s.segmentId,
        translatedText: s.translatedText.replace('₹10 Crore', '₹12 Crore'),
      })),
    });
    expect(updatedTr.data.provenance).toBe('USER_EDITED');
    expect(updatedTr.data.status).toBe('READY');

    // Enqueue a second job and cancel it before worker runs
    const job2 = await client.videoTranslations.requestTranslation(videoId, {
      autoDetectLanguage: false,
      sourceLanguageCode: 'TA',
      targetSubtitleLanguages: ['MR'],
    });
    const cancelled = await client.videoTranslations.cancelJob(job2.data.id);
    expect(cancelled.data.status).toBe('CANCELLED');
  });

  it('3. Enforces Phase 6A subscription quotas, unsupported language rules, viewer preferences, admin governance, and deletes derived assets with video', async () => {
    const { client, user, videoId } = await createUserAndVideo('freeuser@vyonex.in');
    const adminClient = await createAdminClient();

    // Expire free trial -> downgrades user to FREE tier (no audio dubbing allowed)
    await SubscriptionTrialModel.updateOne(
      { userId: user.id },
      { $set: { expiresAt: new Date(Date.now() - 3600 * 1000) } },
    );

    const usageFree = await client.videoTranslations.getMyUsage();
    expect(usageFree.data.tier).toBe('FREE');
    expect(usageFree.data.dubbingEnabledForTier).toBe(false);

    // Attempt audio dubbing on FREE tier -> 403 SUBSCRIPTION_ENTITLEMENT_REQUIRED
    await expect(
      client.videoTranslations.requestTranslation(videoId, {
        targetSubtitleLanguages: ['EN'],
        generateDubbedAudio: true,
        targetAudioLanguages: ['EN'],
      }),
    ).rejects.toMatchObject({ status: 403, code: 'SUBSCRIPTION_ENTITLEMENT_REQUIRED' });

    // Disable 'PA' in Admin Language Config -> requesting 'PA' fails cleanly (400)
    await adminClient.admin.updateTranslationLanguages([{ code: 'PA', isEnabled: false }]);
    await expect(
      client.videoTranslations.requestTranslation(videoId, {
        targetSubtitleLanguages: ['PA'],
      }),
    ).rejects.toMatchObject({ status: 400, code: 'UNSUPPORTED_TRANSLATION_LANGUAGE' });

    // Non-admin user blocked from Admin translation endpoints (403)
    await expect(client.admin.getTranslationAnalytics()).rejects.toMatchObject({ status: 403 });

    // Update & retrieve viewer language preferences
    const savedPrefs = await client.videoTranslations.updateMyLanguagePreferences({
      preferredSubtitleLanguage: 'TA',
      fallbackLanguage: 'EN',
      useTranslatedAudioByDefault: false,
    });
    expect(savedPrefs.data.preferredSubtitleLanguage).toBe('TA');

    // Run subtitle job on FREE tier (1 language within free limit) and verify admin report moderation
    await client.videoTranslations.requestTranslation(videoId, {
      targetSubtitleLanguages: ['EN'],
      generateDubbedAudio: false,
    });
    await flushTranslationQueueForTests();

    const trOverview = await client.videoTranslations.getVideoTranslations(videoId);
    const trId = trOverview.data.translations[0].id;

    // Report translation -> Admin resolves with disableTrack = true
    const report = await client.videoTranslations.reportTranslation(videoId, {
      translationId: trId,
      languageCode: 'EN',
      reason: 'Incorrect company name spelling',
    });
    expect(report.data.status).toBe('OPEN');

    const resolved = await adminClient.admin.resolveTranslationReport(report.data.id, {
      status: 'ACTION_TAKEN',
      resolutionNotes: 'Disabled faulty subtitle track pending regeneration',
      disableTrack: true,
    });
    expect(resolved.data.status).toBe('ACTION_TAKEN');

    const analytics = await adminClient.admin.getTranslationAnalytics();
    expect(analytics.data.completedJobs).toBe(1);

    // Deleting original video removes derived translation docs & storage objects cleanly
    await client.videos.remove(videoId);
    expect(await VideoTranscriptModel.countDocuments({ videoId })).toBe(0);
    expect(await VideoTranslationModel.countDocuments({ videoId })).toBe(0);
    expect(await VideoSubtitleAssetModel.countDocuments({ videoId })).toBe(0);
  });
});
