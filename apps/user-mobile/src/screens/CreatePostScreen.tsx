import React, { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { FeedPostAttachment, FeedPostFormat } from '@vyonex/shared-types';
import { createFeedPostSchema } from '@vyonex/validation';
import { VButton, VCard, VHeader, VInput, VSegmentedControl, useVToast } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

export const CreatePostScreen: React.FC<{
  onBack: () => void;
  onCreated: () => void;
}> = ({ onBack, onCreated }) => {
  const { theme } = useTheme();
  const { showToast } = useVToast();

  const [format, setFormat] = useState<FeedPostFormat>('TEXT');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('');
  const [hashtagsText, setHashtagsText] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [attachments, setAttachments] = useState<FeedPostAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAttachMedia = async () => {
    setError(null);
    const pick = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      quality: 0.85,
    });
    if (pick.canceled || !pick.assets[0]) return;
    const asset = pick.assets[0];
    setUploading(true);
    try {
      const fd = new FormData();
      if (Platform.OS === 'web' && (asset as unknown as { file?: File }).file) {
        fd.append('file', (asset as unknown as { file: File }).file);
      } else {
        const isVid = asset.type === 'video';
        fd.append('file', {
          uri: asset.uri,
          name: asset.fileName || `post-${Date.now()}.${isVid ? 'mp4' : 'jpg'}`,
          type: asset.mimeType || (isVid ? 'video/mp4' : 'image/jpeg'),
        } as unknown as Blob);
      }
      const res = await userApi.posts.uploadMedia(fd);
      setAttachments((prev) => [...prev, res.data]);
      setFormat('MEDIA');
      showToast('Post media uploaded', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload post media');
    } finally {
      setUploading(false);
    }
  };

  const handlePublish = async () => {
    setError(null);
    const payload = {
      format,
      title: title.trim() || undefined,
      content: content.trim(),
      category: category.trim() || undefined,
      hashtags: hashtagsText
        .split(/[\s,]+/)
        .map((t) => t.replace(/^#+/, '').trim())
        .filter(Boolean),
      externalUrl: externalUrl.trim() || undefined,
      attachments,
    };

    const parsed = createFeedPostSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please review post fields');
      return;
    }

    setSaving(true);
    try {
      await userApi.posts.create(parsed.data);
      showToast('Post published', 'success');
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish post');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.background }]}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <VHeader title="Create Professional Post" onBack={onBack} />
        <VSegmentedControl
          options={[
            { key: 'TEXT', label: 'Text / Article Post' },
            { key: 'MEDIA', label: 'Photo / Video Post' },
          ]}
          selectedKey={format}
          onSelect={(v) => setFormat(v as FeedPostFormat)}
        />
        <VCard style={{ gap: 12 }}>
          <VInput label="Headline / Title (Optional)" value={title} onChangeText={setTitle} />
          <VInput
            label="Post Content *"
            value={content}
            onChangeText={setContent}
            multiline
            placeholder="Share an announcement, hiring note, insight, or showcase..."
          />
          <VInput label="Category (Optional)" value={category} onChangeText={setCategory} />
          <VInput
            label="Hashtags (space or comma separated)"
            value={hashtagsText}
            onChangeText={setHashtagsText}
            placeholder="saas, startup, hiring"
          />
          <VInput label="External Link (HTTPS Optional)" value={externalUrl} onChangeText={setExternalUrl} />

          {format === 'MEDIA' && (
            <View style={{ gap: 8 }}>
              <VButton
                title={`Attach Image or Video (${attachments.length}/6)`}
                variant="outline"
                loading={uploading}
                onPress={() => void handleAttachMedia()}
              />
              {attachments.map((att) => (
                <Text key={att.id} style={{ fontSize: 12, color: theme.secondary }}>
                  ✓ {att.mediaType}: {att.storageKey}
                </Text>
              ))}
            </View>
          )}

          {error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}
          <VButton title="Publish Post" loading={saving} onPress={() => void handlePublish()} />
        </VCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
});
