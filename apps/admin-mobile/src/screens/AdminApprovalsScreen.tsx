import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ResizeMode, Video } from 'expo-av';
import { VideoItem } from '@vyonex/shared-types';
import { formatDurationSeconds } from '@vyonex/shared-utils';
import { AdminBadge, AdminButton, AdminCard, AdminEmptyState, AdminInput, AdminSkeleton } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi, resolveAdminMediaUrl } from '../lib/api';

export const AdminApprovalsScreen: React.FC = () => {
  const { theme } = useTheme();
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<VideoItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadPending = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await adminMobileApi.admin.listPendingVideos(1, 25);
      setVideos(res.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load pending videos');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadPending();
  }, [loadPending]);

  const handleApprove = async (videoId: string) => {
    setBusyId(videoId);
    setError(null);
    try {
      await adminMobileApi.admin.approveVideo(videoId, 'Approved via Admin Mobile', true);
      await loadPending();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve video');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    if (rejectReason.trim().length < 5) {
      setError('Enter a rejection reason (min 5 characters)');
      return;
    }
    setBusyId(rejectTarget.id);
    try {
      await adminMobileApi.admin.rejectVideo(rejectTarget.id, rejectReason.trim());
      setRejectTarget(null);
      setRejectReason('');
      await loadPending();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject video');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadPending} />}
      >
        <Text style={[styles.heading, { color: theme.textPrimary }]}>Video Approvals</Text>
        <Text style={[styles.sub, { color: theme.textSecondary }]}>
          {videos.length} pending moderation review
        </Text>

        {error && <Text style={{ color: theme.danger, fontSize: 13 }}>{error}</Text>}

        {refreshing && videos.length === 0 ? (
          <View style={{ gap: 10 }}>
            <AdminSkeleton height={160} />
            <AdminSkeleton height={160} />
          </View>
        ) : videos.length === 0 && !refreshing ? (
          <AdminEmptyState
            icon="checkmark-done-circle-outline"
            title="Queue Clear"
            description="No uploaded business videos are currently awaiting moderation review."
          />
        ) : (
          videos.map((v) => (
            <AdminCard key={v.id} style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary, flex: 1 }]}>
                  {v.title}
                </Text>
                <AdminBadge label={v.category} tone="blue" />
              </View>

              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                By {v.creator.fullName} (@{v.creator.username}) · {v.originalLanguage} ·{' '}
                {formatDurationSeconds(v.durationSeconds)}
              </Text>

              {resolveAdminMediaUrl(v.videoUrl) && (
                <Video
                  source={{ uri: resolveAdminMediaUrl(v.videoUrl)! }}
                  posterSource={resolveAdminMediaUrl(v.thumbnailUrl) ? { uri: resolveAdminMediaUrl(v.thumbnailUrl)! } : undefined}
                  useNativeControls
                  resizeMode={ResizeMode.CONTAIN}
                  style={styles.videoPlayer}
                />
              )}

              <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{v.description}</Text>

              <View style={styles.actions}>
                <AdminButton
                  title="Reject"
                  variant="danger"
                  loading={busyId === v.id}
                  onPress={() => {
                    setRejectTarget(v);
                    setRejectReason('');
                  }}
                  style={{ flex: 1 }}
                />
                <AdminButton
                  title="Approve & Publish"
                  loading={busyId === v.id}
                  onPress={() => void handleApprove(v.id)}
                  style={{ flex: 1 }}
                />
              </View>
            </AdminCard>
          ))
        )}
      </ScrollView>

      <Modal visible={Boolean(rejectTarget)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <AdminCard style={{ width: '100%', gap: 12 }}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
              Reject Video: {rejectTarget?.title}
            </Text>
            <AdminInput
              label="Rejection Reason"
              placeholder="Explain why this video was rejected..."
              value={rejectReason}
              onChangeText={setRejectReason}
              multiline
            />
            <View style={styles.actions}>
              <AdminButton
                title="Cancel"
                variant="outline"
                onPress={() => setRejectTarget(null)}
                style={{ flex: 1 }}
              />
              <AdminButton
                title="Confirm Reject"
                variant="danger"
                loading={Boolean(busyId)}
                onPress={() => void handleConfirmReject()}
                style={{ flex: 1 }}
              />
            </View>
          </AdminCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  heading: { fontSize: 22, fontWeight: '800' },
  sub: { fontSize: 13, marginTop: -6 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  videoPlayer: { width: '100%', height: 210, borderRadius: 12, backgroundColor: '#000' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,18,32,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
});
