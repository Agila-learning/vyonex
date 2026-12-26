import React, { useCallback, useEffect, useState } from 'react';
import { Languages, RefreshCw, RotateCcw, Save, XCircle } from 'lucide-react';
import {
  AdminTranslationAnalyticsSummary,
  TRANSLATION_JOB_STATUSES,
  TRANSLATION_PROVIDER_TYPES,
  TranslationJobItem,
  TranslationJobStatus,
  TranslationLanguage,
  TranslationProviderConfigItem,
  TranslationProviderType,
  TranslationReportItem,
  TranslationUsageHistoryItem,
} from '@vyonex/shared-types';
import { Badge, Button, Card, EmptyState, FilterBar, Input, Modal, Select, Skeleton } from '../components/ui';
import { adminApi } from '../lib/api';

type TrTab = 'overview' | 'jobs' | 'providers' | 'languages' | 'usage' | 'reports';

export const TranslationsManagementPage: React.FC = () => {
  const [tab, setTab] = useState<TrTab>('overview');
  const [analytics, setAnalytics] = useState<AdminTranslationAnalyticsSummary | null>(null);
  const [jobs, setJobs] = useState<TranslationJobItem[]>([]);
  const [jobStatusFilter, setJobStatusFilter] = useState<string>('');
  const [config, setConfig] = useState<TranslationProviderConfigItem | null>(null);
  const [languages, setLanguages] = useState<TranslationLanguage[]>([]);
  const [usage, setUsage] = useState<TranslationUsageHistoryItem[]>([]);
  const [reports, setReports] = useState<TranslationReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [reportTarget, setReportTarget] = useState<TranslationReportItem | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [disableReportedTrack, setDisableReportedTrack] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, jRes, pRes, lRes, uRes, rRes] = await Promise.all([
        adminApi.admin.getTranslationAnalytics(),
        adminApi.admin.listTranslationJobs({
          page: 1,
          limit: 50,
          status: (jobStatusFilter as TranslationJobStatus) || undefined,
        }),
        adminApi.admin.getTranslationProviders(),
        adminApi.admin.getTranslationLanguages(),
        adminApi.admin.getTranslationUsageSummary(1, 50),
        adminApi.admin.listTranslationReports(undefined, 1, 50),
      ]);
      setAnalytics(aRes.data);
      setJobs(jRes.data.items);
      setConfig(pRes.data);
      setLanguages(lRes.data);
      setUsage(uRes.data.items);
      setReports(rRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load translation governance');
    } finally {
      setLoading(false);
    }
  }, [jobStatusFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveProviders = async () => {
    if (!config) return;
    setBusy(true);
    setError(null);
    try {
      const res = await adminApi.admin.updateTranslationProviders(config);
      setConfig(res.data);
      setNotice('AI provider routing & quota configuration saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update provider config');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateLanguage = async (lang: TranslationLanguage, patch: Partial<TranslationLanguage>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await adminApi.admin.updateTranslationLanguages([
        { code: lang.code, ...patch },
      ]);
      setLanguages(res.data);
      setNotice(`Language ${lang.code} updated.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update language settings');
    } finally {
      setBusy(false);
    }
  };

  const handleResolveReport = async (status: 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN') => {
    if (!reportTarget || resolutionNotes.trim().length < 3) {
      setError('Enter moderation resolution notes (min 3 chars).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminApi.admin.resolveTranslationReport(reportTarget.id, {
        status,
        resolutionNotes: resolutionNotes.trim(),
        disableTrack: status === 'ACTION_TAKEN' && disableReportedTrack,
      });
      setReportTarget(null);
      setResolutionNotes('');
      setNotice(`Translation report marked ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve report');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#14213D] dark:text-white">
            AI Multilingual Video Translations & Dubbing
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            11-language pipeline, background worker queue, STT/Translation/TTS providers, quotas, and moderation
          </p>
        </div>
        <Button variant="outline" onClick={() => void loadAll()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['overview', 'Overview'],
            ['jobs', `Jobs (${jobs.length})`],
            ['providers', 'Providers & Quotas'],
            ['languages', `Languages (${languages.length})`],
            ['usage', 'Usage & Costs'],
            ['reports', `Reports (${reports.filter((r) => r.status === 'OPEN').length} open)`],
          ] as const
        ).map(([k, label]) => (
          <Button
            key={k}
            size="sm"
            variant={tab === k ? 'primary' : 'outline'}
            onClick={() => setTab(k)}
          >
            {label}
          </Button>
        ))}
      </div>

      {error && (
        <Card className="border-red-300 bg-red-50 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </Card>
      )}
      {notice && (
        <Card className="border-emerald-300 bg-emerald-50 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          {notice}
        </Card>
      )}

      {/* OVERVIEW */}
      {tab === 'overview' && analytics && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <p className="text-xs font-semibold uppercase text-slate-500">Videos Translated</p>
              <p className="mt-1 text-2xl font-bold text-[#14213D] dark:text-white">
                {analytics.totalVideosWithTranslation}
              </p>
              <p className="text-xs text-slate-500">
                {analytics.totalTranslatedTracksReady} subtitle tracks ·{' '}
                {analytics.totalDubbedAudioTracksReady} dubbed audio
              </p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase text-slate-500">Background Jobs</p>
              <p className="mt-1 text-2xl font-bold text-[#356DF3]">{analytics.totalJobs}</p>
              <p className="text-xs text-slate-500">
                {analytics.completedJobs} done · {analytics.pendingJobs + analytics.processingJobs}{' '}
                active · {analytics.failedJobs} failed
              </p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase text-slate-500">Audio Processed</p>
              <p className="mt-1 text-2xl font-bold text-[#8055E8]">
                {analytics.totalAudioMinutesProcessed} mins
              </p>
              <p className="text-xs text-slate-500">Success rate: {analytics.successRatePercent}%</p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase text-slate-500">Recorded Provider Cost</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">
                ${(analytics.recordedProviderCostUsdCents / 100).toFixed(2)}
              </p>
              <p className="text-xs text-slate-500">
                Open translation reports: {analytics.openReportsCount}
              </p>
            </Card>
          </div>

          <Card className="space-y-3">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              Ready Tracks Across 11 Languages
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {analytics.languageBreakdown.map((item) => (
                <div
                  key={item.languageCode}
                  className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700"
                >
                  <p className="font-bold text-[#14213D] dark:text-white">{item.languageCode}</p>
                  <p className="text-slate-500">{item.readyCount} subtitles</p>
                  <p className="text-[#356DF3]">{item.audioCount} audio dubs</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* JOBS QUEUE */}
      {tab === 'jobs' && (
        <div className="space-y-4">
          <FilterBar
            searchValue=""
            onSearchChange={() => undefined}
            searchPlaceholder="Filter background jobs by status..."
            quickChips={[
              { label: 'All Jobs', value: '' },
              { label: 'Queued', value: 'QUEUED' },
              { label: 'Completed', value: 'COMPLETED' },
              { label: 'Failed', value: 'FAILED' },
              { label: 'Cancelled', value: 'CANCELLED' },
            ]}
            selectedQuickChip={jobStatusFilter}
            onSelectQuickChip={setJobStatusFilter}
            activeFilterCount={jobStatusFilter ? 1 : 0}
            onClearAll={() => setJobStatusFilter('')}
            onReset={() => setJobStatusFilter('')}
          />
          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-heading text-base font-bold text-[#14213D] dark:text-white">
                Background Translation Worker Queue
              </h2>
              <div className="w-56">
                <Select
                  value={jobStatusFilter}
                  onChange={(e) => setJobStatusFilter(e.target.value)}
                  options={[
                    { value: '', label: 'All Job Statuses' },
                    ...TRANSLATION_JOB_STATUSES.map((s) => ({ value: s, label: s })),
                  ]}
                />
              </div>
            </div>

            {loading ? (
              <div className="space-y-3 py-3">
                {[1, 2, 3].map((n) => (
                  <Skeleton key={n} className="h-12 w-full" />
                ))}
              </div>
            ) : jobs.length === 0 ? (
            <EmptyState
              icon={<Languages className="h-8 w-8" />}
              title="No translation jobs matching filter"
              description="Queued, running, and failed translation pipeline jobs appear here."
            />
          ) : (
            <div className="space-y-2">
              {jobs.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold">Video: {job.videoId}</span>
                      <Badge
                        variant={
                          job.status === 'COMPLETED'
                            ? 'success'
                            : job.status === 'FAILED'
                            ? 'danger'
                            : 'warning'
                        }
                      >
                        {job.status} ({job.progressPercent}%)
                      </Badge>
                    </div>
                    <p className="text-slate-500">
                      Targets: {job.targetSubtitleLanguages.join(', ')} · Step: {job.currentStepLabel} ·
                      Attempts: {job.attempts}/{job.maxAttempts}
                    </p>
                    {job.errorMessage && <p className="text-red-600">{job.errorMessage}</p>}
                  </div>
                  <div className="flex gap-2">
                    {['FAILED', 'PARTIALLY_COMPLETED', 'CANCELLED'].includes(job.status) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await adminApi.admin.retryTranslationJob(job.id);
                          await loadAll();
                        }}
                      >
                        <RotateCcw className="mr-1 h-3.5 w-3.5" />
                        Retry
                      </Button>
                    )}
                    {!['COMPLETED', 'FAILED', 'CANCELLED'].includes(job.status) && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          await adminApi.admin.cancelTranslationJob(job.id);
                          await loadAll();
                        }}
                      >
                        <XCircle className="mr-1 h-3.5 w-3.5" />
                        Cancel
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            )}
          </Card>
        </div>
      )}

      {/* PROVIDERS & QUOTAS */}
      {tab === 'providers' && config && (
        <Card className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              Provider Routing & Subscription Quotas (Credentials Masked Server-Side)
            </h2>
            <Button onClick={handleSaveProviders} disabled={busy}>
              <Save className="mr-1.5 h-4 w-4" />
              Save Configuration
            </Button>
          </div>

          <div className="flex flex-wrap gap-3 text-xs">
            <Badge variant={config.providerCredentialsConfigured.openai ? 'success' : 'warning'}>
              OpenAI API Key: {config.providerCredentialsConfigured.openai ? 'Configured' : 'Not Set'}
            </Badge>
            <Badge variant={config.providerCredentialsConfigured.ffmpeg ? 'success' : 'danger'}>
              FFmpeg Binary: {config.providerCredentialsConfigured.ffmpeg ? 'Available' : 'Missing'}
            </Badge>
            <Badge variant={config.providerCredentialsConfigured.aws ? 'success' : 'neutral'}>
              AWS S3: {config.providerCredentialsConfigured.aws ? 'Configured' : 'Local Storage'}
            </Badge>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Speech-to-Text Provider</label>
              <Select
                value={config.sttProvider}
                onChange={(e) =>
                  setConfig({ ...config, sttProvider: e.target.value as TranslationProviderType })
                }
                options={TRANSLATION_PROVIDER_TYPES.map((p) => ({ value: p, label: p }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Text Translation Provider</label>
              <Select
                value={config.translationProvider}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    translationProvider: e.target.value as TranslationProviderType,
                  })
                }
                options={TRANSLATION_PROVIDER_TYPES.map((p) => ({ value: p, label: p }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Audio Dubbing TTS Provider</label>
              <Select
                value={config.ttsProvider}
                onChange={(e) =>
                  setConfig({ ...config, ttsProvider: e.target.value as TranslationProviderType })
                }
                options={TRANSLATION_PROVIDER_TYPES.map((p) => ({ value: p, label: p }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold">Worker Concurrency</label>
              <Input
                type="number"
                value={String(config.workerConcurrency)}
                onChange={(e) =>
                  setConfig({ ...config, workerConcurrency: Number(e.target.value) || 1 })
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Free Mins / Mo</label>
              <Input
                type="number"
                value={String(config.freeMonthlyAudioMinutes)}
                onChange={(e) =>
                  setConfig({ ...config, freeMonthlyAudioMinutes: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Premium Mins / Mo</label>
              <Input
                type="number"
                value={String(config.premiumMonthlyAudioMinutes)}
                onChange={(e) =>
                  setConfig({ ...config, premiumMonthlyAudioMinutes: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Low Confidence Threshold</label>
              <Input
                type="number"
                step="0.05"
                value={String(config.lowConfidenceThreshold)}
                onChange={(e) =>
                  setConfig({ ...config, lowConfidenceThreshold: Number(e.target.value) || 0.65 })
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6 text-xs font-medium">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={config.translationEnabled}
                onChange={(e) => setConfig({ ...config, translationEnabled: e.target.checked })}
              />
              Enable Multilingual Translation Pipeline
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={config.enforceSubscriptionQuotas}
                onChange={(e) =>
                  setConfig({ ...config, enforceSubscriptionQuotas: e.target.checked })
                }
              />
              Enforce Phase 6A Tier Usage Quotas
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={config.allowFreeDubbing}
                onChange={(e) => setConfig({ ...config, allowFreeDubbing: e.target.checked })}
              />
              Allow Free-Tier Dubbing
            </label>
          </div>
        </Card>
      )}

      {/* LANGUAGES */}
      {tab === 'languages' && (
        <Card className="space-y-3">
          <h2 className="text-base font-bold text-[#14213D] dark:text-white">
            Supported Languages & Capability Matrix
          </h2>
          <div className="space-y-2">
            {languages.map((l) => (
              <div
                key={l.code}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700"
              >
                <div>
                  <p className="font-bold text-[#14213D] dark:text-white">
                    {l.name} ({l.nativeName}) · {l.code} {l.rtl ? '· [RTL]' : ''}
                  </p>
                  <p className="text-slate-500">
                    STT: {l.sttSupported ? 'Yes' : 'No'} · Translate:{' '}
                    {l.translationSupported ? 'Yes' : 'No'} · Dubbing TTS:{' '}
                    {l.ttsSupported ? l.voiceLabel || 'Yes' : 'Disabled (Subtitles Only)'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={l.isEnabled}
                      onChange={(e) => void handleUpdateLanguage(l, { isEnabled: e.target.checked })}
                    />
                    Enabled
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={l.ttsSupported}
                      onChange={(e) =>
                        void handleUpdateLanguage(l, { ttsSupported: e.target.checked })
                      }
                    />
                    Dubbing Enabled
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={l.isDefaultTarget}
                      onChange={(e) =>
                        void handleUpdateLanguage(l, { isDefaultTarget: e.target.checked })
                      }
                    />
                    Default Target
                  </label>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* USAGE */}
      {tab === 'usage' && (
        <Card className="space-y-3">
          <h2 className="text-base font-bold text-[#14213D] dark:text-white">
            Recorded AI Usage Ledger
          </h2>
          {usage.length === 0 ? (
            <EmptyState title="No usage telemetry yet" description="Transcription, translation, and TTS processing usage appears here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-700">
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Provider</th>
                    <th className="py-2 pr-3">Audio Sec</th>
                    <th className="py-2 pr-3">Trans Chars</th>
                    <th className="py-2 pr-3">TTS Chars</th>
                    <th className="py-2 pr-3">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {usage.map((u) => (
                    <tr key={u.id} className="border-b border-slate-100 dark:border-slate-800">
                      <td className="py-2 pr-3 font-semibold">{u.actionType}</td>
                      <td className="py-2 pr-3">{u.provider}</td>
                      <td className="py-2 pr-3">{u.audioSecondsProcessed}s</td>
                      <td className="py-2 pr-3">{u.translationCharacters}</td>
                      <td className="py-2 pr-3">{u.ttsCharacters}</td>
                      <td className="py-2 pr-3">{new Date(u.createdAt).toUTCString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* REPORTS */}
      {tab === 'reports' && (
        <Card className="space-y-3">
          <h2 className="text-base font-bold text-[#14213D] dark:text-white">
            Reported Translation Errors & Abuse
          </h2>
          {reports.length === 0 ? (
            <EmptyState title="No reported translations" description="Viewer reports on inaccurate or unsafe subtitle/dubbing tracks appear here." />
          ) : (
            <div className="space-y-2">
              {reports.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">
                        Video {r.videoId} · {r.languageCode || 'All'}
                      </span>
                      <Badge variant={r.status === 'OPEN' ? 'warning' : 'success'}>
                        {r.status}
                      </Badge>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{r.reason}</p>
                  </div>
                  {r.status === 'OPEN' && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setReportTarget(r);
                        setResolutionNotes('');
                      }}
                    >
                      Review
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <Modal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        title="Moderate Reported Translation"
      >
        {reportTarget && (
          <div className="space-y-4 text-xs">
            <p>Reason: {reportTarget.reason}</p>
            <Input
              placeholder="Moderation resolution notes..."
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
            />
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={disableReportedTrack}
                onChange={(e) => setDisableReportedTrack(e.target.checked)}
              />
              Disable reported translation track immediately on Action Taken
            </label>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void handleResolveReport('DISMISSED')}
              >
                Dismiss
              </Button>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => void handleResolveReport('ACTION_TAKEN')}
              >
                Take Action
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
