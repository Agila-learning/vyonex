import React, { useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { ResizeMode, Video } from 'expo-av';
import { Ionicons } from '@expo/vector-icons';
import {
  StoryMediaType,
  StoryPrivacy,
  VIDEO_CATEGORIES,
  VideoCategory,
} from '@vyonex/shared-types';
import { VBadge, VButton, VCard, VHeader, VInput, useVToast } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

interface UploadStoryScreenProps {
  onBack: () => void;
  onPublished: () => void;
}

export const UploadStoryScreen: React.FC<UploadStoryScreenProps> = ({
  onBack,
  onPublished,
}) => {
  const { theme } = useTheme();
  const { showToast } = useVToast();

  const [asset, setAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [mediaType, setMediaType] = useState<StoryMediaType>('IMAGE');
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState<VideoCategory>('Startup Ideas');
  const [privacy, setPrivacy] = useState<StoryPrivacy>('PUBLIC');
  const [linkUrl, setLinkUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickMedia = async (type: StoryMediaType) => {
    setError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Media library permission is required to select a story.');
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes:
        type === 'VIDEO'
          ? ImagePicker.MediaTypeOptions.Videos
          : ImagePicker.MediaTypeOptions.Images,
      allowsEditing: type === 'IMAGE',
      quality: 0.85,
      videoMaxDuration: 30,
    });

    if (!res.canceled && res.assets[0]) {
      setAsset(res.assets[0]);
      setMediaType(type);
    }
  };

  const handlePublish = async () => {
    if (!asset) {
      setError('Select an image or short video (up to 30s) first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const filename =
        asset.fileName ||
        `story.${mediaType === 'VIDEO' ? 'mp4' : 'jpg'}`;
      const mimeType =
        asset.mimeType ||
        (mediaType === 'VIDEO' ? 'video/mp4' : 'image/jpeg');

      const uploadRes = await userApi.stories.uploadMedia({
        uri: asset.uri,
        name: filename,
        mimeType,
      });
      await userApi.stories.create({
        mediaType,
        storageKey: uploadRes.data.storageKey,
        storageProvider: uploadRes.data.storageProvider as 'local' | 's3' | 'cloudinary',
        mediaUrl: uploadRes.data.mediaUrl,
        caption: caption.trim() || undefined,
        category,
        privacy,
        linkUrl: linkUrl.trim() || undefined,
      });

      showToast('Story Published', 'Live for 24 hours with your network!', 'success');
      onPublished();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to publish story';
      setError(msg);
      showToast('Upload Failed', msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <VHeader
          title="Share a 24h Story"
          subtitle="Quick business updates, behind-the-scenes & launches"
          onBack={onBack}
        />

        <VCard style={{ gap: 12 }}>
          <View style={styles.pickerRow}>
            <VButton
              title="Pick Photo"
              variant={mediaType === 'IMAGE' && asset ? 'primary' : 'outline'}
              leftIcon={<Ionicons name="image-outline" size={16} color={mediaType === 'IMAGE' && asset ? '#FFFFFF' : theme.secondary} />}
              onPress={() => void pickMedia('IMAGE')}
              style={{ flex: 1 }}
            />
            <VButton
              title="Pick Video (≤30s)"
              variant={mediaType === 'VIDEO' && asset ? 'primary' : 'outline'}
              leftIcon={<Ionicons name="videocam-outline" size={16} color={mediaType === 'VIDEO' && asset ? '#FFFFFF' : theme.secondary} />}
              onPress={() => void pickMedia('VIDEO')}
              style={{ flex: 1 }}
            />
          </View>

          {asset ? (
            <View style={[styles.previewBox, { borderColor: theme.border }]}>
              {mediaType === 'VIDEO' ? (
                <Video
                  source={{ uri: asset.uri }}
                  style={styles.previewMedia}
                  resizeMode={ResizeMode.CONTAIN}
                  useNativeControls
                />
              ) : (
                <Image
                  source={{ uri: asset.uri }}
                  style={styles.previewMedia}
                  resizeMode="contain"
                />
              )}
              <View style={{ position: 'absolute', top: 10, right: 10 }}>
                <VBadge label={mediaType} tone="cyan" />
              </View>
            </View>
          ) : (
            <View style={[styles.emptyBox, { borderColor: theme.border, backgroundColor: theme.surfaceSubtle }]}>
              <Ionicons name="sparkles-outline" size={32} color={theme.secondary} />
              <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                Choose a photo or 30s vertical clip to preview
              </Text>
            </View>
          )}

          <VInput
            label="Caption (Optional)"
            placeholder="What's happening at your startup or team today?"
            value={caption}
            onChangeText={setCaption}
            multiline
            maxLength={280}
          />

          <VInput
            label="Reference Link (Optional)"
            placeholder="https://example.com/launch"
            value={linkUrl}
            onChangeText={setLinkUrl}
            autoCapitalize="none"
          />

          <View style={{ gap: 6 }}>
            <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Visibility</Text>
            <View style={styles.chipRow}>
              {(['PUBLIC', 'FOLLOWERS'] as StoryPrivacy[]).map((p) => {
                const active = privacy === p;
                return (
                  <TouchableOpacity
                    key={p}
                    onPress={() => setPrivacy(p)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.secondary : theme.surfaceSubtle,
                        borderColor: active ? theme.secondary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                      {p === 'PUBLIC' ? 'Public Feed' : 'Followers Only'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Category</Text>
            <View style={styles.chipRow}>
              {VIDEO_CATEGORIES.map((c) => {
                const active = category === c;
                return (
                  <TouchableOpacity
                    key={c}
                    onPress={() => setCategory(c)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.primary : theme.surfaceSubtle,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : theme.textPrimary, fontSize: 11, fontWeight: '600' }}>
                      {c}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {error ? (
            <Text style={{ color: '#DC2626', fontSize: 12, fontWeight: '600' }}>{error}</Text>
          ) : null}

          <VButton
            title="Publish 24h Story"
            loading={busy}
            disabled={!asset}
            onPress={() => void handlePublish()}
            leftIcon={<Ionicons name="paper-plane-outline" size={16} color="#FFFFFF" />}
          />
        </VCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14 },
  pickerRow: { flexDirection: 'row', gap: 10 },
  previewBox: {
    height: 300,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: '#0B1220',
  },
  previewMedia: { width: '100%', height: '100%' },
  emptyBox: {
    height: 180,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  fieldLabel: { fontSize: 12, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
  },
});
