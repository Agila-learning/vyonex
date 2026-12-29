import {
  AdminTranslationAnalyticsSummary,
  PaginatedResponse,
  TRANSLATION_LANGUAGE_CODES,
  TranslationJobItem,
  TranslationJobStatus,
  TranslationLanguage,
  TranslationLanguageCode,
  TranslationProviderConfigItem,
  TranslationReportItem,
  TranslationUsageHistoryItem,
  UserProfile,
  VideoTranslationItem,
} from '@vyonex/shared-types';
import { NotFoundError } from '../../common/errors/AppError';
import {
  adminService,
  assertNotSelfTargetedPrivilegeChange,
  AuditActor,
} from '../admin/admin.service';
import { notificationService } from '../notifications/notification.service';
import { UserModel } from '../users/user.model';
import { userService } from '../users/user.service';
import { VideoModel } from '../videos/video.model';
import {
  VideoTranslationReportModel,
  VideoTranslationUsageModel,
} from './models/assetsUsageAndReports.model';
import { VideoTranslationModel } from './models/transcriptsAndTranslations.model';
import { VideoTranslationJobModel } from './models/translationConfigAndJobs.model';
import {
  ensureDefaultTranslationConfig,
  toJobDTO,
  toProviderConfigDTO,
  toReportDTO,
  toTranslationDTO,
  toUsageHistoryDTO,
} from './translationConfig.service';
import { videoTranslationService } from './videoTranslation.service';

export const translationAdminService = {
  async getAnalytics(): Promise<AdminTranslationAnalyticsSummary> {
    await ensureDefaultTranslationConfig();
    const [
      totalVideosWithTranslation,
      totalJobs,
      completedJobs,
      partiallyCompletedJobs,
      failedJobs,
      pendingJobs,
      processingJobs,
      cancelledJobs,
      readyTracks,
      readyAudioTracks,
      openReportsCount,
      usageAgg,
      langAgg,
    ] = await Promise.all([
      VideoModel.countDocuments({ translationEnabled: true }),
      VideoTranslationJobModel.countDocuments(),
      VideoTranslationJobModel.countDocuments({ status: 'COMPLETED' }),
      VideoTranslationJobModel.countDocuments({ status: 'PARTIALLY_COMPLETED' }),
      VideoTranslationJobModel.countDocuments({ status: 'FAILED' }),
      VideoTranslationJobModel.countDocuments({ status: 'QUEUED' }),
      VideoTranslationJobModel.countDocuments({
        status: {
          $in: [
            'AUDIO_EXTRACTING',
            'LANGUAGE_DETECTING',
            'TRANSCRIBING',
            'TRANSLATING',
            'GENERATING_SUBTITLES',
            'GENERATING_AUDIO',
            'VALIDATING',
          ],
        },
      }),
      VideoTranslationJobModel.countDocuments({ status: 'CANCELLED' }),
      VideoTranslationModel.countDocuments({ status: 'READY', isDisabledByAdmin: false }),
      VideoTranslationModel.countDocuments({
        status: 'READY',
        hasDubbedAudio: true,
        isDisabledByAdmin: false,
      }),
      VideoTranslationReportModel.countDocuments({ status: 'OPEN' }),
      VideoTranslationUsageModel.aggregate<{
        _id: null;
        totalSeconds: number;
        totalCost: number;
      }>([
        {
          $group: {
            _id: null,
            totalSeconds: { $sum: '$audioSecondsProcessed' },
            totalCost: { $sum: { $ifNull: ['$providerCostUsdCents', 0] } },
          },
        },
      ]),
      VideoTranslationModel.aggregate<{
        _id: TranslationLanguageCode;
        readyCount: number;
        audioCount: number;
      }>([
        { $match: { status: 'READY', isDisabledByAdmin: false } },
        {
          $group: {
            _id: '$targetLanguageCode',
            readyCount: { $sum: 1 },
            audioCount: { $sum: { $cond: ['$hasDubbedAudio', 1, 0] } },
          },
        },
      ]),
    ]);

    const finished = completedJobs + partiallyCompletedJobs + failedJobs;
    const successRatePercent =
      finished > 0 ? Math.round(((completedJobs + partiallyCompletedJobs) / finished) * 100) : 100;

    const langMap = new Map(langAgg.map((l) => [l._id, l]));
    const languageBreakdown = TRANSLATION_LANGUAGE_CODES.map((code) => ({
      languageCode: code,
      readyCount: langMap.get(code)?.readyCount ?? 0,
      audioCount: langMap.get(code)?.audioCount ?? 0,
    }));

    return {
      totalVideosWithTranslation,
      totalJobs,
      completedJobs,
      partiallyCompletedJobs,
      failedJobs,
      pendingJobs,
      processingJobs,
      cancelledJobs,
      totalAudioMinutesProcessed: Math.ceil((usageAgg[0]?.totalSeconds ?? 0) / 60),
      totalTranslatedTracksReady: readyTracks,
      totalDubbedAudioTracksReady: readyAudioTracks,
      successRatePercent,
      recordedProviderCostUsdCents: usageAgg[0]?.totalCost ?? 0,
      openReportsCount,
      languageBreakdown,
    };
  },

  async listJobs(query: {
    page?: number;
    limit?: number;
    status?: TranslationJobStatus;
    videoId?: string;
    userId?: string;
  }): Promise<PaginatedResponse<TranslationJobItem>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;
    if (query.videoId) filter.videoId = query.videoId;
    if (query.userId) filter.userId = query.userId;

    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      VideoTranslationJobModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      VideoTranslationJobModel.countDocuments(filter),
    ]);

    return {
      items: docs.map(toJobDTO),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async getJobDetail(jobId: string): Promise<TranslationJobItem> {
    const job = await VideoTranslationJobModel.findById(jobId);
    if (!job) throw new NotFoundError('Translation job not found', 'JOB_NOT_FOUND');
    return toJobDTO(job);
  },

  async retryJob(jobId: string, actor: AuditActor): Promise<TranslationJobItem> {
    const job = await videoTranslationService.retryJob(jobId, actor.userId, true);
    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_TRANSLATION_JOB_RETRIED',
      targetType: 'TRANSLATION_JOB',
      targetId: jobId,
    });
    return job;
  },

  async cancelJob(jobId: string, actor: AuditActor): Promise<TranslationJobItem> {
    const job = await videoTranslationService.cancelJob(jobId, actor.userId, true);
    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_TRANSLATION_JOB_CANCELLED',
      targetType: 'TRANSLATION_JOB',
      targetId: jobId,
    });
    return job;
  },

  async getProviderConfig(): Promise<TranslationProviderConfigItem> {
    const cfg = await ensureDefaultTranslationConfig();
    return toProviderConfigDTO(cfg);
  },

  async updateProviderConfig(
    payload: Partial<TranslationProviderConfigItem>,
    actor: AuditActor,
  ): Promise<TranslationProviderConfigItem> {
    const cfg = await ensureDefaultTranslationConfig();
    const updatableFields = [
      'translationEnabled',
      'workerConcurrency',
      'maxVideoDurationSeconds',
      'maxTargetLanguagesPerVideo',
      'sttProvider',
      'fallbackSttProvider',
      'languageDetectionProvider',
      'translationProvider',
      'fallbackTranslationProvider',
      'ttsProvider',
      'fallbackTtsProvider',
      'enforceSubscriptionQuotas',
      'freeMonthlyAudioMinutes',
      'premiumMonthlyAudioMinutes',
      'businessMonthlyAudioMinutes',
      'enterpriseMonthlyAudioMinutes',
      'freeMaxTargetLanguages',
      'premiumMaxTargetLanguages',
      'allowFreeDubbing',
      'lowConfidenceThreshold',
    ] as const;

    for (const key of updatableFields) {
      if (payload[key] !== undefined) {
        (cfg as unknown as Record<string, unknown>)[key] = payload[key];
      }
    }
    await cfg.save();

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_TRANSLATION_PROVIDER_CONFIG_UPDATED',
      targetType: 'TRANSLATION_CONFIG',
      targetId: 'GLOBAL',
      metadata: payload as Record<string, unknown>,
    });

    return toProviderConfigDTO(cfg);
  },

  async getLanguages(): Promise<TranslationLanguage[]> {
    const cfg = await ensureDefaultTranslationConfig();
    return cfg.languages;
  },

  async updateLanguages(
    updates: Array<{
      code: TranslationLanguageCode;
      isEnabled?: boolean;
      isDefaultTarget?: boolean;
      sttSupported?: boolean;
      translationSupported?: boolean;
      ttsSupported?: boolean;
      voiceLabel?: string;
    }>,
    actor: AuditActor,
  ): Promise<TranslationLanguage[]> {
    const cfg = await ensureDefaultTranslationConfig();
    const updateMap = new Map(updates.map((u) => [u.code, u]));

    cfg.languages = cfg.languages.map((lang) => {
      const patch = updateMap.get(lang.code);
      if (!patch) return lang;
      return {
        ...lang,
        ...(patch.isEnabled !== undefined ? { isEnabled: patch.isEnabled } : {}),
        ...(patch.isDefaultTarget !== undefined ? { isDefaultTarget: patch.isDefaultTarget } : {}),
        ...(patch.sttSupported !== undefined ? { sttSupported: patch.sttSupported } : {}),
        ...(patch.translationSupported !== undefined
          ? { translationSupported: patch.translationSupported }
          : {}),
        ...(patch.ttsSupported !== undefined ? { ttsSupported: patch.ttsSupported } : {}),
        ...(patch.voiceLabel !== undefined ? { voiceLabel: patch.voiceLabel } : {}),
      };
    });

    await cfg.save();
    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_TRANSLATION_LANGUAGES_UPDATED',
      targetType: 'TRANSLATION_CONFIG',
      targetId: 'LANGUAGES',
      metadata: { updatedCodes: updates.map((u) => u.code) },
    });

    return cfg.languages;
  },

  async listUsageHistory(
    page = 1,
    limit = 25,
  ): Promise<PaginatedResponse<TranslationUsageHistoryItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      VideoTranslationUsageModel.find().sort({ createdAt: -1 }).skip(skip).limit(limit),
      VideoTranslationUsageModel.countDocuments(),
    ]);
    return {
      items: docs.map(toUsageHistoryDTO),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async listReports(
    status?: string,
    page = 1,
    limit = 25,
  ): Promise<PaginatedResponse<TranslationReportItem>> {
    const filter: Record<string, unknown> = status ? { status } : {};
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      VideoTranslationReportModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      VideoTranslationReportModel.countDocuments(filter),
    ]);
    return {
      items: docs.map(toReportDTO),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async resolveReport(
    reportId: string,
    payload: {
      status: 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';
      resolutionNotes: string;
      disableTrack?: boolean;
    },
    actor: AuditActor,
  ): Promise<TranslationReportItem> {
    const report = await VideoTranslationReportModel.findById(reportId);
    if (!report) throw new NotFoundError('Translation report not found', 'REPORT_NOT_FOUND');

    report.status = payload.status;
    report.resolutionNotes = payload.resolutionNotes;
    report.reviewedByAdminId = actor.userId as unknown as typeof report.reviewedByAdminId;
    await report.save();

    if (payload.disableTrack && report.translationId) {
      await this.toggleTrackDisabled(
        report.translationId.toString(),
        true,
        payload.resolutionNotes,
        actor,
      );
    }

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_TRANSLATION_REPORT_RESOLVED',
      targetType: 'TRANSLATION_REPORT',
      targetId: reportId,
      metadata: payload,
    });

    return toReportDTO(report);
  },

  async toggleTrackDisabled(
    translationId: string,
    disabled: boolean,
    reason: string,
    actor: AuditActor,
  ): Promise<VideoTranslationItem> {
    const tr = await VideoTranslationModel.findById(translationId);
    if (!tr) throw new NotFoundError('Translation track not found', 'TRANSLATION_NOT_FOUND');

    tr.isDisabledByAdmin = disabled;
    tr.disabledReason = disabled ? reason : undefined;
    if (disabled) {
      tr.status = 'DISABLED';
    } else if (tr.hasSubtitles) {
      tr.status = 'READY';
    }
    await tr.save();

    const ready = await VideoTranslationModel.find({
      videoId: tr.videoId,
      status: 'READY',
      isDisabledByAdmin: false,
    }).lean();
    await VideoModel.updateOne(
      { _id: tr.videoId },
      {
        $set: {
          availableSubtitleLanguages: ready.filter((r) => r.hasSubtitles).map((r) => r.targetLanguageCode),
          availableAudioLanguages: ready.filter((r) => r.hasDubbedAudio).map((r) => r.targetLanguageCode),
        },
      },
    );

    await notificationService.notify({
      recipientId: tr.creatorId.toString(),
      actorId: actor.userId,
      actorName: 'VYONEX Moderation',
      type: 'TRANSLATION_ADMIN_ACTION',
      title: disabled ? 'Translation Track Disabled' : 'Translation Track Restored',
      message: `${tr.targetLanguageCode} track ${disabled ? `disabled: ${reason}` : 'restored by moderation'}.`,
      entityType: 'VIDEO_TRANSLATION',
      entityId: tr.videoId.toString(),
    });

    await adminService.recordAuditLog({
      actor,
      action: disabled ? 'ADMIN_TRANSLATION_TRACK_DISABLED' : 'ADMIN_TRANSLATION_TRACK_RESTORED',
      targetType: 'VIDEO_TRANSLATION',
      targetId: translationId,
      metadata: { reason, languageCode: tr.targetLanguageCode },
    });

    return toTranslationDTO(tr);
  },

  async setUserTranslationPrivilege(
    userId: string,
    suspended: boolean,
    reason: string | undefined,
    actor: AuditActor,
  ): Promise<UserProfile> {
    const user = await UserModel.findById(userId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    assertNotSelfTargetedPrivilegeChange(
      actor,
      user._id.toString(),
      suspended,
      'translation privileges',
    );

    user.translationSuspended = suspended;
    await user.save();

    await notificationService.notify({
      recipientId: userId,
      actorId: actor.userId,
      actorName: 'VYONEX Governance',
      type: 'TRANSLATION_ADMIN_ACTION',
      title: suspended ? 'Translation Privileges Suspended' : 'Translation Privileges Restored',
      message: suspended
        ? `AI video translation privileges have been suspended${reason ? `: ${reason}` : '.'}`
        : 'Your AI video translation privileges have been restored.',
      entityType: 'PROFILE',
      entityId: userId,
    });

    await adminService.recordAuditLog({
      actor,
      action: suspended
        ? 'ADMIN_USER_TRANSLATION_SUSPENDED'
        : 'ADMIN_USER_TRANSLATION_RESTORED',
      targetType: 'USER',
      targetId: userId,
      metadata: { reason },
    });

    return userService.getProfileById(userId);
  },
};
