import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StoryFeedGroup } from '@vyonex/shared-types';
import { VAvatar } from './ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { resolveMediaUrl, userApi } from '../lib/api';

interface StoryBarProps {
  onOpenStoryGroup: (groups: StoryFeedGroup[], startIndex: number) => void;
  onAddStory: () => void;
  refreshSignal?: number;
}

export const StoryBar: React.FC<StoryBarProps> = ({
  onOpenStoryGroup,
  onAddStory,
  refreshSignal = 0,
}) => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const [groups, setGroups] = useState<StoryFeedGroup[]>([]);
  const [loading, setLoading] = useState(true);

  const loadStories = useCallback(async () => {
    try {
      const res = await userApi.stories.getFeed();
      setGroups(res.data ?? []);
    } catch {
      // Keep feed functional even if stories fail transiently
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStories();
  }, [loadStories, refreshSignal]);

  const ownIndex = user
    ? groups.findIndex((g) => g.creator.userId === user.id)
    : -1;
  const ownGroup = ownIndex >= 0 ? groups[ownIndex] : null;
  const otherGroups = groups.filter((g) => g.creator.userId !== user?.id);
  const orderedGroups = ownGroup ? [ownGroup, ...otherGroups] : otherGroups;

  return (
    <View
      style={[
        styles.wrapper,
        { backgroundColor: theme.surface, borderBottomColor: theme.border },
      ]}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {/* Add Story / Own Story Avatar */}
        <View style={styles.item}>
          <TouchableOpacity
            onPress={() => {
              if (ownGroup) {
                onOpenStoryGroup(orderedGroups, 0);
              } else {
                onAddStory();
              }
            }}
            activeOpacity={0.85}
            style={styles.ringWrap}
            accessibilityLabel={ownGroup ? 'View your story' : 'Add a story'}
          >
            <LinearGradient
              colors={
                ownGroup && ownGroup.hasUnseen
                  ? ['#F59E0B', '#EC4899', '#8055E8']
                  : ownGroup
                  ? ['#64748B', '#94A3B8']
                  : ['#356DF3', '#8055E8']
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.ringGradient}
            >
              <View style={[styles.ringInner, { backgroundColor: theme.surface }]}>
                <VAvatar
                  name={user?.fullName ?? 'You'}
                  imageUrl={resolveMediaUrl(user?.avatarUrl) ?? user?.avatarUrl}
                  size="md"
                />
              </View>
            </LinearGradient>
            <TouchableOpacity
              onPress={onAddStory}
              accessibilityLabel="Create new story"
              style={[
                styles.addBadge,
                { backgroundColor: theme.secondary, borderColor: theme.surface },
              ]}
            >
              <Ionicons name="add" size={13} color="#FFFFFF" />
            </TouchableOpacity>
          </TouchableOpacity>
          <Text
            style={[styles.label, { color: theme.textPrimary }]}
            numberOfLines={1}
          >
            {ownGroup ? 'Your Story' : 'Add Story'}
          </Text>
        </View>

        {loading && groups.length === 0 && (
          <View style={styles.loadingPill}>
            <ActivityIndicator size="small" color={theme.secondary} />
          </View>
        )}

        {otherGroups.map((group) => {
          const orderedIndex = orderedGroups.findIndex(
            (g) => g.creator.userId === group.creator.userId,
          );
          return (
            <TouchableOpacity
              key={group.creator.userId}
              style={styles.item}
              activeOpacity={0.85}
              onPress={() => onOpenStoryGroup(orderedGroups, Math.max(0, orderedIndex))}
              accessibilityLabel={`View stories from ${group.creator.fullName}`}
            >
              <LinearGradient
                colors={
                  group.hasUnseen
                    ? ['#F59E0B', '#EC4899', '#8055E8']
                    : [theme.border, theme.surfaceSubtle]
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.ringGradient}
              >
                <View style={[styles.ringInner, { backgroundColor: theme.surface }]}>
                  <VAvatar
                    name={group.creator.fullName}
                    imageUrl={resolveMediaUrl(group.creator.avatarUrl) ?? group.creator.avatarUrl}
                    size="md"
                    verified={group.creator.isVerified}
                  />
                </View>
              </LinearGradient>
              <Text
                style={[
                  styles.label,
                  {
                    color: group.hasUnseen ? theme.textPrimary : theme.textMuted,
                    fontWeight: group.hasUnseen ? '700' : '500',
                  },
                ]}
                numberOfLines={1}
              >
                {group.creator.fullName.split(' ')[0]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    borderBottomWidth: 1,
    paddingVertical: 8,
  },
  row: {
    paddingHorizontal: 14,
    gap: 12,
    alignItems: 'center',
  },
  item: {
    width: 66,
    alignItems: 'center',
    gap: 4,
  },
  ringWrap: {
    position: 'relative',
  },
  ringGradient: {
    width: 58,
    height: 58,
    borderRadius: 29,
    padding: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringInner: {
    width: '100%',
    height: '100%',
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  addBadge: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
    textAlign: 'center',
    width: '100%',
  },
  loadingPill: {
    paddingHorizontal: 16,
    justifyContent: 'center',
    height: 58,
  },
});
