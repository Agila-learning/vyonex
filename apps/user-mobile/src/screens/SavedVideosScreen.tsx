import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { VideoItem } from '@vyonex/shared-types';
import { formatCompactCount } from '@vyonex/shared-utils';
import { VBadge, VButton, VCard, VEmptyState, VHeader } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

export const SavedVideosScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { theme } = useTheme();
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadSaved = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userApi.videos.getSaved(1, 30);
      setVideos(res.data.items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  const removeSaved = async (videoId: string) => {
    await userApi.videos.unsave(videoId);
    setVideos((prev) => prev.filter((v) => v.id !== videoId));
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadSaved} />}
      >
        <VHeader title="Saved Videos" subtitle="Your bookmarked business insights" onBack={onBack} />
        {videos.length === 0 && !loading ? (
          <VEmptyState
            icon="bookmark-outline"
            title="No saved videos yet"
            description="Bookmark videos from the Home feed to revisit them here anytime."
          />
        ) : (
          videos.map((v) => (
            <VCard key={v.id} style={{ gap: 8 }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                {v.title}
              </Text>
              <VBadge label={v.category} tone="blue" />
              <Text style={{ color: theme.textSecondary, fontSize: 12 }} numberOfLines={2}>
                {v.description}
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                By @{v.creator.username} · {formatCompactCount(v.viewsCount)} views
              </Text>
              <VButton
                title="Remove from Saved"
                variant="outline"
                onPress={() => void removeSaved(v.id)}
                style={{ height: 38 }}
              />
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
});
