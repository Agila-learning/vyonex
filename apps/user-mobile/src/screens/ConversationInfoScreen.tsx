import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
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
import { ConversationItem, UserPresenceInfo } from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import { VBadge, VButton, VCard, VHeader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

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
  const [conv, setConv] = useState<ConversationItem | null>(null);
  const [myPresence, setMyPresence] = useState<UserPresenceInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, pRes] = await Promise.all([
        userApi.messages.getConversation(conversationId),
        user?.id ? userApi.messages.getPresence([user.id]) : Promise.resolve({ data: [] }),
      ]);
      setConv(cRes.data);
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
    Alert.alert(
      'Delete from Inbox',
      'Remove this conversation from your personal inbox view?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            await userApi.messages.deleteConversationForMe(conversationId);
            onDeletedConversation();
          },
        },
      ],
    );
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
