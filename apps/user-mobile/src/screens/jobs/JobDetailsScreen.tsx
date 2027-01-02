import React, { useCallback, useEffect, useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import { Linking, Platform, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { JobApplicationItem, JobApplicationStatus, JobPostingItem } from '@vyonex/shared-types';
import { formatLocation } from '@vyonex/shared-utils';
import { VAvatar, VBadge, VButton, VCard, VHeader, VInput, useVToast } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { userApi } from '../../lib/api';

export const JobDetailsScreen: React.FC<{
  jobId: string;
  onBack: () => void;
  onOpenPublicProfile: (userId: string) => void;
}> = ({ jobId, onBack, onOpenPublicProfile }) => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useVToast();

  const [job, setJob] = useState<JobPostingItem | null>(null);
  const [applications, setApplications] = useState<JobApplicationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [coverNote, setCoverNote] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [expectedComp, setExpectedComp] = useState('');
  const [resumeMeta, setResumeMeta] = useState<{
    resumeFileName: string;
    resumeMimeType: string;
    resumeSizeBytes: number;
    resumeStorageKey: string;
  } | null>(null);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [resumeUploadError, setResumeUploadError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const MAX_RESUME_BYTES = 5 * 1024 * 1024;
  const ALLOWED_RESUME_EXTS = ['.pdf', '.doc', '.docx'];
  const ALLOWED_RESUME_MIMES = new Set([
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ]);

  const isPoster = Boolean(user && job && user.id === job.posterId);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await userApi.jobs.getById(jobId);
      setJob(res.data);
      if (user && res.data.posterId === user.id) {
        const appsRes = await userApi.jobs.listApplications(jobId, 1, 30);
        setApplications(appsRes.data.items);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load job posting');
    } finally {
      setLoading(false);
    }
  }, [jobId, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePickAndUploadResume = async () => {
    if (uploadingResume || applying) return;
    setResumeUploadError(null);

    const validateAndUpload = async (params: {
      fileName: string;
      mimeType?: string;
      sizeBytes?: number;
      formFile: unknown;
    }) => {
      const lower = params.fileName.toLowerCase();
      const validExt = ALLOWED_RESUME_EXTS.some((ext) => lower.endsWith(ext));
      if (!validExt) {
        setResumeUploadError('Unsupported resume format. Select a PDF, DOC, or DOCX file.');
        return;
      }
      const mime = (params.mimeType ?? '').toLowerCase();
      if (mime && !ALLOWED_RESUME_MIMES.has(mime)) {
        setResumeUploadError('Unsupported document MIME type. Please upload PDF, DOC, or DOCX.');
        return;
      }
      if (typeof params.sizeBytes === 'number' && params.sizeBytes > MAX_RESUME_BYTES) {
        setResumeUploadError('Resume file exceeds the 5 MB maximum limit.');
        return;
      }

      setUploadingResume(true);
      try {
        const fd = new FormData();
        fd.append('file', params.formFile as Blob);
        const up = await userApi.jobs.uploadResume(fd);
        setResumeMeta(up.data);
        showToast(`Resume "${up.data.resumeFileName}" attached securely`, 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Resume upload failed';
        setResumeUploadError(msg);
        showToast(msg, 'error');
      } finally {
        setUploadingResume(false);
      }
    };

    if (Platform.OS === 'web') {
      const webDoc = (
        globalThis as unknown as {
          document?: {
            createElement: (tag: string) => {
              type: string;
              accept: string;
              files?: ArrayLike<File>;
              onchange: (() => Promise<void>) | null;
              click: () => void;
            };
          };
        }
      ).document;
      if (!webDoc) return;
      const inputEl = webDoc.createElement('input');
      inputEl.type = 'file';
      inputEl.accept =
        '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      inputEl.onchange = async () => {
        const file = inputEl.files?.[0];
        if (!file) return;
        await validateAndUpload({
          fileName: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          formFile: file,
        });
      };
      inputEl.click();
      return;
    }

    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: [
          'application/pdf',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      const fallbackExt = asset.name?.toLowerCase().endsWith('.docx')
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : asset.name?.toLowerCase().endsWith('.doc')
          ? 'application/msword'
          : 'application/pdf';
      await validateAndUpload({
        fileName: asset.name || 'resume.pdf',
        mimeType: asset.mimeType || fallbackExt,
        sizeBytes: asset.size,
        formFile: {
          uri: asset.uri,
          name: asset.name || 'resume.pdf',
          type: asset.mimeType || fallbackExt,
        },
      });
    } catch (err) {
      setResumeUploadError(
        err instanceof Error ? err.message : 'Unable to open document picker',
      );
    }
  };

  const handleApply = async () => {
    if (!job || applying || uploadingResume || job.hasApplied) return;
    setApplying(true);
    setError(null);
    try {
      await userApi.jobs.apply(job.id, {
        coverNote: coverNote.trim() || undefined,
        portfolioUrl: portfolioUrl.trim() || undefined,
        expectedCompensation: expectedComp.trim() || undefined,
        ...(resumeMeta ?? {}),
      });
      showToast('Application submitted successfully', 'success');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to apply');
    } finally {
      setApplying(false);
    }
  };

  const handleAppStatus = async (applicationId: string, status: JobApplicationStatus) => {
    try {
      await userApi.jobs.updateApplicationStatus(applicationId, status);
      showToast(`Applicant marked ${status}`, 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update status', 'error');
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      >
        <VHeader title={job?.title ?? 'Job Details'} onBack={onBack} />

        {error && (
          <VCard style={{ borderColor: theme.danger }}>
            <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>
          </VCard>
        )}

        {job && (
          <>
            <VCard style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <Text style={{ fontSize: 18, fontWeight: '800', color: theme.textPrimary, flex: 1 }}>
                  {job.title}
                </Text>
                <VBadge label={job.status} tone={job.status === 'OPEN' ? 'success' : 'warning'} />
              </View>
              <Text style={{ fontSize: 14, fontWeight: '700', color: theme.secondary }}>
                {job.companyName}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                {job.workMode} · {job.employmentType.replace(/_/g, ' ')} · {job.experienceLevel} ·{' '}
                {formatLocation(job.location)}
              </Text>
              {job.salaryMin !== undefined && (
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                  {job.salaryCurrency} {job.salaryMin.toLocaleString()}
                  {job.salaryMax ? ` - ${job.salaryMax.toLocaleString()}` : '+'}{' '}
                  / {job.salaryPeriod.toLowerCase()}
                </Text>
              )}
              <Text style={{ fontSize: 13, color: theme.textPrimary, lineHeight: 20 }}>
                {job.description}
              </Text>
              {job.requiredSkills.length > 0 && (
                <View style={styles.tags}>
                  {job.requiredSkills.map((s) => (
                    <VBadge key={s} label={s} tone="violet" />
                  ))}
                </View>
              )}
              <TouchableOpacity
                onPress={() => onOpenPublicProfile(job.posterId)}
                style={styles.posterRow}
              >
                <VAvatar
                  name={job.poster.fullName}
                  imageUrl={job.poster.avatarUrl}
                  size="sm"
                  verified={job.poster.isVerified}
                />
                <Text style={{ fontSize: 12, color: theme.secondary, fontWeight: '600' }}>
                  Posted by {job.poster.fullName} (@{job.poster.username})
                </Text>
              </TouchableOpacity>
            </VCard>

            {isPoster ? (
              <VCard style={{ gap: 10 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textPrimary }}>
                  Employer Controls &amp; Applicants ({applications.length})
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {(['OPEN', 'PAUSED', 'CLOSED'] as const).map((nextSt) => (
                    <VButton
                      key={nextSt}
                      title={nextSt}
                      variant={job.status === nextSt ? 'primary' : 'outline'}
                      onPress={async () => {
                        await userApi.jobs.update(job.id, { status: nextSt });
                        await load();
                      }}
                      style={{ flex: 1 }}
                    />
                  ))}
                </View>
                {applications.map((app) => (
                  <VCard key={app.id} style={{ gap: 6 }}>
                    <View style={styles.rowBetween}>
                      <TouchableOpacity onPress={() => onOpenPublicProfile(app.applicantId)}>
                        <Text style={{ fontSize: 14, fontWeight: '700', color: theme.secondary }}>
                          {app.applicant?.fullName ?? 'Applicant'}
                        </Text>
                      </TouchableOpacity>
                      <VBadge label={app.status} tone="blue" />
                    </View>
                    {app.coverNote && (
                      <Text style={{ fontSize: 12, color: theme.textSecondary }}>{app.coverNote}</Text>
                    )}
                    {app.resumeDownloadUrl && (
                      <VButton
                        title={`Download Resume (${app.resumeFileName ?? 'CV'})`}
                        variant="outline"
                        onPress={() => void Linking.openURL(app.resumeDownloadUrl!)}
                      />
                    )}
                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                      {(['SHORTLISTED', 'INTERVIEW', 'HIRED', 'REJECTED'] as const).map((st) => (
                        <VButton
                          key={st}
                          title={st}
                          variant={app.status === st ? 'primary' : 'outline'}
                          onPress={() => void handleAppStatus(app.id, st)}
                        />
                      ))}
                    </View>
                  </VCard>
                ))}
              </VCard>
            ) : job.hasApplied ? (
              <VCard style={{ gap: 6 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: theme.success }}>
                  Application Submitted ({job.myApplicationStatus})
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  You can track status updates in your Applied Jobs tab and Notifications.
                </Text>
              </VCard>
            ) : (
              job.status === 'OPEN' && (
                <VCard style={{ gap: 10 }}>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textPrimary }}>
                    Apply for This Role
                  </Text>
                  <VInput
                    label="Cover Note"
                    value={coverNote}
                    onChangeText={setCoverNote}
                    multiline
                    placeholder="Why you're a great fit..."
                  />
                  <VInput
                    label="Portfolio / Resume Link (HTTPS)"
                    value={portfolioUrl}
                    onChangeText={setPortfolioUrl}
                    placeholder="https://..."
                  />
                  <VInput
                    label="Expected Compensation"
                    value={expectedComp}
                    onChangeText={setExpectedComp}
                    placeholder="e.g. ₹18 LPA / Negotiable"
                  />
                  <View style={{ gap: 8 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>
                      Private Resume (PDF, DOC, DOCX · Max 5 MB)
                    </Text>
                    {resumeMeta ? (
                      <View
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: theme.border,
                          backgroundColor: theme.surfaceSubtle,
                          gap: 8,
                        }}
                      >
                        <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                          {resumeMeta.resumeFileName}
                        </Text>
                        <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                          {formatFileSize(resumeMeta.resumeSizeBytes)} · Stored privately for job
                          review only
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <VButton
                            title="Replace Resume"
                            variant="outline"
                            loading={uploadingResume}
                            onPress={() => void handlePickAndUploadResume()}
                            style={{ flex: 1 }}
                          />
                          <VButton
                            title="Remove"
                            variant="ghost"
                            disabled={uploadingResume || applying}
                            onPress={() => {
                              setResumeMeta(null);
                              setResumeUploadError(null);
                            }}
                          />
                        </View>
                      </View>
                    ) : (
                      <VButton
                        title={
                          uploadingResume
                            ? 'Uploading Private Resume...'
                            : 'Select Resume (PDF / DOC / DOCX)'
                        }
                        variant="outline"
                        loading={uploadingResume}
                        onPress={() => void handlePickAndUploadResume()}
                      />
                    )}
                    {resumeUploadError && (
                      <Text style={{ fontSize: 12, color: theme.danger }}>{resumeUploadError}</Text>
                    )}
                  </View>
                  <VButton
                    title="Submit Application"
                    loading={applying}
                    disabled={uploadingResume || applying}
                    onPress={() => void handleApply()}
                  />
                </VCard>
              )
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  posterRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4 },
});
