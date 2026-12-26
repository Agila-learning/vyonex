import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AdminTranslationAnalyticsSummary,
  TranslationJobItem,
  TranslationLanguage,
  TranslationProviderConfigItem,
} from '@vyonex/shared-types';
import { AdminButton, AdminCard, AdminSkeleton } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';

export const AdminTranslationsScreen: React.FC = () => {
  const { theme } = useTheme();
  const [analytics, setAnalytics] = useState<AdminTranslationAnalyticsSummary | null>(null);
  const [failedJobs, setFailedJobs] = useState<TranslationJobItem[]>([]);
  const [languages, setLanguages] = useState<TranslationLanguage[]>([]);
  const [config, setConfig] = useState<TranslationProviderConfigItem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const [aRes, fRes, lRes, pRes] = await Promise.all([
        adminMobileApi.admin.getTranslationAnalytics(),
        adminMobileApi.admin.listTranslationJobs({ page: 1, limit: 20, status: 'FAILED' }),
        adminMobileApi.admin.getTranslationLanguages(),
        adminMobileApi.admin.getTranslationProviders(),
      ]);
      setAnalytics(aRes.data);
      setFailedJobs(fRes.data.items);
      setLanguages(lRes.data);
      setConfig(pRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load translation governance');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRetryJob = async (jobId: string) => {
    setBusy(true);
    setError(null);
    try {
      await adminMobileApi.admin.retryTranslationJob(jobId);
      setNotice('Translation job re-queued.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry failed');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePipeline = async (enabled: boolean) => {
    setBusy(true);
    try {
      const res = await adminMobileApi.admin.updateTranslationProviders({
        translationEnabled: enabled,
      });
      setConfig(res.data);
      setNotice(`Translation pipeline ${enabled ? 'enabled' : 'paused'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update pipeline status');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        <Text style={[styles.heading, { color: theme.textPrimary }]}>
          AI Translations & Dubbing
        </Text>

        {refreshing && !analytics && (
          <View style={{ gap: 10 }}>
            <AdminSkeleton height={86} />
            <AdminSkeleton height={110} />
          </View>
        )}

        {error && (
          <AdminCard style={{ borderColor: '#DC2626', borderWidth: 1 }}>
            <Text style={{ color: '#DC2626', fontSize: 12 }}>{error}</Text>
          </AdminCard>
        )}
        {notice && (
          <AdminCard style={{ borderColor: '#059669', borderWidth: 1 }}>
            <Text style={{ color: '#059669', fontSize: 12 }}>{notice}</Text>
          </AdminCard>
        )}

        {analytics && (
          <View style={styles.grid}>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: theme.secondary }]}>
                {analytics.totalVideosWithTranslation}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>Translated Videos</Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: '#059669' }]}>
                {analytics.successRatePercent}%
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>Job Success Rate</Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: '#8055E8' }]}>
                {analytics.totalAudioMinutesProcessed}m
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>Audio Processed</Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: '#D97706' }]}>
                {analytics.failedJobs} / {analytics.pendingJobs + analytics.processingJobs}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>Failed / Active Jobs</Text>
            </AdminCard>
          </View>
        )}

        {config && (
          <AdminCard style={{ gap: 8 }}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                  Provider Health & Pipeline Toggle
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  STT: {config.sttProvider} · Trans: {config.translationProvider} · TTS:{' '}
                  {config.ttsProvider} · OpenAI Key:{' '}
                  {config.providerCredentialsConfigured.openai ? 'Set' : 'Missing'}
                </Text>
              </View>
              <Switch
                value={config.translationEnabled}
                disabled={busy}
                onValueChange={handleTogglePipeline}
              />
            </View>
          </AdminCard>
        )}

        <AdminCard style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            Failed Translation Jobs ({failedJobs.length})
          </Text>
          {failedJobs.length === 0 ? (
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              No failed translation jobs in queue.
            </Text>
          ) : (
            failedJobs.map((job) => (
              <View key={job.id} style={[styles.itemBox, { borderColor: theme.border }]}>
                <Text style={{ color: '#DC2626', fontWeight: '700', fontSize: 12 }}>
                  Video {job.videoId} · Targets: {job.targetSubtitleLanguages.join(', ')}
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 11 }}>
                  {job.errorMessage || 'Provider processing failure'}
                </Text>
                <AdminButton
                  title="Retry Job"
                  variant="outline"
                  loading={busy}
                  onPress={() => void handleRetryJob(job.id)}
                />
              </View>
            ))
          )}
        </AdminCard>

        <AdminCard style={{ gap: 8 }}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            Language Availability ({languages.filter((l) => l.isEnabled).length}/
            {languages.length} enabled)
          </Text>
          {languages.map((l) => (
            <View key={l.code} style={styles.rowBetween}>
              <Text style={{ color: theme.textPrimary, fontSize: 12 }}>
                {l.code} · {l.name} ({l.nativeName}) {l.rtl ? '[RTL]' : ''}
              </Text>
              <Switch
                value={l.isEnabled}
                disabled={busy}
                onValueChange={async (enabled) => {
                  setBusy(true);
                  const res = await adminMobileApi.admin.updateTranslationLanguages([
                    { code: l.code, isEnabled: enabled },
                  ]);
                  setLanguages(res.data);
                  setBusy(false);
                }}
              />
            </View>
          ))}
        </AdminCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 36 },
  heading: { fontSize: 20, fontWeight: '800' },
  sectionTitle: { fontSize: 14, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { width: '48%', gap: 4 },
  statVal: { fontSize: 18, fontWeight: '800' },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  itemBox: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 6 },
});
