import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import type { MulticastMessage } from 'firebase-admin/messaging';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  ACCOUNT_ROLES,
  PROJECT_PARTICIPATION_ROLES,
  TranscriptSegment,
  TranslationLanguageCode,
} from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { EmailDispatchLogModel } from '../src/common/email/emailDispatchLog.model';
import { resetEnvCache } from '../src/config/env';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { CommentModel } from '../src/modules/interactions/comment.model';
import { DevicePushTokenModel } from '../src/modules/notifications/devicePushToken.model';
import { FcmPushProvider, setPushProviderOverride } from '../src/modules/notifications/fcmPushProvider';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { ProjectModel } from '../src/modules/projects/models/project.model';
import {
  RewardWalletModel,
} from '../src/modules/rewards/models/rewardWalletLedger.model';
import { SubscriptionEntitlementModel } from '../src/modules/subscriptions/models/planAndConfig.model';
import { SubscriptionTrialModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
import { UserModel } from '../src/modules/users/user.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { ModerationHistoryModel } from '../src/modules/videos/moderationHistory.model';
import {
  VideoDubbedAudioAssetModel,
  VideoSubtitleAssetModel,
  VideoTranslationUsageModel,
} from '../src/modules/videoTranslations/models/assetsUsageAndReports.model';
import {
  VideoTranscriptModel,
  VideoTranscriptVersionModel,
  VideoTranslationModel,
  VideoTranslationSegmentModel,
} from '../src/modules/videoTranslations/models/transcriptsAndTranslations.model';
import { VideoTranslationJobModel } from '../src/modules/videoTranslations/models/translationConfigAndJobs.model';
import { setTranslationProviderOverrides } from '../src/modules/videoTranslations/providers/providerRegistry';
import { ensureDefaultTranslationConfig } from '../src/modules/videoTranslations/translationConfig.service';
import {
  flushTranslationQueueForTests,
  stopTranslationWorkerLoop,
} from '../src/modules/videoTranslations/translationQueue.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const CLEAN_TAG = RUN_TAG.replace(/[^a-z0-9]/gi, '').slice(-8).toLowerCase();
const PHONE_SEED = String(Date.now()).slice(-7);
const ORIGINAL_ENV = { ...process.env };

function sha256Hex(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function makeMinimalMp4Buffer(): Buffer {
  return Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x18]),
    Buffer.from('ftypmp42'),
    Buffer.from([0x00, 0x00, 0x00, 0x00]),
    Buffer.from('mp42isom_stage12_test_stream'),
  ]);
}

const TAMIL_SEGMENTS: TranscriptSegment[] = [
  {
    segmentId: 'seg_1',
    index: 0,
    startMs: 0,
    endMs: 2600,
    text: 'வணக்கம் நண்பர்களே, இன்று VYONEX வணிக வளர்ச்சி பற்றி பேசுவோம்.',
    confidence: 0.95,
  },
  {
    segmentId: 'seg_2',
    index: 1,
    startMs: 2700,
    endMs: 5400,
    text: 'சென்னை மற்றும் கோயம்புத்தூர் தொழில்முனைவோருக்கு இது புதிய வாய்ப்பு.',
    confidence: 0.93,
  },
];

const MOCK_TRANSLATIONS: Partial<Record<TranslationLanguageCode, string[]>> = {
  EN: [
    'Hello friends, today let us talk about VYONEX business growth.',
    'This is a new opportunity for entrepreneurs in Chennai and Coimbatore.',
  ],
  HI: [
    'नमस्ते दोस्तों, आज हम VYONEX व्यवसाय विकास के बारे में बात करेंगे।',
    'चेन्नई और कोयंबटूर के उद्यमियों के लिए यह एक नया अवसर है।',
  ],
  TE: [
    'నమస్కారం స్నేహితులారా, ఈరోజు మనం VYONEX వ్యాపార వృద్ధి గురించి మాట్లాడుకుందాం.',
    'చెన్నై మరియు కోయంబత్తూర్ వ్యవస్థాపకులకు ఇది ఒక కొత్త అవకాశం.',
  ],
  ML: [
    'നമസ്കാരം സുഹൃത്തുക്കളേ, ഇന്ന് നമുക്ക് VYONEX ബിസിനസ്സ് വളർച്ചയെക്കുറിച്ച് സംസാരിക്കാം.',
    'ചെന്നൈയിലും കോയമ്പത്തൂരിലുമുള്ള സംരംഭകർക്ക് ഇതൊരു പുതിയ അവസരമാണ്.',
  ],
  TA: TAMIL_SEGMENTS.map((s) => s.text),
};

describe('Stage 12 Investigation: Real Device Issues & Tamil Translation (Isolated vyonex_test)', () => {
  const trackedUserIds: mongoose.Types.ObjectId[] = [];
  const trackedVideoIds: mongoose.Types.ObjectId[] = [];
  const trackedProjectIds: mongoose.Types.ObjectId[] = [];
  const trackedCommentIds: mongoose.Types.ObjectId[] = [];
  const trackedPushTokens: string[] = [];
  const trackedEmailHashes = new Set<string>();
  const trackedUploadFiles: string[] = [];

  function assertIsolatedGuards(): void {
    if (mongoose.connection.name !== 'vyonex_test') {
      throw new Error(`SAFETY ABORT: Expected vyonex_test, got ${mongoose.connection.name}`);
    }
    if (getActiveEmailProvider().providerName !== 'noop') {
      throw new Error(
        `SAFETY ABORT: Expected NoopEmailProvider, got ${getActiveEmailProvider().providerName}`,
      );
    }
  }

  function trackUser(id: string | mongoose.Types.ObjectId, email: string): mongoose.Types.ObjectId {
    const objId = typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
    if (!trackedUserIds.some((u) => u.equals(objId))) {
      trackedUserIds.push(objId);
    }
    trackedEmailHashes.add(sha256Hex(email.trim().toLowerCase()));
    return objId;
  }

  function installMockTranslationProviders(expectedSourceLang: TranslationLanguageCode = 'TA') {
    setTranslationProviderOverrides({
      audioProcessing: {
        name: 'MOCK_AUDIO',
        async extractAudioFromVideo({ outputAudioPath }) {
          await fs.promises.writeFile(outputAudioPath, Buffer.from('ID3_STAGE12_TAMIL_MP3'));
          return { durationSeconds: 18, sampleRateHz: 16000, channels: 1, sizeBytes: 4096 };
        },
        async assembleDubbedAudioTrack({ outputAudioPath, totalDurationSeconds }) {
          const buf = Buffer.from('ID3_STAGE12_DUBBED_MP3');
          await fs.promises.writeFile(outputAudioPath, buf);
          return { audioBuffer: buf, durationSeconds: totalDurationSeconds, sizeBytes: buf.length };
        },
      },
      languageDetection: {
        name: 'MOCK_DETECTOR',
        async detectLanguage() {
          return {
            languageCode: expectedSourceLang,
            confidence: 0.94,
            mixedLanguagesDetected: [],
            providerName: 'MOCK_DETECTOR',
          };
        },
      },
      speechToText: {
        name: 'MOCK_STT',
        async transcribeAudio() {
          return {
            detectedLanguageCode: expectedSourceLang,
            confidence: 0.94,
            segments: TAMIL_SEGMENTS,
            fullText: TAMIL_SEGMENTS.map((s) => s.text).join(' '),
            providerName: 'MOCK_STT',
            providerJobId: 'stt_stage12_ta',
            costUsdCents: 1,
          };
        },
      },
      translation: {
        name: 'MOCK_TRANSLATOR',
        async translateSegments({ targetLanguageCode, segments }) {
          const mapped = MOCK_TRANSLATIONS[targetLanguageCode] ?? segments.map((s) => s.text);
          let charCount = 0;
          const translated = segments.map((s, idx) => {
            const out = mapped[idx] ?? s.text;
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
            audioBuffer: Buffer.from(`ID3_TTS_${languageCode}_${text.slice(0, 12)}`),
            mimeType: 'audio/mpeg',
            voiceLabel: `mock-${voiceProfile.toLowerCase()}`,
            providerName: 'MOCK_TTS',
            characterCount: text.length,
            costUsdCents: 1,
          };
        },
      },
    });
  }

  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    assertIsolatedGuards();
    await subscriptionService.ensureDefaultPlansAndConfig();
    await entitlementService.ensureDefaultEntitlements();
    await ensureDefaultTranslationConfig();
    app = createApp();
  });

  afterEach(() => {
    setTranslationProviderOverrides(null);
    setPushProviderOverride(null);
    process.env = { ...ORIGINAL_ENV };
    process.env.NODE_ENV = 'test';
    process.env.STORAGE_PROVIDER = 'local';
    process.env.LOCAL_STORAGE_DIR = path.resolve(process.cwd(), '.test-uploads');
    resetEnvCache();
  });

  afterAll(async () => {
    stopTranslationWorkerLoop();
    assertIsolatedGuards();

    // Clean up ONLY exact tracked synthetic IDs and tracked files
    if (trackedVideoIds.length > 0) {
      await Promise.all([
        VideoTranslationSegmentModel.deleteMany({ videoId: { $in: trackedVideoIds } }),
        VideoSubtitleAssetModel.deleteMany({ videoId: { $in: trackedVideoIds } }),
        VideoDubbedAudioAssetModel.deleteMany({ videoId: { $in: trackedVideoIds } }),
        VideoTranslationModel.deleteMany({ videoId: { $in: trackedVideoIds } }),
        VideoTranslationJobModel.deleteMany({ videoId: { $in: trackedVideoIds } }),
        VideoTranscriptVersionModel.deleteMany({ videoId: { $in: trackedVideoIds } }),
        VideoTranscriptModel.deleteMany({ videoId: { $in: trackedVideoIds } }),
        ModerationHistoryModel.deleteMany({ videoId: { $in: trackedVideoIds } }),
        CommentModel.deleteMany({ videoId: { $in: trackedVideoIds } }),
        VideoModel.deleteMany({ _id: { $in: trackedVideoIds } }),
      ]);
    }
    if (trackedCommentIds.length > 0) {
      await CommentModel.deleteMany({ _id: { $in: trackedCommentIds } });
    }
    if (trackedProjectIds.length > 0) {
      await ProjectModel.deleteMany({ _id: { $in: trackedProjectIds } });
    }
    if (trackedPushTokens.length > 0) {
      await DevicePushTokenModel.deleteMany({ token: { $in: trackedPushTokens } });
    }
    if (trackedUserIds.length > 0) {
      await Promise.all([
        NotificationModel.deleteMany({ recipientId: { $in: trackedUserIds } }),
        VideoTranslationUsageModel.deleteMany({ userId: { $in: trackedUserIds } }),
        SubscriptionEntitlementModel.deleteMany({ userId: { $in: trackedUserIds } }),
        SubscriptionTrialModel.deleteMany({ userId: { $in: trackedUserIds } }),
        RewardWalletModel.deleteMany({ userId: { $in: trackedUserIds } }),
        RefreshTokenModel.deleteMany({ userId: { $in: trackedUserIds } }),
        ProfileModel.deleteMany({ userId: { $in: trackedUserIds } }),
        DevicePushTokenModel.deleteMany({ userId: { $in: trackedUserIds } }),
        UserModel.deleteMany({ _id: { $in: trackedUserIds } }),
      ]);
    }
    if (trackedEmailHashes.size > 0) {
      await EmailDispatchLogModel.deleteMany({
        recipientHash: { $in: Array.from(trackedEmailHashes) },
      });
    }
    for (const filePath of trackedUploadFiles) {
      await fs.promises.unlink(filePath).catch(() => {});
    }

    await teardownAtlasTestEnvironment();
  });

  async function registerSyntheticUser(suffix: string, roles: string[] = [ACCOUNT_ROLES.FREELANCER]) {
    assertIsolatedGuards();
    const email = `stage12.${suffix}.${CLEAN_TAG}@vyonex.test.local`;
    const phoneNum = `+9198${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: `Stage12 Synthetic ${suffix}`,
        email,
        password: 'Stage12!Password9',
        phoneNumber: phoneNum,
        preferredLanguage: 'Tamil',
        roles,
      });
    expect(res.status).toBe(201);
    const userId = res.body.data.user.id as string;
    trackUser(userId, email);
    return {
      userId,
      email,
      accessToken: res.body.data.tokens.accessToken as string,
      user: res.body.data.user,
    };
  }

  it('Issue 1 & Tamil Source: translates Tamil video to EN/HI/TE/ML, exposes same-language TA->TA passthrough, and reproduces failed translation notification when OPENAI_API_KEY is absent', async () => {
    installMockTranslationProviders('TA');
    const creator = await registerSyntheticUser('tamil.creator', [ACCOUNT_ROLES.CONTENT_CREATOR]);

    const draftRes = await request(app)
      .post('/api/v1/videos')
      .set('Authorization', `Bearer ${creator.accessToken}`)
      .send({
        title: 'Tamil Business Pitch Stage12',
        description: 'Testing Tamil original audio translation across Indian languages',
        category: 'Startup Ideas',
        originalLanguage: 'Tamil',
        durationSeconds: 18,
      });
    expect(draftRes.status).toBe(201);
    const videoId = draftRes.body.data.id as string;
    trackedVideoIds.push(new mongoose.Types.ObjectId(videoId));
    expect(draftRes.body.data.originalLanguage).toBe('Tamil');

    const uploadRes = await request(app)
      .post(`/api/v1/videos/${videoId}/upload`)
      .set('Authorization', `Bearer ${creator.accessToken}`)
      .attach('video', makeMinimalMp4Buffer(), {
        filename: 'tamil-pitch.mp4',
        contentType: 'video/mp4',
      });
    expect(uploadRes.status).toBe(200);
    if (uploadRes.body.data.videoUrl) {
      const storageDir =
        process.env.LOCAL_STORAGE_DIR || path.resolve(process.cwd(), '.test-uploads');
      const file = path.resolve(storageDir, 'videos', path.basename(uploadRes.body.data.videoUrl));
      trackedUploadFiles.push(file);
    }

    // Publish video directly for player/viewer testing in synthetic test DB
    await VideoModel.updateOne(
      { _id: videoId },
      { $set: { status: 'PUBLISHED', publishedAt: new Date() } },
    );

    // 1. Tamil -> English, Hindi, Telugu, Malayalam
    const reqRes = await request(app)
      .post(`/api/v1/videos/${videoId}/translations`)
      .set('Authorization', `Bearer ${creator.accessToken}`)
      .send({
        sourceLanguageCode: 'TA',
        autoDetectLanguage: false,
        targetSubtitleLanguages: ['EN', 'HI', 'TE', 'ML'],
        generateDubbedAudio: true,
        targetAudioLanguages: ['EN', 'HI', 'TE', 'ML'],
        confirmQuotaEstimate: true,
      });
    expect(reqRes.status).toBe(202);
    expect(reqRes.body.data.status).toBe('QUEUED');

    await flushTranslationQueueForTests();

    const listRes = await request(app)
      .get(`/api/v1/videos/${videoId}/translations`)
      .set('Authorization', `Bearer ${creator.accessToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.originalLanguage).toBe('Tamil');
    expect(listRes.body.data.originalLanguageCode).toBe('TA');
    const readyCodes = (listRes.body.data.translations as Array<{ targetLanguageCode: string; status: string; sourceLanguageCode: string }>)
      .filter((t) => t.status === 'READY')
      .map((t) => t.targetLanguageCode);
    expect(readyCodes.sort()).toEqual(['EN', 'HI', 'ML', 'TE']);
    for (const tr of listRes.body.data.translations) {
      expect(tr.sourceLanguageCode).toBe('TA');
    }

    // Track generated subtitle & audio local files for exact cleanup
    const [subDocs, audioDocs] = await Promise.all([
      VideoSubtitleAssetModel.find({ videoId }).lean(),
      VideoDubbedAudioAssetModel.find({ videoId }).lean(),
    ]);
    const storageDir =
      process.env.LOCAL_STORAGE_DIR || path.resolve(process.cwd(), '.test-uploads');
    for (const s of subDocs) {
      if (s.storageKey) trackedUploadFiles.push(path.resolve(storageDir, s.storageKey));
    }
    for (const a of audioDocs) {
      if (a.storageKey) trackedUploadFiles.push(path.resolve(storageDir, a.storageKey));
    }

    // Verify original video language metadata remains Tamil AND original-language subtitle track (TA) is discoverable & playable
    const vidDoc = await VideoModel.findById(videoId).lean();
    expect(vidDoc?.originalLanguage).toBe('Tamil');
    expect(vidDoc?.availableSubtitleLanguages?.sort()).toEqual(['EN', 'HI', 'ML', 'TA', 'TE']);

    const origTaSubRes = await request(app)
      .get(`/api/v1/videos/${videoId}/translations/TA/subtitles?format=VTT`)
      .set('Authorization', `Bearer ${creator.accessToken}`);
    expect(origTaSubRes.status).toBe(200);
    expect(origTaSubRes.body.data.languageCode).toBe('TA');
    expect(origTaSubRes.body.data.cues).toHaveLength(2);
    expect(origTaSubRes.body.data.content).toContain('வணக்கம் நண்பர்களே');

    // 2. DEF-S12-07: Same-language TA -> TA is rejected cleanly without creating an unnecessary job
    const jobsBeforeSameLang = await VideoTranslationJobModel.countDocuments({ videoId });
    const sameLangRes = await request(app)
      .post(`/api/v1/videos/${videoId}/translations`)
      .set('Authorization', `Bearer ${creator.accessToken}`)
      .send({
        sourceLanguageCode: 'TA',
        autoDetectLanguage: false,
        targetSubtitleLanguages: ['TA'],
        generateDubbedAudio: false,
      });
    expect(sameLangRes.status).toBe(400);
    expect(sameLangRes.body.code).toBe('SAME_LANGUAGE_TRANSLATION_NOT_REQUIRED');
    const jobsAfterSameLang = await VideoTranslationJobModel.countDocuments({ videoId });
    expect(jobsAfterSameLang).toBe(jobsBeforeSameLang);

    // 2b. DEF-S12-01: Per-target non-retryable provider error preserves exact errorCode & errorMessage
    setTranslationProviderOverrides({
      audioProcessing: {
        name: 'MOCK_AUDIO',
        async extractAudioFromVideo({ outputAudioPath }) {
          await fs.promises.writeFile(outputAudioPath, Buffer.from('ID3_STAGE12_TAMIL_MP3'));
          return { durationSeconds: 18, sampleRateHz: 16000, channels: 1, sizeBytes: 4096 };
        },
        async assembleDubbedAudioTrack({ outputAudioPath, totalDurationSeconds }) {
          const buf = Buffer.from('ID3_STAGE12_DUBBED_MP3');
          await fs.promises.writeFile(outputAudioPath, buf);
          return { audioBuffer: buf, durationSeconds: totalDurationSeconds, sizeBytes: buf.length };
        },
      },
      translation: {
        name: 'MOCK_TRANSLATOR_FAILING',
        async translateSegments() {
          const { AppError } = await import('../src/common/errors/AppError');
          throw new AppError({
            message: 'Translation provider returned malformed Tamil-to-Bengali payload',
            statusCode: 502,
            code: 'PROVIDER_ERROR',
          });
        },
      },
    });
    const targetFailRes = await request(app)
      .post(`/api/v1/videos/${videoId}/translations`)
      .set('Authorization', `Bearer ${creator.accessToken}`)
      .send({
        sourceLanguageCode: 'TA',
        autoDetectLanguage: false,
        targetSubtitleLanguages: ['BN'],
        generateDubbedAudio: false,
      });
    expect(targetFailRes.status).toBe(202);
    await flushTranslationQueueForTests();
    const targetFailJob = await VideoTranslationJobModel.findById(targetFailRes.body.data.id).lean();
    expect(targetFailJob?.status).toBe('FAILED');
    expect(targetFailJob?.errorCode).toBe('PROVIDER_ERROR');
    expect(targetFailJob?.errorMessage).toContain('malformed Tamil-to-Bengali payload');

    // 3. Reproduce real-world 'Translation failed' notification when OPENAI_API_KEY is absent
    setTranslationProviderOverrides({
      audioProcessing: {
        name: 'MOCK_AUDIO',
        async extractAudioFromVideo({ outputAudioPath }) {
          await fs.promises.writeFile(outputAudioPath, Buffer.from('ID3_STAGE12_FAIL_MP3'));
          return { durationSeconds: 18, sampleRateHz: 16000, channels: 1, sizeBytes: 4096 };
        },
        async assembleDubbedAudioTrack({ outputAudioPath, totalDurationSeconds }) {
          const buf = Buffer.from('ID3_STAGE12_UNUSED');
          await fs.promises.writeFile(outputAudioPath, buf);
          return { audioBuffer: buf, durationSeconds: totalDurationSeconds, sizeBytes: buf.length };
        },
      },
      // Leave translation/stt/tts un-mocked with missing OPENAI_API_KEY
    });
    delete process.env.OPENAI_API_KEY;
    resetEnvCache();

    // Clear existing transcript so STT runs and fails on missing OPENAI_API_KEY
    await VideoTranscriptModel.deleteOne({ videoId });
    const failReqRes = await request(app)
      .post(`/api/v1/videos/${videoId}/translations`)
      .set('Authorization', `Bearer ${creator.accessToken}`)
      .send({
        sourceLanguageCode: 'TA',
        autoDetectLanguage: false,
        targetSubtitleLanguages: ['KN'],
        generateDubbedAudio: false,
      });
    expect(failReqRes.status).toBe(202);
    const failJobId = failReqRes.body.data.id as string;
    await flushTranslationQueueForTests();

    const failedJob = await VideoTranslationJobModel.findById(failJobId).lean();
    expect(failedJob?.status).toBe('FAILED');
    expect(failedJob?.errorCode).toBe('AI_PROVIDER_NOT_CONFIGURED');

    const failNotifs = await NotificationModel.find({
      recipientId: creator.userId,
      type: 'TRANSLATION_JOB_FAILED',
    }).lean();
    expect(failNotifs.length).toBeGreaterThanOrEqual(2);
    expect(failNotifs.every((n) => n.title === 'Video Translation Failed')).toBe(true);
    expect(failNotifs.some((n) => n.message.includes('AI_PROVIDER_NOT_CONFIGURED'))).toBe(true);
    expect(failNotifs.some((n) => n.message.includes('PROVIDER_ERROR'))).toBe(true);

    // Original video metadata remains intact even after translation failure
    const afterFailVid = await VideoModel.findById(videoId).lean();
    expect(afterFailVid?.originalLanguage).toBe('Tamil');
    expect(afterFailVid?.status).toBe('PUBLISHED');
  });

  it('Issue 2: reproduces Comment Reply DB persistence vs listComments parentCommentId=null omission', async () => {
    const author = await registerSyntheticUser('comment.author', [ACCOUNT_ROLES.FREELANCER]);
    const viewer = await registerSyntheticUser('comment.viewer', [ACCOUNT_ROLES.CONTENT_CREATOR]);

    const video = await VideoModel.create({
      creatorId: author.userId,
      title: 'Comment Thread Test Video',
      description: 'Testing nested comment replies',
      category: 'Startup Ideas',
      originalLanguage: 'Tamil',
      durationSeconds: 30,
      videoUrl: '/uploads/videos/mock.mp4',
      status: 'PUBLISHED',
      publishedAt: new Date(),
    });
    trackedVideoIds.push(video._id);

    // 1. Author posts top-level comment
    const topRes = await request(app)
      .post(`/api/v1/videos/${video._id.toString()}/comments`)
      .set('Authorization', `Bearer ${author.accessToken}`)
      .send({ content: 'Top level comment by author' });
    expect(topRes.status).toBe(201);
    const topCommentId = topRes.body.data.id as string;
    trackedCommentIds.push(new mongoose.Types.ObjectId(topCommentId));

    // 2. Author replies to their own comment
    const selfReplyRes = await request(app)
      .post(`/api/v1/videos/${video._id.toString()}/comments`)
      .set('Authorization', `Bearer ${author.accessToken}`)
      .send({ content: 'Self reply by author', parentCommentId: topCommentId });
    expect(selfReplyRes.status).toBe(201);
    expect(selfReplyRes.body.data.parentCommentId).toBe(topCommentId);
    trackedCommentIds.push(new mongoose.Types.ObjectId(selfReplyRes.body.data.id));

    // 3. Second user replies (triggers COMMENT_REPLY notification to author)
    const viewerReplyRes = await request(app)
      .post(`/api/v1/videos/${video._id.toString()}/comments`)
      .set('Authorization', `Bearer ${viewer.accessToken}`)
      .send({ content: 'Reply by viewer', parentCommentId: topCommentId });
    expect(viewerReplyRes.status).toBe(201);
    trackedCommentIds.push(new mongoose.Types.ObjectId(viewerReplyRes.body.data.id));

    // Verify DB reflects parentCommentId linkage and repliesCount = 2
    const parentDoc = await CommentModel.findById(topCommentId).lean();
    expect(parentDoc?.repliesCount).toBe(2);

    // Reproduce Bug: default GET /comments (what CommentsModal calls on load/reopen) OMITS replies
    const defaultListRes = await request(app)
      .get(`/api/v1/videos/${video._id.toString()}/comments`)
      .set('Authorization', `Bearer ${author.accessToken}`);
    expect(defaultListRes.status).toBe(200);
    expect(defaultListRes.body.data.items).toHaveLength(1);
    expect(defaultListRes.body.data.items[0].id).toBe(topCommentId);
    expect(defaultListRes.body.data.items[0].repliesCount).toBe(2);

    // Verify replies ARE returned when queried with parentCommentId (not called by mobile UI)
    const repliesListRes = await request(app)
      .get(`/api/v1/videos/${video._id.toString()}/comments?parentCommentId=${topCommentId}`)
      .set('Authorization', `Bearer ${author.accessToken}`);
    expect(repliesListRes.status).toBe(200);
    expect(repliesListRes.body.data.items).toHaveLength(2);
    expect(
      repliesListRes.body.data.items.every((c: { parentCommentId?: string }) => c.parentCommentId === topCommentId),
    ).toBe(true);

    // Author received COMMENT_REPLY notification from viewer, NOT self-reply
    const replyNotifs = await NotificationModel.find({
      recipientId: author.userId,
      type: 'COMMENT_REPLY',
    }).lean();
    expect(replyNotifs).toHaveLength(1);
    expect(replyNotifs[0].actorId?.toString()).toBe(viewer.userId);
  });

  it('Issue 3: verifies in-app notification lifecycle, read/unread state, and push device registration/dispatch', async () => {
    const sentMessages: MulticastMessage[] = [];
    const mockFcm = new FcmPushProvider(async (msg) => {
      sentMessages.push(msg);
      return {
        successCount: msg.tokens.length,
        failureCount: 0,
        responses: msg.tokens.map(() => ({ success: true, messageId: 'fcm_mock_msg_1' })),
      };
    });
    setPushProviderOverride(mockFcm);

    const recipient = await registerSyntheticUser('notif.recipient', [ACCOUNT_ROLES.FREELANCER]);
    const actor = await registerSyntheticUser('notif.actor', [ACCOUNT_ROLES.PROJECT_OWNER]);

    // Register synthetic FCM device token for USER_MOBILE
    const userToken = `fcm_user_stage12_${CLEAN_TAG}`;
    trackedPushTokens.push(userToken);
    const regDevRes = await request(app)
      .post('/api/v1/notifications/devices')
      .set('Authorization', `Bearer ${recipient.accessToken}`)
      .send({
        token: userToken,
        platform: 'ANDROID',
        appTarget: 'USER_MOBILE',
        provider: 'FCM',
        deviceName: 'Pixel Stage12',
      });
    expect(regDevRes.status).toBe(201);

    // Trigger notification via video like
    const vid = await VideoModel.create({
      creatorId: recipient.userId,
      title: 'Push Notification Test Video',
      description: 'Testing notifications',
      category: 'Startup Ideas',
      originalLanguage: 'English',
      durationSeconds: 15,
      videoUrl: '/uploads/videos/mock2.mp4',
      status: 'PUBLISHED',
      publishedAt: new Date(),
    });
    trackedVideoIds.push(vid._id);

    const unreadInitial = await request(app)
      .get('/api/v1/notifications/unread-count')
      .set('Authorization', `Bearer ${recipient.accessToken}`);
    expect(unreadInitial.status).toBe(200);
    const baselineUnread = unreadInitial.body.data.unreadCount as number;

    const likeRes = await request(app)
      .post(`/api/v1/videos/${vid._id.toString()}/like`)
      .set('Authorization', `Bearer ${actor.accessToken}`);
    expect(likeRes.status).toBe(200);

    // Allow fire-and-forget push call to execute
    await new Promise((r) => setTimeout(r, 80));

    const unreadBefore = await request(app)
      .get('/api/v1/notifications/unread-count')
      .set('Authorization', `Bearer ${recipient.accessToken}`);
    expect(unreadBefore.status).toBe(200);
    expect(unreadBefore.body.data.unreadCount).toBe(baselineUnread + 1);

    const listRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${recipient.accessToken}`);
    expect(listRes.status).toBe(200);
    const likeNotif = (listRes.body.data.items as Array<{ id: string; type: string }>).find(
      (n) => n.type === 'VIDEO_LIKE',
    );
    expect(likeNotif).toBeTruthy();
    const notifId = likeNotif!.id;

    expect(sentMessages.length).toBeGreaterThanOrEqual(1);
    expect(sentMessages[0].tokens).toContain(userToken);

    const readRes = await request(app)
      .patch(`/api/v1/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${recipient.accessToken}`);
    expect(readRes.status).toBe(200);
    expect(readRes.body.data.isRead).toBe(true);

    const unreadAfter = await request(app)
      .get('/api/v1/notifications/unread-count')
      .set('Authorization', `Bearer ${recipient.accessToken}`);
    expect(unreadAfter.body.data.unreadCount).toBe(baselineUnread);
  });

  it('Issue 5 & Issue 6: verifies role boundaries (USER_ASSIGNABLE vs PROJECT_PARTICIPATION, SUPER_ADMIN exclusion) and email verification token/missing resend route', async () => {
    const member = await registerSyntheticUser('roles.verify', [
      ACCOUNT_ROLES.FREELANCER,
      ACCOUNT_ROLES.CONTENT_CREATOR,
    ]);
    expect(member.user.isEmailVerified).toBe(false);
    expect(member.user.roles).toEqual([ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.CONTENT_CREATOR]);

    // Prevent self-assigning SUPER_ADMIN
    const adminAttempt = await request(app)
      .post('/api/v1/roles/self-assign')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ roles: [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.SUPER_ADMIN] });
    expect(adminAttempt.status).toBe(400);

    // Multi-role self-assign & activeRole switch work across assignable roles
    const assignRes = await request(app)
      .post('/api/v1/roles/self-assign')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ roles: [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.BRAND_ADVERTISER] });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.roles).toEqual([ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.BRAND_ADVERTISER]);

    // Project Participation roles remain distinct from User Account roles (e.g., DEVELOPER/DESIGNER allowed in project)
    expect(PROJECT_PARTICIPATION_ROLES).toContain('DEVELOPER');
    expect(PROJECT_PARTICIPATION_ROLES).toContain('DESIGNER');
    const projRes = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({
        title: 'Stage12 Participation Roles Test Project',
        shortDescription: 'Testing project participation roles separate from account roles.',
        detailedDescription:
          'Synthetic isolated test project verifying PROJECT_PARTICIPATION_ROLES on project creation.',
        category: 'Technology & Software',
        requiredRoles: ['DEVELOPER', 'DESIGNER'],
        compensationType: 'FIXED_BUDGET',
        budgetRange: { min: 10000, max: 25000, currency: 'INR' },
        expectedDuration: '4 weeks',
        workMode: 'REMOTE',
        experienceLevel: 'INTERMEDIATE',
        visibility: 'PUBLIC',
        location: {
          country: 'India',
          state: 'Tamil Nadu',
          district: 'Chennai',
          city: 'Chennai',
          pinCode: '600001',
        },
      });
    expect(projRes.status).toBe(201);
    trackedProjectIds.push(new mongoose.Types.ObjectId(projRes.body.data.id));
    expect(projRes.body.data.requiredRoles).toEqual(['DEVELOPER', 'DESIGNER']);

    // Issue 6: Email verification token stored hashed, verifyEmail works, resend route is absent (404)
    const userDocWithHash = await UserModel.findById(member.userId)
      .select('+emailVerificationTokenHash +emailVerificationExpiresAt')
      .lean();
    expect(userDocWithHash?.emailVerificationTokenHash).toBeTruthy();

    // Inject known synthetic raw token for isolated verification check without intercepting NoopEmailProvider
    const syntheticToken = `stage12_verify_${crypto.randomBytes(16).toString('hex')}`;
    await UserModel.updateOne(
      { _id: member.userId },
      {
        $set: {
          emailVerificationTokenHash: sha256Hex(syntheticToken),
          emailVerificationExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      },
    );

    const invalidVerify = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: 'invalid_token_stage12' });
    expect(invalidVerify.status).toBe(400);

    const validVerify = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: syntheticToken });
    expect(validVerify.status).toBe(200);
    expect(validVerify.body.data.verified).toBe(true);

    // Token reuse rejected
    const reuseVerify = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: syntheticToken });
    expect(reuseVerify.status).toBe(400);

    // Resend-verification endpoint implemented in Batch 2 returns 200 idempotently
    const resendAttempt = await request(app)
      .post('/api/v1/auth/resend-verification')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({});
    expect(resendAttempt.status).toBe(200);
    expect(resendAttempt.body.data.alreadyVerified).toBe(true);
  });
});
