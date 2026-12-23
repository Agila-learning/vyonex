import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  ConversationItem,
  MessageItem,
  ProfessionalProfile,
  SOCKET_EVENTS,
  UserPresenceInfo,
} from '@vyonex/shared-types';
import { getInitials, getRoleLabel } from '@vyonex/shared-utils';
import { VBadge, VButton, VCard, VEmptyState, VHeader, VInput } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';
import { socketManager } from '../lib/socket';

interface MessagesInboxScreenProps {
  onBack?: () => void;
  onOpenChat: (conversationId: string) => void;
  onOpenProfile: (userId: string) => void;
}

export const MessagesInboxScreen: React.FC<MessagesInboxScreenProps> = ({
  onBack,
  onOpenChat,
  onOpenProfile,
}) => {
  const { theme } = useTheme();
  const { user } = useAuth();

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  // Start new direct conversation modal
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [peopleQuery, setPeopleQuery] = useState('');
  const [peopleResults, setPeopleResults] = useState<ProfessionalProfile[]>([]);
  const [searchingPeople, setSearchingPeople] = useState(false);

  // Quick action modal for a conversation
  const [actionConv, setActionConv] = useState<ConversationItem | null>(null);

  const loadConversations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await userApi.messages.listConversations({
        search: search.trim() || undefined,
        archived: showArchived,
        page: 1,
        limit: 30,
      });
      setConversations(res.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversations');
    } finally {
      setLoading(false);
    }
  }, [search, showArchived]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    let mounted = true;
    let activeSocket: ReturnType<typeof socketManager.getSocket> = null;

    const handleNewMessage = (msg: MessageItem) => {
      if (!mounted) return;
      setConversations((prev) => {
        const idx = prev.findIndex((c) => c.id === msg.conversationId);
        if (idx === -1) {
          void loadConversations();
          return prev;
        }
        const target = prev[idx];
        const isIncoming = msg.senderId && msg.senderId !== user?.id;
        const updated: ConversationItem = {
          ...target,
          lastMessagePreview: msg.isDeleted ? '[Message deleted]' : msg.content.slice(0, 140),
          lastMessageAt: msg.createdAt,
          lastMessageSenderId: msg.senderId,
          unreadCount: isIncoming ? target.unreadCount + 1 : target.unreadCount,
        };
        const rest = prev.filter((c) => c.id !== msg.conversationId);
        return [updated, ...rest];
      });
    };

    const handlePresence = (presence: UserPresenceInfo) => {
      if (!mounted) return;
      setConversations((prev) =>
        prev.map((c) => ({
          ...c,
          participants: c.participants.map((p) =>
            p.userId === presence.userId
              ? {
                  ...p,
                  isOnline: presence.isOnline,
                  lastSeenAt: presence.lastSeenAt,
                }
              : p,
          ),
        })),
      );
    };

    void (async () => {
      const sock = await socketManager.connect();
      if (!mounted || !sock) return;
      activeSocket = sock;
      setSocketConnected(sock.connected);
      sock.on('connect', () => mounted && setSocketConnected(true));
      sock.on('disconnect', () => mounted && setSocketConnected(false));
      sock.on(SOCKET_EVENTS.NEW_MESSAGE, handleNewMessage);
      sock.on(SOCKET_EVENTS.PRESENCE_UPDATE, handlePresence);
    })();

    return () => {
      mounted = false;
      if (activeSocket) {
        activeSocket.off(SOCKET_EVENTS.NEW_MESSAGE, handleNewMessage);
        activeSocket.off(SOCKET_EVENTS.PRESENCE_UPDATE, handlePresence);
      }
    };
  }, [user?.id, loadConversations]);

  const searchPeople = useCallback(async (queryText: string) => {
    setSearchingPeople(true);
    try {
      const res = await userApi.discover.search({
        q: queryText.trim() || undefined,
        type: 'users',
        limit: 20,
      });
      const combined = [...res.data.popularCreators, ...res.data.newBusinesses];
      const deduped = new Map<string, ProfessionalProfile>();
      combined.forEach((p) => {
        if (p.userId !== user?.id) {
          deduped.set(p.userId, p);
        }
      });
      setPeopleResults(Array.from(deduped.values()));
    } catch {
      setPeopleResults([]);
    } finally {
      setSearchingPeople(false);
    }
  }, [user?.id]);

  const openNewChatModal = () => {
    setNewChatOpen(true);
    void searchPeople('');
  };

  const handleStartDirectChat = async (targetUserId: string) => {
    try {
      const res = await userApi.messages.createOrGetDirectConversation(targetUserId);
      setNewChatOpen(false);
      await loadConversations();
      onOpenChat(res.data.id);
    } catch (err) {
      Alert.alert(
        'Cannot Start Chat',
        err instanceof Error ? err.message : 'Unable to start conversation',
      );
    }
  };

  const handleToggleArchive = async (conv: ConversationItem) => {
    await userApi.messages.archiveConversation(conv.id, !conv.isArchived);
    setActionConv(null);
    await loadConversations();
  };

  const handleToggleMute = async (conv: ConversationItem) => {
    await userApi.messages.muteConversation(conv.id, !conv.isMuted);
    setActionConv(null);
    await loadConversations();
  };

  const handleDeleteForMe = (conv: ConversationItem) => {
    Alert.alert(
      'Delete Conversation',
      'Remove this conversation from your inbox? Other participants retain their copy.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await userApi.messages.deleteConversationForMe(conv.id);
            setActionConv(null);
            await loadConversations();
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadConversations} />}
      >
        <VHeader
          title="Business Messages"
          subtitle={socketConnected ? 'Real-time Socket.IO connected' : 'Connecting real-time sync...'}
          onBack={onBack}
          rightElement={
            <VButton
              title="+ New Chat"
              onPress={openNewChatModal}
              style={{ height: 34, paddingHorizontal: 12 }}
            />
          }
        />

        {user?.messagingSuspended && (
          <VCard style={{ borderColor: theme.danger, borderWidth: 1.5, gap: 4 }}>
            <Text style={{ color: theme.danger, fontWeight: '700', fontSize: 13 }}>
              Messaging Privileges Suspended
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              Sending new messages is currently restricted by platform governance.
            </Text>
          </VCard>
        )}

        <VInput
          placeholder="Search conversations, collaborators, or messages..."
          value={search}
          onChangeText={setSearch}
        />

        <View style={styles.filterRow}>
          <TouchableOpacity
            onPress={() => setShowArchived(false)}
            style={[
              styles.chip,
              {
                backgroundColor: !showArchived ? theme.secondary : theme.surface,
                borderColor: !showArchived ? theme.secondary : theme.border,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: '700',
                color: !showArchived ? '#FFFFFF' : theme.textSecondary,
              }}
            >
              Active Inbox
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setShowArchived(true)}
            style={[
              styles.chip,
              {
                backgroundColor: showArchived ? theme.secondary : theme.surface,
                borderColor: showArchived ? theme.secondary : theme.border,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: '700',
                color: showArchived ? '#FFFFFF' : theme.textSecondary,
              }}
            >
              Archived
            </Text>
          </TouchableOpacity>
        </View>

        {error && (
          <VCard style={{ borderColor: theme.danger, borderWidth: 1 }}>
            <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>
          </VCard>
        )}

        {loading && conversations.length === 0 ? (
          <View style={{ paddingVertical: 28, alignItems: 'center' }}>
            <ActivityIndicator size="large" color={theme.secondary} />
          </View>
        ) : conversations.length === 0 ? (
          <VEmptyState
            icon="chatbubbles-outline"
            title={showArchived ? 'No archived conversations' : 'No business conversations yet'}
            description="Start a direct conversation with a founder, freelancer, or sponsor, or open a project collaboration chat."
          />
        ) : (
          conversations.map((conv) => {
            const peer =
              conv.type === 'DIRECT'
                ? conv.participants.find((p) => p.userId !== user?.id) ?? conv.participants[0]
                : undefined;

            return (
              <TouchableOpacity
                key={conv.id}
                onPress={() => onOpenChat(conv.id)}
                onLongPress={() => setActionConv(conv)}
              >
                <VCard
                  style={{
                    gap: 8,
                    borderColor: conv.unreadCount > 0 ? theme.secondary : theme.border,
                    borderWidth: conv.unreadCount > 0 ? 1.5 : 1,
                  }}
                >
                  <View style={styles.rowBetween}>
                    <View style={styles.avatarWrap}>
                      <View
                        style={[
                          styles.avatar,
                          {
                            backgroundColor:
                              conv.type === 'PROJECT_GROUP' ? theme.accent : theme.primary,
                          },
                        ]}
                      >
                        <Text style={styles.avatarText}>
                          {conv.type === 'PROJECT_GROUP'
                            ? 'PRJ'
                            : getInitials(conv.title || 'VY')}
                        </Text>
                      </View>
                      {peer?.isOnline && <View style={styles.onlineDot} />}
                    </View>

                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.titleRow}>
                        <Text
                          numberOfLines={1}
                          style={[styles.convTitle, { color: theme.textPrimary }]}
                        >
                          {conv.title}
                        </Text>
                        {peer?.isVerified && (
                          <Ionicons name="checkmark-circle" size={14} color={theme.secondary} />
                        )}
                        {conv.isMuted && (
                          <Ionicons name="volume-mute" size={14} color={theme.textMuted} />
                        )}
                      </View>

                      <Text
                        numberOfLines={1}
                        style={{ color: theme.textSecondary, fontSize: 12 }}
                      >
                        {conv.lastMessagePreview || 'Conversation started — say hello'}
                      </Text>
                    </View>

                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Text style={{ color: theme.textMuted, fontSize: 10 }}>
                        {conv.lastMessageAt
                          ? new Date(conv.lastMessageAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : ''}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        {conv.unreadCount > 0 && (
                          <View style={[styles.unreadBadge, { backgroundColor: theme.secondary }]}>
                            <Text style={styles.unreadText}>
                              {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                            </Text>
                          </View>
                        )}
                        <TouchableOpacity onPress={() => setActionConv(conv)} hitSlop={8}>
                          <Ionicons name="ellipsis-vertical" size={16} color={theme.textMuted} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>

                  <View style={styles.rowBetween}>
                    <VBadge
                      label={
                        conv.type === 'PROJECT_GROUP'
                          ? `Project Room · ${conv.participants.length} members`
                          : peer
                            ? getRoleLabel(peer.activeRole)
                            : 'Direct Chat'
                      }
                      tone={conv.type === 'PROJECT_GROUP' ? 'violet' : 'cyan'}
                    />
                    {peer && (
                      <TouchableOpacity onPress={() => onOpenProfile(peer.userId)}>
                        <Text style={{ fontSize: 11, fontWeight: '600', color: theme.secondary }}>
                          View Profile
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </VCard>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* New Chat Modal */}
      <Modal visible={newChatOpen} animationType="slide" onRequestClose={() => setNewChatOpen(false)}>
        <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <VHeader title="Start Business Chat" onBack={() => setNewChatOpen(false)} />
            <VInput
              placeholder="Search people, companies, or creators..."
              value={peopleQuery}
              onChangeText={(txt) => {
                setPeopleQuery(txt);
                void searchPeople(txt);
              }}
            />
            {searchingPeople ? (
              <ActivityIndicator size="small" color={theme.secondary} />
            ) : peopleResults.length === 0 ? (
              <VEmptyState
                icon="people-outline"
                title="No professionals found"
                description="Try another name, role, or industry keyword."
              />
            ) : (
              peopleResults.map((person) => (
                <VCard key={person.userId} style={{ gap: 8 }}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>
                        {person.fullName} (@{person.username})
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.secondary }}>
                        {getRoleLabel(person.activeRole)}
                        {person.companyDetails?.companyName
                          ? ` · ${person.companyDetails.companyName}`
                          : person.industry
                            ? ` · ${person.industry}`
                            : ''}
                      </Text>
                    </View>
                    <VButton
                      title="Message"
                      onPress={() => void handleStartDirectChat(person.userId)}
                      style={{ height: 34, paddingHorizontal: 12 }}
                    />
                  </View>
                </VCard>
              ))
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Conversation Quick Actions Modal */}
      <Modal
        visible={Boolean(actionConv)}
        transparent
        animationType="fade"
        onRequestClose={() => setActionConv(null)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setActionConv(null)}
        >
          <VCard style={{ width: '88%', gap: 10 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
              {actionConv?.title}
            </Text>
            {actionConv && (
              <>
                <VButton
                  title="Open Conversation"
                  onPress={() => {
                    const id = actionConv.id;
                    setActionConv(null);
                    onOpenChat(id);
                  }}
                />
                <VButton
                  title={actionConv.isMuted ? 'Unmute Notifications' : 'Mute Notifications'}
                  variant="outline"
                  onPress={() => void handleToggleMute(actionConv)}
                />
                <VButton
                  title={actionConv.isArchived ? 'Unarchive Conversation' : 'Archive Conversation'}
                  variant="outline"
                  onPress={() => void handleToggleArchive(actionConv)}
                />
                <VButton
                  title="Delete from My View"
                  variant="secondary"
                  onPress={() => handleDeleteForMe(actionConv)}
                />
              </>
            )}
          </VCard>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  filterRow: { flexDirection: 'row', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  avatarWrap: { position: 'relative' },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  onlineDot: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#16A34A',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  convTitle: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  unreadBadge: {
    minWidth: 22,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 33, 61, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
});
