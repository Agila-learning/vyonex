import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VideoCommentItem, VideoItem } from '@vyonex/shared-types';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

interface CommentsModalProps {
  video: VideoItem | null;
  onClose: () => void;
  onCommentCountChanged: (videoId: string, delta: number) => void;
}

export const CommentsModal: React.FC<CommentsModalProps> = ({
  video,
  onClose,
  onCommentCountChanged,
}) => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const [comments, setComments] = useState<VideoCommentItem[]>([]);
  const [repliesByParent, setRepliesByParent] = useState<Record<string, VideoCommentItem[]>>({});
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});
  const [loadingRepliesFor, setLoadingRepliesFor] = useState<Record<string, boolean>>({});
  const [inputText, setInputText] = useState('');
  const [replyTo, setReplyTo] = useState<VideoCommentItem | null>(null);
  const [editing, setEditing] = useState<VideoCommentItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const loadRepliesForParent = useCallback(
    async (parentId: string) => {
      if (!video) return;
      setLoadingRepliesFor((prev) => ({ ...prev, [parentId]: true }));
      try {
        const res = await userApi.comments.list(video.id, 1, 50, parentId);
        setRepliesByParent((prev) => ({ ...prev, [parentId]: res.data.items }));
        setExpandedParents((prev) => ({ ...prev, [parentId]: true }));
      } finally {
        setLoadingRepliesFor((prev) => ({ ...prev, [parentId]: false }));
      }
    },
    [video],
  );

  const loadComments = useCallback(async () => {
    if (!video) return;
    setLoading(true);
    try {
      const res = await userApi.comments.list(video.id, 1, 30);
      setComments(res.data.items);
      const parentsWithReplies = res.data.items.filter((c) => c.repliesCount > 0);
      if (parentsWithReplies.length > 0) {
        const entries = await Promise.all(
          parentsWithReplies.map(async (p) => {
            const repRes = await userApi.comments
              .list(video.id, 1, 50, p.id)
              .catch(() => null);
            return [p.id, repRes?.data.items ?? []] as const;
          }),
        );
        const replyMap: Record<string, VideoCommentItem[]> = {};
        const expandMap: Record<string, boolean> = {};
        for (const [parentId, items] of entries) {
          replyMap[parentId] = items;
          expandMap[parentId] = true;
        }
        setRepliesByParent(replyMap);
        setExpandedParents(expandMap);
      } else {
        setRepliesByParent({});
        setExpandedParents({});
      }
    } finally {
      setLoading(false);
    }
  }, [video]);

  useEffect(() => {
    if (!video) {
      setComments([]);
      setRepliesByParent({});
      setExpandedParents({});
      setReplyTo(null);
      setEditing(null);
      setInputText('');
      return;
    }
    void loadComments();
  }, [video, loadComments]);

  const toggleReplies = async (parentId: string) => {
    if (expandedParents[parentId]) {
      setExpandedParents((prev) => ({ ...prev, [parentId]: false }));
      return;
    }
    if (repliesByParent[parentId]) {
      setExpandedParents((prev) => ({ ...prev, [parentId]: true }));
      return;
    }
    await loadRepliesForParent(parentId);
  };

  const handleSubmit = async () => {
    const trimmed = inputText.trim();
    if (!video || !trimmed || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (editing) {
        const res = await userApi.comments.update(editing.id, trimmed);
        if (editing.parentCommentId) {
          const parentId = editing.parentCommentId;
          setRepliesByParent((prev) => ({
            ...prev,
            [parentId]: (prev[parentId] ?? []).map((r) =>
              r.id === editing.id ? res.data : r,
            ),
          }));
        } else {
          setComments((prev) => prev.map((c) => (c.id === editing.id ? res.data : c)));
        }
        setEditing(null);
        setInputText('');
        return;
      }

      const parentId = replyTo?.parentCommentId ?? replyTo?.id;
      const res = await userApi.comments.create(video.id, trimmed, parentId);
      if (parentId) {
        setRepliesByParent((prev) => ({
          ...prev,
          [parentId]: [res.data, ...(prev[parentId] ?? [])],
        }));
        setExpandedParents((prev) => ({ ...prev, [parentId]: true }));
        setComments((prev) =>
          prev.map((c) =>
            c.id === parentId ? { ...c, repliesCount: (c.repliesCount ?? 0) + 1 } : c,
          ),
        );
      } else {
        setComments((prev) => [res.data, ...prev]);
      }
      onCommentCountChanged(video.id, 1);
      setReplyTo(null);
      setInputText('');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleDelete = async (comment: VideoCommentItem) => {
    if (!video) return;
    await userApi.comments.remove(comment.id);
    if (comment.parentCommentId) {
      const parentId = comment.parentCommentId;
      setRepliesByParent((prev) => ({
        ...prev,
        [parentId]: (prev[parentId] ?? []).filter((r) => r.id !== comment.id),
      }));
      setComments((prev) =>
        prev.map((c) =>
          c.id === parentId
            ? { ...c, repliesCount: Math.max(0, (c.repliesCount ?? 0) - 1) }
            : c,
        ),
      );
    } else {
      setComments((prev) => prev.filter((c) => c.id !== comment.id));
    }
    onCommentCountChanged(video.id, -1);
  };

  const handleToggleLike = async (comment: VideoCommentItem) => {
    const res = comment.isLiked
      ? await userApi.comments.unlike(comment.id)
      : await userApi.comments.like(comment.id);
    if (comment.parentCommentId) {
      const parentId = comment.parentCommentId;
      setRepliesByParent((prev) => ({
        ...prev,
        [parentId]: (prev[parentId] ?? []).map((r) =>
          r.id === comment.id
            ? { ...r, isLiked: res.data.liked, likesCount: res.data.likesCount }
            : r,
        ),
      }));
      return;
    }
    setComments((prev) =>
      prev.map((c) =>
        c.id === comment.id
          ? { ...c, isLiked: res.data.liked, likesCount: res.data.likesCount }
          : c,
      ),
    );
  };

  const handleReportComment = async (comment: VideoCommentItem) => {
    await userApi.reports
      .create({
        targetType: 'COMMENT',
        targetId: comment.id,
        reason: 'Inappropriate business comment',
      })
      .catch(() => {});
  };

  const renderCommentCard = (c: VideoCommentItem, isReply = false) => {
    const isOwn = c.authorId === user?.id;
    const loadedReplies = repliesByParent[c.id] ?? [];
    const replyTotal = Math.max(c.repliesCount ?? 0, loadedReplies.length);
    const isExpanded = Boolean(expandedParents[c.id]);

    return (
      <View
        key={c.id}
        style={[
          styles.item,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            ...(isReply ? { marginLeft: 18, borderLeftWidth: 3, borderLeftColor: theme.secondary } : {}),
          },
        ]}
      >
        <View style={styles.itemHeader}>
          <Text style={[styles.author, { color: theme.textPrimary }]}>
            {c.author.fullName} (@{c.author.username})
          </Text>
          {c.isEdited && (
            <Text style={{ color: theme.textMuted, fontSize: 11 }}>edited</Text>
          )}
        </View>
        <Text style={[styles.content, { color: theme.textSecondary }]}>{c.content}</Text>
        <View style={styles.itemActions}>
          <TouchableOpacity
            style={styles.inlineBtn}
            onPress={() => void handleToggleLike(c)}
          >
            <Ionicons
              name={c.isLiked ? 'heart' : 'heart-outline'}
              size={15}
              color={c.isLiked ? '#EF4444' : theme.textMuted}
            />
            <Text style={{ fontSize: 12, color: theme.textMuted }}>{c.likesCount}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              setEditing(null);
              setReplyTo(c);
            }}
          >
            <Text style={{ fontSize: 12, color: theme.secondary, fontWeight: '600' }}>
              Reply
            </Text>
          </TouchableOpacity>
          {isOwn ? (
            <>
              <TouchableOpacity
                onPress={() => {
                  setReplyTo(null);
                  setEditing(c);
                  setInputText(c.content);
                }}
              >
                <Text style={{ fontSize: 12, color: theme.textMuted }}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void handleDelete(c)}>
                <Text style={{ fontSize: 12, color: theme.danger }}>Delete</Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity onPress={() => void handleReportComment(c)}>
              <Text style={{ fontSize: 12, color: theme.textMuted }}>Report</Text>
            </TouchableOpacity>
          )}
        </View>

        {!isReply && replyTotal > 0 && (
          <TouchableOpacity
            onPress={() => void toggleReplies(c.id)}
            style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 4 }}
          >
            <Ionicons
              name={isExpanded ? 'chevron-up' : 'chevron-down'}
              size={14}
              color={theme.secondary}
            />
            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.secondary }}>
              {loadingRepliesFor[c.id]
                ? 'Loading replies...'
                : isExpanded
                ? `Hide replies (${replyTotal})`
                : `View replies (${replyTotal})`}
            </Text>
          </TouchableOpacity>
        )}

        {!isReply && isExpanded && loadedReplies.length > 0 && (
          <View style={{ marginTop: 8, gap: 8 }}>
            {loadedReplies.map((reply) => renderCommentCard(reply, true))}
          </View>
        )}
      </View>
    );
  };

  return (
    <Modal visible={Boolean(video)} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>
            Comments ({video?.commentsCount ?? 0})
          </Text>
          <TouchableOpacity onPress={onClose}>
            <Ionicons name="close" size={24} color={theme.textPrimary} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.list}>
          {loading ? (
            <Text style={{ color: theme.textSecondary }}>Loading comments...</Text>
          ) : comments.length === 0 ? (
            <Text style={{ color: theme.textSecondary }}>
              Start the business discussion with the first comment.
            </Text>
          ) : (
            comments.map((c) => renderCommentCard(c, false))
          )}
        </ScrollView>

        {(replyTo || editing) && (
          <View style={[styles.contextBanner, { backgroundColor: theme.infoSoft }]}>
            <Text style={{ fontSize: 12, color: theme.secondary }}>
              {editing ? `Editing comment` : `Replying to @${replyTo?.author.username}`}
            </Text>
            <TouchableOpacity
              onPress={() => {
                setReplyTo(null);
                setEditing(null);
                setInputText('');
              }}
            >
              <Ionicons name="close-circle" size={18} color={theme.secondary} />
            </TouchableOpacity>
          </View>
        )}

        <View style={[styles.composer, { borderTopColor: theme.border, backgroundColor: theme.surface }]}>
          <TextInput
            value={inputText}
            onChangeText={setInputText}
            placeholder="Write a constructive business comment..."
            placeholderTextColor={theme.textMuted}
            editable={!submitting}
            style={[styles.input, { color: theme.textPrimary, borderColor: theme.border }]}
          />
          <TouchableOpacity
            disabled={submitting || !inputText.trim()}
            onPress={() => void handleSubmit()}
            style={[
              styles.sendBtn,
              {
                backgroundColor: theme.secondary,
                opacity: submitting || !inputText.trim() ? 0.5 : 1,
              },
            ]}
          >
            <Ionicons name="send" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
  },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  list: { padding: 16, gap: 10 },
  item: { borderRadius: 14, borderWidth: 1, padding: 12, gap: 6 },
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between' },
  author: { fontSize: 13, fontWeight: '700' },
  content: { fontSize: 13, lineHeight: 18 },
  itemActions: { flexDirection: 'row', gap: 14, marginTop: 4, alignItems: 'center' },
  inlineBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  contextBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
