import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  JOB_WORK_MODES,
  JobApplicationItem,
  JobPostingItem,
  JobWorkMode,
} from '@vyonex/shared-types';
import { formatLocation } from '@vyonex/shared-utils';
import {
  VBadge,
  VButton,
  VCard,
  VEmptyState,
  VHeader,
  VInput,
  VSegmentedControl,
} from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { userApi } from '../../lib/api';

type JobsTab = 'explore' | 'posted' | 'applied';

export const JobsHubScreen: React.FC<{
  onBack: () => void;
  onOpenJob: (jobId: string) => void;
  onCreateJob: () => void;
}> = ({ onBack, onOpenJob, onCreateJob }) => {
  const { theme } = useTheme();
  const [tab, setTab] = useState<JobsTab>('explore');
  const [q, setQ] = useState('');
  const [workMode, setWorkMode] = useState<JobWorkMode | undefined>(undefined);
  const [jobs, setJobs] = useState<JobPostingItem[]>([]);
  const [applied, setApplied] = useState<JobApplicationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === 'explore') {
        const res = await userApi.jobs.list({
          q: q.trim() || undefined,
          workMode,
          limit: 30,
        });
        setJobs(res.data.items);
      } else if (tab === 'posted') {
        const res = await userApi.jobs.listMinePosted(1, 30);
        setJobs(res.data.items);
      } else {
        const res = await userApi.jobs.listMineApplied(1, 30);
        setApplied(res.data.items);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load jobs');
    } finally {
      setLoading(false);
    }
  }, [q, tab, workMode]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      >
        <VHeader
          title="Jobs & Career Board"
          subtitle="Full-time roles, contracts, and ongoing retainers"
          onBack={onBack}
          rightElement={
            <TouchableOpacity onPress={onCreateJob} style={{ padding: 6 }}>
              <Ionicons name="add-circle" size={24} color={theme.secondary} />
            </TouchableOpacity>
          }
        />

        <VButton
          title="Post a Job Opening"
          onPress={onCreateJob}
          leftIcon={<Ionicons name="briefcase-outline" size={16} color="#FFF" />}
        />

        <VSegmentedControl
          options={[
            { key: 'explore', label: 'Browse Jobs' },
            { key: 'posted', label: 'My Posted' },
            { key: 'applied', label: 'Applied' },
          ]}
          selectedKey={tab}
          onSelect={(v) => setTab(v as JobsTab)}
        />

        {tab === 'explore' && (
          <View style={{ gap: 8 }}>
            <VInput
              placeholder="Search title, company, skills..."
              value={q}
              onChangeText={setQ}
              onSubmitEditing={() => void load()}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <TouchableOpacity
                onPress={() => setWorkMode(undefined)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: !workMode ? theme.secondary : theme.surfaceSubtle,
                    borderColor: !workMode ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, fontWeight: '600', color: !workMode ? '#FFF' : theme.textSecondary }}>
                  All Modes
                </Text>
              </TouchableOpacity>
              {JOB_WORK_MODES.map((m) => {
                const active = workMode === m;
                return (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setWorkMode(active ? undefined : m)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.secondary : theme.surfaceSubtle,
                        borderColor: active ? theme.secondary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#FFF' : theme.textSecondary }}>
                      {m}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {error && (
          <VCard style={{ borderColor: theme.danger }}>
            <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>
          </VCard>
        )}

        {tab === 'applied' ? (
          applied.length === 0 && !loading ? (
            <VEmptyState
              icon="briefcase-outline"
              title="No Job Applications Yet"
              description="Browse open jobs to apply securely with your cover note or resume."
            />
          ) : (
            applied.map((app) => (
              <VCard key={app.id} style={{ gap: 6 }}>
                <TouchableOpacity onPress={() => onOpenJob(app.jobId)}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.jobTitle, { color: theme.textPrimary }]}>
                      {app.jobTitle || 'Job Opening'}
                    </Text>
                    <VBadge
                      label={app.status}
                      tone={app.status === 'HIRED' || app.status === 'SHORTLISTED' ? 'success' : 'blue'}
                    />
                  </View>
                  <Text style={{ fontSize: 12, color: theme.secondary, fontWeight: '600' }}>
                    {app.companyName}
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textMuted, marginTop: 4 }}>
                    Applied on {new Date(app.appliedAt).toLocaleDateString()}
                  </Text>
                </TouchableOpacity>
              </VCard>
            ))
          )
        ) : jobs.length === 0 && !loading ? (
          <VEmptyState
            icon="briefcase-outline"
            title="No Jobs Found"
            description={tab === 'posted' ? 'Create your first hiring post.' : 'Try adjusting search or work mode filters.'}
          />
        ) : (
          jobs.map((job) => (
            <VCard key={job.id} style={{ gap: 8 }}>
              <TouchableOpacity onPress={() => onOpenJob(job.id)} style={{ gap: 6 }}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.jobTitle, { color: theme.textPrimary, flex: 1 }]}>
                    {job.title}
                  </Text>
                  <VBadge
                    label={job.hasApplied ? `Applied (${job.myApplicationStatus})` : job.workMode}
                    tone={job.hasApplied ? 'success' : 'cyan'}
                  />
                </View>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.secondary }}>
                  {job.companyName} · {job.employmentType.replace(/_/g, ' ')}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  {formatLocation(job.location)} · {job.applicantsCount} applicants
                </Text>
                {job.salaryMin !== undefined && (
                  <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                    {job.salaryCurrency} {job.salaryMin.toLocaleString()}
                    {job.salaryMax ? ` - ${job.salaryMax.toLocaleString()}` : '+'}{' '}
                    / {job.salaryPeriod.toLowerCase()}
                  </Text>
                )}
              </TouchableOpacity>
            </VCard>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  chips: { gap: 8, paddingVertical: 4 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  jobTitle: { fontSize: 15, fontWeight: '800' },
});
