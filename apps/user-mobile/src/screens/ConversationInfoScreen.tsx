import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ConversationItem, MessageAttachment, UserPresenceInfo } from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import { VBadge, VButton, VCard, VConfirmModal, VHeader, VTintedBand, useVToast } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { resolveMediaUrl, userApi } from '../lib/api';

interface ConversationInfoScreenProps {
  conversationId: string;
  onBack: () => void;
  onOpenProfile: (userId: string) => void;
  onOpenProject?: (projectId: string) => void;
  onDeletedConversation: () => void;
}

export const ConversationInfoScreen: React.FC<ConversationInfoScreenProps> = ({
  conversationId,
  onBack,
  onOpenProfile,
  onOpenProject,
  onDeletedConversation,
}) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const { showToast } = useVToast();
  const [conv, setConv] = useState<ConversationItem | null>(null);
  const [sharedAttachments, setSharedAttachments] = useState<
    Array<{
      messageId: string;
      senderId?: string;
      senderName: string;
      createdAt: string;
      attachment: MessageAttachment;
    }>
  >([]);
  const [myPresence, setMyPresence] = useState<UserPresenceInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, aRes, pRes] = await Promise.all([
        userApi.messages.getConversation(conversationId),
        userApi.messages.listAttachments(conversationId, 1, 20).catch(() => null),
        user?.id ? userApi.messages.getPresence([user.id]) : Promise.resolve({ data: [] }),
      ]);
      setConv(cRes.data);
      if (aRes) setSharedAttachments(aRes.data.items);
      setMyPresence(pRes.data[0] ?? null);
    } finally {
      setLoading(false);
    }
  }, [conversationId, user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleMute = async (val: boolean) => {
    const res = await userApi.messages.muteConversation(conversationId, val);
    setConv(res.data);
  };

  const toggleArchive = async (val: boolean) => {
    const res = await userApi.messages.archiveConversation(conversationId, val);
    setConv(res.data);
  };

  const updatePrivacy = async (
    patch: Partial<{
      availability: 'AVAILABLE' | 'BUSY' | 'AWAY';
      showOnlineStatus: boolean;
      showLastSeen: boolean;
    }>,
  ) => {
    const res = await userApi.messages.updatePresencePrivacy(patch);
    setMyPresence(res.data);
  };

  const handleDeleteForMe = () => {
    setConfirmDeleteOpen(true);
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await userApi.messages.deleteConversationForMe(conversationId);
      setConfirmDeleteOpen(false);
      showToast('Removed', 'Conversation removed from your inbox view.', 'info');
      onDeletedConversation();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader title="Conversation Details" onBack={onBack} />

        {conv && (
          <>
            <VCard style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary, flex: 1 }}>
                  {conv.title}
                </Text>
                <VBadge
                  label={conv.type === 'PROJECT_GROUP' ? 'Project Group' : 'Direct Chat'}
                  tone={conv.type === 'PROJECT_GROUP' ? 'violet' : 'cyan'}
                />
              </View>
              {conv.projectId && onOpenProject && (
                <VButton
                  title="Open Linked Project"
                  variant="outline"
                  onPress={() => onOpenProject(conv.projectId!)}
                />
              )}
            </VCard>

            <VCard style={{ gap: 10 }}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                Participants ({conv.participants.length})
              </Text>
              {conv.participants.map((m) => (
                <TouchableOpacity
                  key={m.userId}
                  onPress={() => onOpenProfile(m.userId)}
                  style={[styles.memberRow, { borderColor: theme.border }]}
                >
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                        {m.fullName}
                      </Text>
                      {m.isVerified && (
                        <Ionicons name="checkmark-circle" size={14} color={theme.secondary} />
                      )}
                      {m.isOnline && <VBadge label="Online" tone="success" />}
                    </View>
                    <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                      @{m.username} · {getRoleLabel(m.activeRole)} ({m.roleInChat})
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
                </TouchableOpacity>
              ))}
            </VCard>

            <VCard style={{ gap: 12 }}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                Conversation Preferences
              </Text>
              <View style={styles.rowBetween}>
                <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                  Mute Notifications
                </Text>
                <Switch value={conv.isMuted} onValueChange={(v) => void toggleMute(v)} />
              </View>
              <View style={styles.rowBetween}>
                <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                  Archive Conversation
                </Text>
                <Switch value={conv.isArchived} onValueChange={(v) => void toggleArchive(v)} />
              </View>
              <VButton
                title="Remove from My Inbox"
                variant="outline"
                onPress={handleDeleteForMe}
              />
            </VCard>

            {conv.leadContext && (
              <VTintedBand tone="blue" style={{ gap: 4 }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: theme.textPrimary }}>
                  Enquiry Context · {conv.leadContext.referenceNumber}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  {conv.leadContext.businessName} · Status: {conv.leadContext.status}
                </Text>
              </VTintedBand>
            )}

            <VCard style={{ gap: 10 }}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                Shared Media &amp; Documents ({sharedAttachments.length})
              </Text>
              {sharedAttachments.length === 0 ? (
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  No images, PDFs, or business documents shared in this conversation yet.
                </Text>
              ) : (
                sharedAttachments.map(({ messageId, senderName, createdAt, attachment }) => {
                  const resolved = resolveMediaUrl(attachment.url) ?? attachment.url;
                  return (
                    <TouchableOpacity
                      key={`${messageId}_${attachment.id}`}
                      onPress={() => void Linking.openURL(resolved)}
                      style={[styles.memberRow, { borderColor: theme.border, gap: 10 }]}
                    >
                      {attachment.kind === 'IMAGE' ? (
                        <Image
                          source={{ uri: resolved }}
                          style={{ width: 40, height: 40, borderRadius: 8 }}
                        />
                      ) : (
                        <Ionicons
                          name={attachment.kind === 'PDF' ? 'document-text-outline' : 'attach-outline'}
                          size={24}
                          color={theme.secondary}
                        />
                      )}
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                          {attachment.fileName}
                        </Text>
                        <Text style={{ fontSize: 11, color: theme.textMuted }}>
                          {senderName} · {Math.max(1, Math.round(attachment.sizeBytes / 1024))} KB · {new Date(createdAt).toLocaleDateString()}
                        </Text>
                      </View>
                      <Ionicons name="open-outline" size={16} color={theme.secondary} />
                    </TouchableOpacity>
                  );
                })
              )}
            </VCard>
          </>
        )}

        {myPresence && (
          <VCard style={{ gap: 12 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              My Presence & Privacy
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['AVAILABLE', 'BUSY', 'AWAY'] as const).map((status) => (
                <TouchableOpacity
                  key={status}
                  onPress={() => void updatePrivacy({ availability: status })}
                  style={[
                    styles.availBtn,
                    {
                      backgroundColor:
                        myPresence.availability === status ? theme.secondary : theme.background,
                      borderColor:
                        myPresence.availability === status ? theme.secondary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color:
                        myPresence.availability === status ? '#FFFFFF' : theme.textSecondary,
                    }}
                  >
                    {status}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.rowBetween}>
              <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                Show Online Status to Peers
              </Text>
              <Switch
                value={myPresence.showOnlineStatus}
                onValueChange={(v) => void updatePrivacy({ showOnlineStatus: v })}
              />
            </View>
            <View style={styles.rowBetween}>
              <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                Show Last Seen Timestamp
              </Text>
              <Switch
                value={myPresence.showLastSeen}
                onValueChange={(v) => void updatePrivacy({ showLastSeen: v })}
              />
            </View>
          </VCard>
        )}
      </ScrollView>
      <VConfirmModal
        visible={confirmDeleteOpen}
        title="Delete from Inbox"
        description="Remove this conversation from your personal inbox view?"
        confirmLabel="Remove"
        destructive
        loading={deleting}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  availBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
});
