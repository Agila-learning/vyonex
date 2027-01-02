import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StoryFeedGroup, StoryHighlightItem } from '@vyonex/shared-types';
import { StoryViewerModal } from './StoryViewerModal';
import { useTheme } from '../context/ThemeContext';
import { resolveMediaUrl, userApi } from '../lib/api';

interface StoryHighlightsStripProps {
  userId: string;
  creatorName: string;
  creatorAvatarUrl?: string;
  creatorVerified?: boolean;
  isOwnProfile?: boolean;
  onAddStory?: () => void;
}

export const StoryHighlightsStrip: React.FC<StoryHighlightsStripProps> = ({
  userId,
  creatorName,
  creatorAvatarUrl,
  creatorVerified,
  isOwnProfile,
  onAddStory,
}) => {
  const { theme } = useTheme();
  const [highlights, setHighlights] = useState<StoryHighlightItem[]>([]);
  const [viewerGroups, setViewerGroups] = useState<StoryFeedGroup[]>([]);
  const [viewerOpen, setViewerOpen] = useState(false);

  const loadHighlights = useCallback(async () => {
    try {
      const res = await userApi.stories.listUserHighlights(userId);
      setHighlights(res.data ?? []);
    } catch {
      // Ignore transient highlight load failure
    }
  }, [userId]);

  useEffect(() => {
    void loadHighlights();
  }, [loadHighlights]);

  if (!isOwnProfile && highlights.length === 0) return null;

  const openHighlight = (hl: StoryHighlightItem) => {
    if (!hl.stories || hl.stories.length === 0) return;
    setViewerGroups([
      {
        creator: {
          userId,
          username: creatorName.toLowerCase().replace(/\s+/g, '_'),
          fullName: creatorName,
          avatarUrl: creatorAvatarUrl,
          isVerified: Boolean(creatorVerified),
          activeRole: 'CREATOR',
        },
        hasUnseen: false,
        latestCreatedAt: hl.stories[0]?.createdAt ?? new Date().toISOString(),
        stories: hl.stories,
      },
    ]);
    setViewerOpen(true);
  };

  return (
    <View style={styles.container}>
      <Text style={[styles.heading, { color: theme.textSecondary }]}>
        Story Highlights
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {isOwnProfile && onAddStory && (
          <TouchableOpacity onPress={onAddStory} style={styles.item}>
            <View
              style={[
                styles.circle,
                {
                  borderColor: theme.border,
                  backgroundColor: theme.surfaceSubtle,
                  borderStyle: 'dashed',
                },
              ]}
            >
              <Ionicons name="add" size={24} color={theme.secondary} />
            </View>
            <Text style={[styles.label, { color: theme.textSecondary }]} numberOfLines={1}>
              New Story
            </Text>
          </TouchableOpacity>
        )}

        {highlights.map((hl) => {
          const cover = resolveMediaUrl(hl.coverUrl ?? hl.stories?.[0]?.thumbnailUrl ?? hl.stories?.[0]?.mediaUrl);
          return (
            <TouchableOpacity
              key={hl.id}
              onPress={() => openHighlight(hl)}
              style={styles.item}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={['#356DF3', '#8055E8']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.ring}
              >
                <View style={[styles.inner, { backgroundColor: theme.surface }]}>
                  {cover ? (
                    <Image source={{ uri: cover }} style={styles.coverImg} />
                  ) : (
                    <Ionicons name="albums-outline" size={20} color={theme.secondary} />
                  )}
                </View>
              </LinearGradient>
              <Text style={[styles.label, { color: theme.textPrimary }]} numberOfLines={1}>
                {hl.title}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <StoryViewerModal
        visible={viewerOpen}
        groups={viewerGroups}
        initialGroupIndex={0}
        onClose={() => setViewerOpen(false)}
        onStoryMutated={() => void loadHighlights()}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 8 },
  heading: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  row: { gap: 12, alignItems: 'center', paddingVertical: 2 },
  item: { width: 64, alignItems: 'center', gap: 4 },
  circle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    width: 54,
    height: 54,
    borderRadius: 27,
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    width: '100%',
    height: '100%',
    borderRadius: 25,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverImg: { width: '100%', height: '100%' },
  label: { fontSize: 11, fontWeight: '600', textAlign: 'center', width: '100%' },
});
