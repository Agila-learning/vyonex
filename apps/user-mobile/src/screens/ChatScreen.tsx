import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  AppStateStatus,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { Audio } from 'expo-av';
import { Ionicons } from '@expo/vector-icons';
import {
  ConversationItem,
  MESSAGE_DELETE_WINDOW_HOURS,
  MESSAGE_EDIT_WINDOW_MINUTES,
  MessageAttachment,
  MessageDeleteMode,
  MessageItem,
  PREDEFINED_REACTIONS,
  PredefinedReaction,
  SOCKET_EVENTS,
  UserPresenceInfo,
} from '@vyonex/shared-types';
import { VBadge, VButton, VCard, VEmptyState, VInput, VTintedBand, useVToast } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { resolveMediaUrl, userApi } from '../lib/api';
import { socketManager } from '../lib/socket';

interface ChatScreenProps {
  conversationId: string;
  onBack: () => void;
  onOpenInfo: (conversationId: string) => void;
  onOpenProfile: (userId: string) => void;
  onOpenProject?: (projectId: string) => void;
  onOpenLead?: (leadId: string) => void;
}

export const ChatScreen: React.FC<ChatScreenProps> = ({
  conversationId,
  onBack,
  onOpenInfo,
  onOpenProfile,
  onOpenProject,
  onOpenLead,
}) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const { showToast } = useVToast();
  const listRef = useRef<FlatList<MessageItem>>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [conversation, setConversation] = useState<ConversationItem | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Composer & Message actions
  const [draft, setDraft] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<MessageAttachment[]>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const activeRecordingRef = useRef<Audio.Recording | null>(null);
  const recordingStartMsRef = useRef<number | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [micPermissionDenied, setMicPermissionDenied] = useState(false);
  const [failedVoiceUpload, setFailedVoiceUpload] = useState<{
    uri: string;
    durationSeconds: number;
    error: string;
  } | null>(null);
  const [playingAttachmentId, setPlayingAttachmentId] = useState<string | null>(null);
  const activeSoundRef = useRef<Audio.Sound | null>(null);
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);
  const [editingMsg, setEditingMsg] = useState<MessageItem | null>(null);
  const [selectedMsg, setSelectedMsg] = useState<MessageItem | null>(null);
  const [confirmDeleteMode, setConfirmDeleteMode] = useState<MessageDeleteMode | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');

  // Search inside conversation
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Live typing & peer presence
  const [typingUserIds, setTypingUserIds] = useState<string[]>([]);
  const [peerPresence, setPeerPresence] = useState<UserPresenceInfo | null>(null);

  const peer = useMemo(() => {
    if (!conversation || conversation.type !== 'DIRECT') return undefined;
    return (
      conversation.participants.find((p) => p.userId !== user?.id) ??
      conversation.participants[0]
    );
  }, [conversation, user?.id]);

  const loadInitial = useCallback(async (queryText?: string) => {
    setLoading(true);
    setError(null);
    try {
      const [convRes, msgRes] = await Promise.all([
        userApi.messages.getConversation(conversationId),
        userApi.messages.listMessages(conversationId, {
          q: queryText?.trim() || undefined,
          limit: 30,
        }),
      ]);
      setConversation(convRes.data);
      setMessages(msgRes.data.items);
      setHasMore(msgRes.data.hasMore);
      setNextBefore(msgRes.data.nextBefore);

      const peerMember =
        convRes.data.type === 'DIRECT'
          ? convRes.data.participants.find((p) => p.userId !== user?.id)
          : undefined;
      if (peerMember) {
        const pRes = await userApi.messages.getPresence([peerMember.userId]);
        setPeerPresence(pRes.data[0] ?? null);
      }

      await userApi.messages.markConversationRead(conversationId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversation');
    } finally {
      setLoading(false);
    }
  }, [conversationId, user?.id]);

  const stopVoicePlayback = useCallback(async () => {
    if (activeSoundRef.current) {
      await activeSoundRef.current.stopAsync().catch(() => {});
      await activeSoundRef.current.unloadAsync().catch(() => {});
      activeSoundRef.current = null;
    }
    setPlayingAttachmentId(null);
  }, []);

  const releaseMicrophone = useCallback(async () => {
    const rec = activeRecordingRef.current;
    activeRecordingRef.current = null;
    recordingStartMsRef.current = null;
    setRecording(null);
    setRecordingSeconds(0);
    if (rec) {
      await rec.stopAndUnloadAsync().catch(() => {});
    }
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch(() => {});
  }, []);

  useEffect(() => {
    void loadInitial();
    return () => {
      void stopVoicePlayback();
      void releaseMicrophone();
    };
  }, [loadInitial, releaseMicrophone, stopVoicePlayback]);

  useEffect(() => {
    if (!recording) return undefined;
    const timer = setInterval(() => {
      if (recordingStartMsRef.current) {
        setRecordingSeconds(
          Math.max(0, Math.floor((Date.now() - recordingStartMsRef.current) / 1000)),
        );
      }
    }, 500);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState !== 'active') {
        void stopVoicePlayback();
        if (activeRecordingRef.current) {
          void releaseMicrophone();
          showToast(
            'Recording Stopped',
            'Voice recording stopped safely because the app moved to the background or was interrupted.',
            'info',
          );
        }
      }
    };
    const sub = AppState.addEventListener('change', handleAppStateChange);
    return () => sub.remove();
  }, [releaseMicrophone, showToast, stopVoicePlayback]);

  const handleToggleVoicePlay = async (att: MessageAttachment) => {
    const resolved = resolveMediaUrl(att.url) ?? att.url;
    try {
      if (playingAttachmentId === att.id && activeSoundRef.current) {
        await activeSoundRef.current.stopAsync().catch(() => {});
        await activeSoundRef.current.unloadAsync().catch(() => {});
        activeSoundRef.current = null;
        setPlayingAttachmentId(null);
        return;
      }
      if (activeSoundRef.current) {
        await activeSoundRef.current.unloadAsync().catch(() => {});
        activeSoundRef.current = null;
      }
      const { sound } = await Audio.Sound.createAsync(
        { uri: resolved },
        { shouldPlay: true },
        (status) => {
          if (status.isLoaded && status.didJustFinish) {
            setPlayingAttachmentId(null);
            void sound.unloadAsync().catch(() => {});
            activeSoundRef.current = null;
          }
        },
      );
      activeSoundRef.current = sound;
      setPlayingAttachmentId(att.id);
    } catch {
      setPlayingAttachmentId(null);
      void Linking.openURL(resolved);
    }
  };

  const uploadRecordedVoice = useCallback(
    async (uri: string, durSec: number) => {
      const lowerUri = uri.toLowerCase();
      const supportedVoiceExt = ['.m4a', '.mp3', '.aac', '.ogg', '.wav', '.webm'].some((ext) =>
        lowerUri.includes(ext),
      );
      if (!supportedVoiceExt) {
        setFailedVoiceUpload({
          uri,
          durationSeconds: durSec,
          error: 'Unsupported recorded audio format. Please record again.',
        });
        return;
      }

      setUploadingAttachment(true);
      setFailedVoiceUpload(null);
      try {
        const fd = new FormData();
        fd.append('file', {
          uri,
          name: `voice-note-${Date.now()}.m4a`,
          type: 'audio/m4a',
        } as unknown as Blob);
        fd.append('durationSeconds', String(durSec));
        const res = await userApi.messages.uploadAttachment(conversationId, fd);
        setPendingAttachments((prev) => [...prev, res.data]);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Unable to upload voice message';
        setFailedVoiceUpload({ uri, durationSeconds: durSec, error: errMsg });
        showToast('Voice Upload Failed', errMsg, 'error');
      } finally {
        setUploadingAttachment(false);
      }
    },
    [conversationId, showToast],
  );

  const handleCancelVoiceRecord = async () => {
    if (recordingBusy) return;
    setRecordingBusy(true);
    try {
      await releaseMicrophone();
      showToast('Voice Note Discarded', 'Recording cancelled and microphone released.', 'info');
    } finally {
      setRecordingBusy(false);
    }
  };

  const handleToggleVoiceRecord = async () => {
    if (recordingBusy || user?.messagingSuspended) return;
    if (Platform.OS === 'web') {
      showToast('Voice Upload', 'Pick any M4A/MP3/WAV audio file with the attach button on Web.', 'info');
      return;
    }
    setRecordingBusy(true);
    try {
      if (activeRecordingRef.current) {
        const rec = activeRecordingRef.current;
        const status = await rec.getStatusAsync().catch(() => ({ durationMillis: 1000 }));
        const uri = rec.getURI();
        await rec.stopAndUnloadAsync().catch(() => {});
        activeRecordingRef.current = null;
        recordingStartMsRef.current = null;
        setRecording(null);
        setRecordingSeconds(0);
        await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch(() => {});

        if (uri) {
          const durSec = Math.max(
            1,
            Math.round(((status as { durationMillis?: number }).durationMillis ?? 1000) / 1000),
          );
          await uploadRecordedVoice(uri, durSec);
        }
      } else {
        await stopVoicePlayback();
        setMicPermissionDenied(false);
        const perm = await Audio.requestPermissionsAsync();
        if (!perm.granted) {
          setMicPermissionDenied(true);
          showToast('Permission Needed', 'Microphone permission is required for voice notes.', 'warning');
          return;
        }
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: true,
          playsInSilentModeIOS: true,
        });
        const created = await Audio.Recording.createAsync(
          Audio.RecordingOptionsPresets.HIGH_QUALITY,
        );
        activeRecordingRef.current = created.recording;
        recordingStartMsRef.current = Date.now();
        setRecordingSeconds(0);
        setRecording(created.recording);
      }
    } catch (err) {
      await releaseMicrophone();
      showToast('Voice Error', err instanceof Error ? err.message : 'Unable to record audio', 'error');
    } finally {
      setRecordingBusy(false);
      setUploadingAttachment(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    let activeSocket: ReturnType<typeof socketManager.getSocket> = null;

    const onNewMessage = (msg: MessageItem) => {
      if (!mounted || msg.conversationId !== conversationId) return;
      setMessages((prev) => {
        const duplicate = prev.some(
          (m) =>
            m.id === msg.id ||
            (Boolean(msg.clientMessageId) && m.clientMessageId === msg.clientMessageId),
        );
        if (duplicate) {
          return prev.map((m) =>
            m.id === msg.id || (msg.clientMessageId && m.clientMessageId === msg.clientMessageId)
              ? msg
              : m,
          );
        }
        return [...prev, msg];
      });
      if (msg.senderId && msg.senderId !== user?.id) {
        void socketManager.emitWithAck(SOCKET_EVENTS.MARK_READ, { conversationId });
      }
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    };

    const onMessageUpdated = (msg: MessageItem) => {
      if (!mounted || msg.conversationId !== conversationId) return;
      if (msg.deletedForMe) {
        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
        if (editingMsg?.id === msg.id) {
          setEditingMsg(null);
          setDraft('');
        }
        return;
      }
      if (msg.isDeleted && playingAttachmentId) {
        void stopVoicePlayback();
      }
      if (msg.isDeleted && editingMsg?.id === msg.id) {
        setEditingMsg(null);
        setDraft('');
      }
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
    };

    const onReactionUpdated = (payload: {
      conversationId: string;
      messageId: string;
      reactions: MessageItem['reactions'];
    }) => {
      if (!mounted || payload.conversationId !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === payload.messageId ? { ...m, reactions: payload.reactions } : m,
        ),
      );
    };

    const onReadReceipt = (payload: { conversationId: string; userId: string }) => {
      if (!mounted || payload.conversationId !== conversationId || payload.userId === user?.id) {
        return;
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.senderId === user?.id ? { ...m, readByCount: Math.max(m.readByCount, 1) } : m,
        ),
      );
    };

    const onTypingStatus = (payload: {
      conversationId: string;
      userId: string;
      isTyping: boolean;
    }) => {
      if (!mounted || payload.conversationId !== conversationId || payload.userId === user?.id) {
        return;
      }
      setTypingUserIds((prev) =>
        payload.isTyping
          ? Array.from(new Set([...prev, payload.userId]))
          : prev.filter((id) => id !== payload.userId),
      );
    };

    const onPresence = (presence: UserPresenceInfo) => {
      if (!mounted) return;
      setPeerPresence((prev) => (prev?.userId === presence.userId ? presence : prev));
    };

    void (async () => {
      const sock = await socketManager.connect();
      if (!mounted || !sock) return;
      activeSocket = sock;
      await socketManager.joinConversation(conversationId);

      sock.on(SOCKET_EVENTS.NEW_MESSAGE, onNewMessage);
      sock.on(SOCKET_EVENTS.MESSAGE_UPDATED, onMessageUpdated);
      sock.on(SOCKET_EVENTS.MESSAGE_DELETED, onMessageUpdated);
      sock.on(SOCKET_EVENTS.MESSAGE_PINNED, onMessageUpdated);
      sock.on(SOCKET_EVENTS.REACTION_UPDATED, onReactionUpdated);
      sock.on(SOCKET_EVENTS.READ_RECEIPT, onReadReceipt);
      sock.on(SOCKET_EVENTS.TYPING_STATUS, onTypingStatus);
      sock.on(SOCKET_EVENTS.PRESENCE_UPDATE, onPresence);
    })();

    return () => {
      mounted = false;
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (activeSocket) {
        activeSocket.off(SOCKET_EVENTS.NEW_MESSAGE, onNewMessage);
        activeSocket.off(SOCKET_EVENTS.MESSAGE_UPDATED, onMessageUpdated);
        activeSocket.off(SOCKET_EVENTS.MESSAGE_DELETED, onMessageUpdated);
        activeSocket.off(SOCKET_EVENTS.MESSAGE_PINNED, onMessageUpdated);
        activeSocket.off(SOCKET_EVENTS.REACTION_UPDATED, onReactionUpdated);
        activeSocket.off(SOCKET_EVENTS.READ_RECEIPT, onReadReceipt);
        activeSocket.off(SOCKET_EVENTS.TYPING_STATUS, onTypingStatus);
        activeSocket.off(SOCKET_EVENTS.PRESENCE_UPDATE, onPresence);
      }
      void socketManager.leaveConversation(conversationId);
    };
  }, [conversationId, user?.id]);

  const handleLoadOlder = async () => {
    if (!hasMore || !nextBefore || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await userApi.messages.listMessages(conversationId, {
        before: nextBefore,
        q: searchQuery.trim() || undefined,
        limit: 30,
      });
      setMessages((prev) => [...res.data.items, ...prev]);
      setHasMore(res.data.hasMore);
      setNextBefore(res.data.nextBefore);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleDraftChange = (text: string) => {
    setDraft(text);
    const sock = socketManager.getSocket();
    if (!sock?.connected || editingMsg) return;

    sock.emit(SOCKET_EVENTS.TYPING_START, { conversationId });
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      socketManager.getSocket()?.emit(SOCKET_EVENTS.TYPING_STOP, { conversationId });
    }, 1800);
  };

  const handlePickAttachment = async () => {
    if (uploadingAttachment || user?.messagingSuspended) return;
    try {
      const webDocument = (
        globalThis as unknown as {
          document?: {
            createElement: (tag: string) => {
              type: string;
              accept: string;
              files?: ArrayLike<Blob>;
              onchange: (() => Promise<void>) | null;
              click: () => void;
            };
          };
        }
      ).document;
      if (Platform.OS === 'web' && webDocument) {
        const inputEl = webDocument.createElement('input');
        inputEl.type = 'file';
        inputEl.accept =
          'image/jpeg,image/png,image/webp,application/pdf,.txt,.csv,.doc,.docx,.m4a,.mp3,.aac,.ogg,.wav,audio/*';
        inputEl.onchange = async () => {
          const file = inputEl.files?.[0];
          if (!file) return;
          setUploadingAttachment(true);
          try {
            const fd = new FormData();
            fd.append('file', file);
            const res = await userApi.messages.uploadAttachment(conversationId, fd);
            setPendingAttachments((prev) => [...prev, res.data]);
          } catch (err) {
            showToast('Upload Failed', err instanceof Error ? err.message : 'Cannot attach file', 'error');
          } finally {
            setUploadingAttachment(false);
          }
        };
        inputEl.click();
        return;
      }

      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('Permission Needed', 'Media library permission is required.', 'warning');
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      setUploadingAttachment(true);
      const fd = new FormData();
      fd.append('file', {
        uri: asset.uri,
        name: asset.fileName || `chat-img-${Date.now()}.jpg`,
        type: asset.mimeType || 'image/jpeg',
      } as unknown as Blob);
      const res = await userApi.messages.uploadAttachment(conversationId, fd);
      setPendingAttachments((prev) => [...prev, res.data]);
    } catch (err) {
      showToast('Upload Failed', err instanceof Error ? err.message : 'Unable to upload attachment', 'error');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleSendOrEdit = async () => {
    const trimmed = draft.trim();
    if ((!trimmed && pendingAttachments.length === 0) || sending) return;

    setSending(true);
    setError(null);

    try {
      if (editingMsg) {
        const res = await userApi.messages.editMessage(editingMsg.id, trimmed);
        setMessages((prev) => prev.map((m) => (m.id === res.data.id ? res.data : m)));
        setEditingMsg(null);
        setDraft('');
        showToast('Message Updated', 'Your edited message is now synced.', 'success');
        return;
      }

      const clientMessageId = `mob_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const payload = {
        conversationId,
        content: trimmed,
        type: 'TEXT' as const,
        replyToMessageId: replyTo?.id,
        clientMessageId,
        attachments: pendingAttachments,
      };

      socketManager.getSocket()?.emit(SOCKET_EVENTS.TYPING_STOP, { conversationId });

      const sock = socketManager.getSocket();
      let sentMessage: MessageItem | null = null;
      if (sock?.connected) {
        const ack = await socketManager.emitWithAck<MessageItem>(SOCKET_EVENTS.SEND_MESSAGE, payload);
        if (ack.ok && ack.data) {
          sentMessage = ack.data;
        } else if (!ack.ok && ack.code !== 'TIMEOUT' && ack.code !== 'OFFLINE') {
          throw new Error(ack.message || 'Unable to send message');
        }
      }

      if (!sentMessage) {
        const restRes = await userApi.messages.sendMessage(conversationId, {
          content: trimmed,
          replyToMessageId: replyTo?.id,
          clientMessageId,
          attachments: pendingAttachments,
        });
        sentMessage = restRes.data;
      }

      setMessages((prev) => {
        if (prev.some((m) => m.id === sentMessage!.id)) return prev;
        return [...prev, sentMessage!];
      });
      setDraft('');
      setPendingAttachments([]);
      setReplyTo(null);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message delivery failed');
    } finally {
      setSending(false);
    }
  };

  const handleToggleReaction = async (msg: MessageItem, emoji: PredefinedReaction) => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      const existing = msg.reactions.find((r) => r.emoji === emoji && r.reactedByMe);
      const res = existing
        ? await userApi.messages.removeReaction(msg.id, emoji)
        : await userApi.messages.addReaction(msg.id, emoji);
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? res.data : m)));
      setSelectedMsg(null);
    } catch (err) {
      showToast('Reaction Failed', err instanceof Error ? err.message : 'Unable to update reaction', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmDeleteMessage = async () => {
    if (!selectedMsg || !confirmDeleteMode || actionBusy) return;
    setActionBusy(true);
    try {
      const mode = confirmDeleteMode;
      const res = await userApi.messages.deleteMessage(selectedMsg.id, mode);
      if (mode === 'FOR_ME') {
        setMessages((prev) => prev.filter((m) => m.id !== selectedMsg.id));
        if (replyTo?.id === selectedMsg.id) setReplyTo(null);
        if (editingMsg?.id === selectedMsg.id) {
          setEditingMsg(null);
          setDraft('');
        }
        showToast('Hidden For You', 'Message removed from your view only.', 'info');
      } else {
        await stopVoicePlayback();
        setMessages((prev) => prev.map((m) => (m.id === selectedMsg.id ? res.data : m)));
        if (editingMsg?.id === selectedMsg.id) {
          setEditingMsg(null);
          setDraft('');
        }
        showToast('Deleted for Everyone', 'Message and attachments removed for all participants.', 'info');
      }
      setConfirmDeleteMode(null);
      setSelectedMsg(null);
    } catch (err) {
      showToast('Delete Failed', err instanceof Error ? err.message : 'Unable to delete message', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleTogglePin = async (msg: MessageItem) => {
    try {
      const res = msg.isPinned
        ? await userApi.messages.unpinMessage(msg.id)
        : await userApi.messages.pinMessage(msg.id);
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? res.data : m)));
      setSelectedMsg(null);
      showToast(msg.isPinned ? 'Unpinned' : 'Pinned', 'Conversation pin updated', 'info');
    } catch (err) {
      showToast('Pin Failed', err instanceof Error ? err.message : 'Unable to pin message', 'error');
    }
  };

  const pinnedBannerMsg = useMemo(() => {
    const live = messages.filter((m) => m.isPinned && !m.isDeleted);
    if (live.length > 0) return live[live.length - 1];
    return conversation?.pinnedMessage ?? null;
  }, [messages, conversation?.pinnedMessage]);

  const handleReportSubmit = async () => {
    if (!selectedMsg || reportReason.trim().length < 3) return;
    await userApi.messages.reportMessage(selectedMsg.id, reportReason.trim());
    setReportOpen(false);
    setReportReason('');
    setSelectedMsg(null);
    showToast('Report Submitted', 'Our moderation team will review this message.', 'success');
  };

  const canDeleteForEveryoneSelected = useMemo(() => {
    if (!selectedMsg || selectedMsg.isDeleted || selectedMsg.type === 'SYSTEM') return false;
    if (selectedMsg.senderId !== user?.id) return false;
    const elapsedHours = (Date.now() - new Date(selectedMsg.createdAt).getTime()) / (60 * 60 * 1000);
    return elapsedHours <= MESSAGE_DELETE_WINDOW_HOURS;
  }, [selectedMsg, user?.id]);

  const canEditSelected = useMemo(() => {
    if (!selectedMsg || selectedMsg.isDeleted || selectedMsg.type !== 'TEXT') return false;
    if (selectedMsg.senderId !== user?.id) return false;
    const elapsedMin = (Date.now() - new Date(selectedMsg.createdAt).getTime()) / 60000;
    return elapsedMin <= MESSAGE_EDIT_WINDOW_MINUTES;
  }, [selectedMsg, user?.id]);

  const subtitleText = useMemo(() => {
    if (typingUserIds.length > 0) return 'Typing...';
    if (!conversation) return 'Loading...';
    if (conversation.type === 'PROJECT_GROUP') {
      return `Project Room · ${conversation.participants.length} collaborators`;
    }
    if (peerPresence?.showOnlineStatus) {
      const availLabel =
        peerPresence.availability === 'DO_NOT_DISTURB'
          ? 'Do Not Disturb'
          : peerPresence.availability === 'ON_LEAVE'
          ? 'On Leave'
          : peerPresence.availability === 'BUSY'
          ? 'Busy'
          : peerPresence.availability === 'AWAY'
          ? 'Away'
          : peerPresence.isOnline
          ? 'Online now'
          : undefined;
      const statusSuffix = peerPresence.statusMessage
        ? ` · ${peerPresence.statusEmoji ? `${peerPresence.statusEmoji} ` : ''}${peerPresence.statusMessage}`
        : '';
      if (availLabel) return `${availLabel}${statusSuffix}`;
      if (peerPresence.showLastSeen && peerPresence.lastSeenAt) {
        return `Last seen ${new Date(peerPresence.lastSeenAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}${statusSuffix}`;
      }
    }
    return peerPresence?.statusMessage ? peerPresence.statusMessage : 'Direct Business Chat';
  }, [conversation, peerPresence, typingUserIds.length]);

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={16}
      >
        {/* Top Bar */}
        <View
          style={[
            styles.topBar,
            { backgroundColor: theme.surface, borderBottomColor: theme.border },
          ]}
        >
          <TouchableOpacity onPress={onBack} hitSlop={8}>
            <Ionicons name="arrow-back" size={22} color={theme.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={{ flex: 1 }}
            onPress={() => (peer ? onOpenProfile(peer.userId) : onOpenInfo(conversationId))}
          >
            <Text numberOfLines={1} style={[styles.headerTitle, { color: theme.textPrimary }]}>
              {conversation?.title ?? 'Conversation'}
            </Text>
            <Text
              numberOfLines={1}
              style={{
                fontSize: 11,
                fontWeight: typingUserIds.length > 0 ? '700' : '500',
                color: typingUserIds.length > 0 ? theme.secondary : theme.textMuted,
              }}
            >
              {subtitleText}
            </Text>
          </TouchableOpacity>

          {conversation?.leadId && onOpenLead && (
            <TouchableOpacity
              onPress={() => onOpenLead(conversation.leadId!)}
              style={{ padding: 4 }}
            >
              <Ionicons name="receipt-outline" size={20} color={theme.secondary} />
            </TouchableOpacity>
          )}
          {conversation?.projectId && onOpenProject && (
            <TouchableOpacity
              onPress={() => onOpenProject(conversation.projectId!)}
              style={{ padding: 4 }}
            >
              <Ionicons name="briefcase-outline" size={20} color={theme.secondary} />
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={() => setSearchOpen((v) => !v)} style={{ padding: 4 }}>
            <Ionicons name="search-outline" size={20} color={theme.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => onOpenInfo(conversationId)} style={{ padding: 4 }}>
            <Ionicons name="information-circle-outline" size={22} color={theme.textPrimary} />
          </TouchableOpacity>
        </View>

        {/* Search Bar */}
        {searchOpen && (
          <View style={[styles.searchBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <VInput
              placeholder="Search messages in this chat..."
              value={searchQuery}
              onChangeText={setSearchQuery}
              style={{ flex: 1 }}
            />
            <VButton
              title="Search"
              onPress={() => void loadInitial(searchQuery)}
              style={{ height: 42, paddingHorizontal: 14 }}
            />
          </View>
        )}

        {error && (
          <View style={[styles.errorBanner, { backgroundColor: '#FEE2E2' }]}>
            <Text style={{ color: '#991B1B', fontSize: 12 }}>{error}</Text>
          </View>
        )}

        {/* Stage 4 Safe CRM Lead / Project Context Banner */}
        {conversation?.leadContext && (
          <VTintedBand tone="blue" style={{ marginHorizontal: 12, marginTop: 8, paddingVertical: 8, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                <Ionicons name="receipt-outline" size={15} color="#356DF3" />
                <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '800', color: theme.textPrimary, flex: 1 }}>
                  {conversation.leadContext.referenceNumber} · {conversation.leadContext.businessName}
                </Text>
              </View>
              <VBadge label={conversation.leadContext.status} tone="blue" />
            </View>
            {conversation.leadContext.productOrService && (
              <Text numberOfLines={1} style={{ fontSize: 11, color: theme.textSecondary }}>
                Enquiry: {conversation.leadContext.productOrService}
              </Text>
            )}
          </VTintedBand>
        )}

        {conversation?.campaignContext && (
          <VTintedBand tone="violet" style={{ marginHorizontal: 12, marginTop: 8, paddingVertical: 8, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                <Ionicons name="megaphone-outline" size={15} color="#8055E8" />
                <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '800', color: theme.textPrimary, flex: 1 }}>
                  Sponsorship: {conversation.campaignContext.campaignTitle}
                </Text>
              </View>
              <VBadge label={conversation.campaignContext.status} tone="violet" />
            </View>
          </VTintedBand>
        )}

        {conversation?.projectContext && (
          <VTintedBand tone="violet" style={{ marginHorizontal: 12, marginTop: 8, paddingVertical: 8, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                <Ionicons name="briefcase-outline" size={15} color="#8055E8" />
                <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '800', color: theme.textPrimary, flex: 1 }}>
                  {conversation.projectContext.title}
                </Text>
              </View>
              <VBadge label={`${conversation.projectContext.progressPercent}%`} tone="violet" />
            </View>
            <Text style={{ fontSize: 11, color: theme.textSecondary }}>
              Status: {conversation.projectContext.status} · {conversation.projectContext.openTasksCount} open tasks
            </Text>
          </VTintedBand>
        )}

        {pinnedBannerMsg && (
          <VTintedBand tone="cyan" style={{ marginHorizontal: 12, marginTop: 8, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="pin" size={14} color="#0891B2" />
            <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: theme.textPrimary, flex: 1 }}>
              Pinned: {pinnedBannerMsg.content || pinnedBannerMsg.attachments?.[0]?.fileName || 'Attachment'}
            </Text>
            <TouchableOpacity onPress={() => void handleTogglePin(pinnedBannerMsg)} hitSlop={8}>
              <Ionicons name="close-outline" size={18} color={theme.textSecondary} />
            </TouchableOpacity>
          </VTintedBand>
        )}

        {/* Messages List */}
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.secondary} />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            ListHeaderComponent={
              hasMore ? (
                <VButton
                  title={loadingMore ? 'Loading...' : 'Load Older Messages'}
                  variant="outline"
                  onPress={() => void handleLoadOlder()}
                  style={{ height: 34, marginBottom: 10 }}
                />
              ) : null
            }
            ListEmptyComponent={
              <VEmptyState
                icon="chatbox-ellipses-outline"
                title="No messages yet"
                description="Send the first message to start collaborating."
              />
            }
            renderItem={({ item }) => {
              if (item.type === 'SYSTEM' || item.type === 'PROJECT_UPDATE') {
                return (
                  <View style={styles.systemWrap}>
                    <VBadge
                      label={item.type === 'PROJECT_UPDATE' ? `Project Update · ${item.content}` : item.content}
                      tone={item.type === 'PROJECT_UPDATE' ? 'violet' : 'cyan'}
                    />
                  </View>
                );
              }

              const isMe = item.senderId === user?.id;
              return (
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => setSelectedMsg(item)}
                  style={[styles.msgRow, isMe ? styles.msgRowMe : styles.msgRowOther]}
                >
                  <View
                    style={[
                      styles.bubble,
                      isMe
                        ? { backgroundColor: theme.secondary }
                        : {
                            backgroundColor: theme.surface,
                            borderColor: theme.border,
                            borderWidth: 1,
                          },
                    ]}
                  >
                    {!isMe && conversation?.type === 'PROJECT_GROUP' && (
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '700',
                          color: theme.accent,
                          marginBottom: 2,
                        }}
                      >
                        {item.senderName}
                      </Text>
                    )}

                    {item.replyTo && (
                      <View
                        style={[
                          styles.replySnippet,
                          {
                            backgroundColor: isMe
                              ? 'rgba(255,255,255,0.16)'
                              : theme.background,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: isMe ? '#E0E7FF' : theme.secondary,
                          }}
                        >
                          {item.replyTo.senderName}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: 11,
                            color: isMe ? '#F8FAFC' : theme.textSecondary,
                          }}
                        >
                          {item.replyTo.isDeleted ? '[Message deleted]' : item.replyTo.content}
                        </Text>
                      </View>
                    )}

                    {!item.isDeleted && item.attachments?.length > 0 && (
                      <View style={{ gap: 6, marginVertical: 4 }}>
                        {item.attachments.map((att) => {
                          const resolved = resolveMediaUrl(att.url) ?? att.url;
                          return att.kind === 'IMAGE' ? (
                            <TouchableOpacity
                              key={att.id}
                              activeOpacity={0.9}
                              onPress={() => void Linking.openURL(resolved)}
                            >
                              <Image
                                source={{ uri: resolved }}
                                style={{ width: 200, height: 140, borderRadius: 10 }}
                                resizeMode="cover"
                              />
                            </TouchableOpacity>
                          ) : att.kind === 'VOICE' ? (
                            <TouchableOpacity
                              key={att.id}
                              activeOpacity={0.85}
                              onPress={() => void handleToggleVoicePlay(att)}
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 8,
                                padding: 8,
                                borderRadius: 10,
                                backgroundColor: isMe
                                  ? 'rgba(255,255,255,0.18)'
                                  : theme.background,
                              }}
                            >
                              <Ionicons
                                name={playingAttachmentId === att.id ? 'pause-circle' : 'play-circle'}
                                size={24}
                                color={isMe ? '#FFFFFF' : theme.secondary}
                              />
                              <View style={{ flex: 1 }}>
                                <Text
                                  style={{
                                    fontSize: 12,
                                    fontWeight: '700',
                                    color: isMe ? '#FFFFFF' : theme.textPrimary,
                                  }}
                                >
                                  Voice Message
                                </Text>
                                <Text
                                  style={{
                                    fontSize: 10,
                                    color: isMe ? 'rgba(255,255,255,0.75)' : theme.textMuted,
                                  }}
                                >
                                  {att.durationSeconds ? `${att.durationSeconds}s · ` : ''}
                                  {Math.max(1, Math.round(att.sizeBytes / 1024))} KB
                                </Text>
                              </View>
                            </TouchableOpacity>
                          ) : (
                            <TouchableOpacity
                              key={att.id}
                              activeOpacity={0.85}
                              onPress={() => void Linking.openURL(resolved)}
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 8,
                                padding: 8,
                                borderRadius: 10,
                                backgroundColor: isMe
                                  ? 'rgba(255,255,255,0.16)'
                                  : theme.background,
                              }}
                            >
                              <Ionicons
                                name={att.kind === 'PDF' ? 'document-text-outline' : 'attach-outline'}
                                size={18}
                                color={isMe ? '#FFFFFF' : theme.secondary}
                              />
                              <View style={{ flex: 1 }}>
                                <Text
                                  numberOfLines={1}
                                  style={{
                                    fontSize: 12,
                                    fontWeight: '700',
                                    color: isMe ? '#FFFFFF' : theme.textPrimary,
                                  }}
                                >
                                  {att.fileName}
                                </Text>
                                <Text
                                  style={{
                                    fontSize: 10,
                                    color: isMe ? 'rgba(255,255,255,0.75)' : theme.textMuted,
                                  }}
                                >
                                  {att.kind} · {Math.max(1, Math.round(att.sizeBytes / 1024))} KB
                                </Text>
                              </View>
                              <Ionicons
                                name="open-outline"
                                size={15}
                                color={isMe ? '#FFFFFF' : theme.secondary}
                              />
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    )}

                    {(item.content || item.isDeleted) && (
                      <Text
                        style={{
                          fontSize: 14,
                          fontStyle: item.isDeleted ? 'italic' : 'normal',
                          color: isMe ? '#FFFFFF' : theme.textPrimary,
                        }}
                      >
                        {item.isDeleted ? '[Message deleted]' : item.content}
                      </Text>
                    )}

                    <View style={styles.metaRow}>
                      <Text
                        style={{
                          fontSize: 10,
                          color: isMe ? 'rgba(255,255,255,0.75)' : theme.textMuted,
                        }}
                      >
                        {item.isPinned ? '📌 ' : ''}
                        {new Date(item.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {item.isEdited && !item.isDeleted ? ' · edited' : ''}
                      </Text>
                      {isMe && !item.isDeleted && (
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: '700',
                            color: item.readByCount > 0 ? '#35C9D0' : 'rgba(255,255,255,0.75)',
                          }}
                        >
                          {item.readByCount > 0 ? '✓✓ Read' : '✓ Sent'}
                        </Text>
                      )}
                    </View>

                    {item.reactions.length > 0 && (
                      <View style={styles.reactionsRow}>
                        {item.reactions.map((r) => (
                          <View
                            key={r.emoji}
                            style={[
                              styles.reactionPill,
                              {
                                backgroundColor: r.reactedByMe
                                  ? theme.infoSoft
                                  : 'rgba(148,163,184,0.18)',
                              },
                            ]}
                          >
                            <Text style={{ fontSize: 11, color: theme.textPrimary }}>
                              {r.emoji} {r.count}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        )}

        {/* Reply / Edit Context Banner */}
        {(replyTo || editingMsg) && (
          <View
            style={[
              styles.contextBanner,
              { backgroundColor: theme.infoSoft, borderTopColor: theme.border },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.secondary }}>
                {editingMsg ? 'Editing message' : `Replying to ${replyTo?.senderName}`}
              </Text>
              <Text numberOfLines={1} style={{ fontSize: 12, color: theme.textSecondary }}>
                {(editingMsg ?? replyTo)?.content}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                setReplyTo(null);
                setEditingMsg(null);
                setDraft('');
              }}
            >
              <Ionicons name="close-circle" size={20} color={theme.secondary} />
            </TouchableOpacity>
          </View>
        )}

        {pendingAttachments.length > 0 && (
          <View
            style={[
              styles.contextBanner,
              { backgroundColor: theme.surface, borderTopColor: theme.border, flexWrap: 'wrap' },
            ]}
          >
            {pendingAttachments.map((att) => (
              <View
                key={att.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  backgroundColor: theme.infoSoft,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 999,
                }}
              >
                <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '700', color: theme.secondary, maxWidth: 140 }}>
                  {att.fileName}
                </Text>
                <TouchableOpacity
                  onPress={() =>
                    setPendingAttachments((prev) => prev.filter((a) => a.id !== att.id))
                  }
                >
                  <Ionicons name="close-circle" size={16} color={theme.secondary} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {micPermissionDenied && (
          <View
            style={[
              styles.contextBanner,
              { backgroundColor: '#FEF3C7', borderTopColor: theme.border },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#92400E' }}>
                Microphone Access Required
              </Text>
              <Text style={{ fontSize: 11, color: '#92400E' }}>
                Enable Microphone permission in device settings to record voice messages.
              </Text>
            </View>
            <VButton
              title="Settings"
              variant="outline"
              onPress={() => void Linking.openSettings()}
            />
          </View>
        )}

        {failedVoiceUpload && (
          <View
            style={[
              styles.contextBanner,
              { backgroundColor: '#FEE2E2', borderTopColor: theme.border },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#991B1B' }}>
                Voice Upload Failed ({failedVoiceUpload.durationSeconds}s)
              </Text>
              <Text numberOfLines={1} style={{ fontSize: 11, color: '#991B1B' }}>
                {failedVoiceUpload.error}
              </Text>
            </View>
            <VButton
              title="Retry"
              variant="outline"
              loading={uploadingAttachment}
              onPress={() =>
                void uploadRecordedVoice(
                  failedVoiceUpload.uri,
                  failedVoiceUpload.durationSeconds,
                )
              }
            />
            <VButton
              title="Discard"
              variant="ghost"
              onPress={() => setFailedVoiceUpload(null)}
            />
          </View>
        )}

        {recording && (
          <View
            style={[
              styles.contextBanner,
              { backgroundColor: theme.infoSoft, borderTopColor: theme.border },
            ]}
          >
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="radio-button-on" size={14} color={theme.danger} />
              <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                Recording Voice Note · {Math.floor(recordingSeconds / 60)}:
                {String(recordingSeconds % 60).padStart(2, '0')}
              </Text>
            </View>
            <VButton
              title="Cancel"
              variant="outline"
              disabled={recordingBusy}
              onPress={() => void handleCancelVoiceRecord()}
            />
            <VButton
              title="Attach"
              disabled={recordingBusy}
              onPress={() => void handleToggleVoiceRecord()}
            />
          </View>
        )}

        {/* Composer */}
        <View
          style={[
            styles.composer,
            { backgroundColor: theme.surface, borderTopColor: theme.border },
          ]}
        >
          <TouchableOpacity
            onPress={() => void handlePickAttachment()}
            disabled={uploadingAttachment || Boolean(user?.messagingSuspended)}
            style={[styles.sendBtn, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border, borderWidth: 1 }]}
          >
            {uploadingAttachment ? (
              <ActivityIndicator size="small" color={theme.secondary} />
            ) : (
              <Ionicons name="attach-outline" size={20} color={theme.secondary} />
            )}
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => void handleToggleVoiceRecord()}
            disabled={recordingBusy || Boolean(user?.messagingSuspended)}
            style={[
              styles.sendBtn,
              {
                backgroundColor: recording ? theme.danger : theme.surfaceSubtle,
                borderColor: recording ? theme.danger : theme.border,
                borderWidth: 1,
              },
            ]}
          >
            <Ionicons
              name={recording ? 'stop' : 'mic-outline'}
              size={18}
              color={recording ? '#FFFFFF' : theme.secondary}
            />
          </TouchableOpacity>
          <TextInput
            value={draft}
            onChangeText={handleDraftChange}
            placeholder={
              user?.messagingSuspended
                ? 'Messaging is suspended'
                : 'Write a business message...'
            }
            placeholderTextColor={theme.textMuted}
            editable={!user?.messagingSuspended}
            multiline
            style={[
              styles.input,
              {
                color: theme.textPrimary,
                backgroundColor: theme.background,
                borderColor: theme.border,
              },
            ]}
          />
          <TouchableOpacity
            disabled={
              (!draft.trim() && pendingAttachments.length === 0) ||
              sending ||
              Boolean(user?.messagingSuspended)
            }
            onPress={() => void handleSendOrEdit()}
            style={[
              styles.sendBtn,
              {
                backgroundColor:
                  (draft.trim() || pendingAttachments.length > 0) && !user?.messagingSuspended
                    ? theme.secondary
                    : theme.border,
              },
            ]}
          >
            <Ionicons name={editingMsg ? 'checkmark' : 'send'} size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* Message Actions Modal */}
      <Modal
        visible={Boolean(selectedMsg) && !reportOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!actionBusy) {
            setConfirmDeleteMode(null);
            setSelectedMsg(null);
          }
        }}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => {
            if (!actionBusy) {
              setConfirmDeleteMode(null);
              setSelectedMsg(null);
            }
          }}
        >
          <VCard style={{ width: '90%', gap: 12 }}>
            {selectedMsg && confirmDeleteMode ? (
              <>
                <Text style={{ fontSize: 16, fontWeight: '800', color: theme.textPrimary }}>
                  {confirmDeleteMode === 'FOR_EVERYONE'
                    ? 'Delete for everyone?'
                    : 'Delete for me?'}
                </Text>
                <Text style={{ fontSize: 13, color: theme.textSecondary, lineHeight: 18 }}>
                  {confirmDeleteMode === 'FOR_EVERYONE'
                    ? 'This permanently removes the message content and any voice or media attachments for all participants in this chat.'
                    : 'This hides the message and any attachments from your view only. Other participants will still see it.'}
                </Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <VButton
                    title="Cancel"
                    variant="outline"
                    disabled={actionBusy}
                    onPress={() => setConfirmDeleteMode(null)}
                    style={{ flex: 1 }}
                  />
                  <VButton
                    title={confirmDeleteMode === 'FOR_EVERYONE' ? 'Delete All' : 'Delete for Me'}
                    variant="secondary"
                    loading={actionBusy}
                    onPress={() => void handleConfirmDeleteMessage()}
                    style={{ flex: 1 }}
                  />
                </View>
              </>
            ) : selectedMsg ? (
              <>
                {!selectedMsg.isDeleted && (
                  <View style={styles.emojiBar}>
                    {PREDEFINED_REACTIONS.map((emoji) => (
                      <TouchableOpacity
                        key={emoji}
                        disabled={actionBusy}
                        onPress={() => void handleToggleReaction(selectedMsg, emoji)}
                        style={styles.emojiBtn}
                      >
                        <Text style={{ fontSize: 20 }}>{emoji}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                {!selectedMsg.isDeleted && (
                  <>
                    <VButton
                      title="Reply"
                      variant="outline"
                      onPress={() => {
                        setEditingMsg(null);
                        setReplyTo(selectedMsg);
                        setSelectedMsg(null);
                      }}
                    />
                    <VButton
                      title={selectedMsg.isPinned ? 'Unpin Message' : 'Pin Important Message'}
                      variant="outline"
                      onPress={() => void handleTogglePin(selectedMsg)}
                    />
                    <VButton
                      title="Copy Text"
                      variant="outline"
                      onPress={async () => {
                        await Clipboard.setStringAsync(selectedMsg.content);
                        setSelectedMsg(null);
                      }}
                    />
                  </>
                )}

                {canEditSelected && (
                  <VButton
                    title={`Edit Message (${MESSAGE_EDIT_WINDOW_MINUTES}m window)`}
                    variant="outline"
                    onPress={() => {
                      setReplyTo(null);
                      setConfirmDeleteMode(null);
                      setEditingMsg(selectedMsg);
                      setDraft(selectedMsg.content);
                      setSelectedMsg(null);
                    }}
                  />
                )}

                <VButton
                  title="Delete for me"
                  variant="outline"
                  onPress={() => setConfirmDeleteMode('FOR_ME')}
                />

                {canDeleteForEveryoneSelected && (
                  <VButton
                    title="Delete for everyone"
                    variant="secondary"
                    onPress={() => setConfirmDeleteMode('FOR_EVERYONE')}
                  />
                )}

                {!selectedMsg.isDeleted && selectedMsg.senderId !== user?.id && (
                  <VButton
                    title="Report Message"
                    variant="outline"
                    onPress={() => setReportOpen(true)}
                  />
                )}

                <VButton
                  title="Cancel"
                  variant="ghost"
                  onPress={() => {
                    setConfirmDeleteMode(null);
                    setSelectedMsg(null);
                  }}
                />
              </>
            ) : null}
          </VCard>
        </TouchableOpacity>
      </Modal>

      {/* Report Message Modal */}
      <Modal
        visible={reportOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setReportOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '90%', gap: 12 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
              Report Inappropriate Message
            </Text>
            <VInput
              label="Reason"
              placeholder="e.g. Spam, scam solicitation, or harassment"
              value={reportReason}
              onChangeText={setReportReason}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton
                title="Cancel"
                variant="outline"
                onPress={() => setReportOpen(false)}
                style={{ flex: 1 }}
              />
              <VButton
                title="Submit Report"
                onPress={() => void handleReportSubmit()}
                style={{ flex: 1 }}
              />
            </View>
          </VCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  headerTitle: { fontSize: 15, fontWeight: '700' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  errorBanner: { paddingHorizontal: 14, paddingVertical: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { padding: 14, gap: 8 },
  systemWrap: { alignItems: 'center', marginVertical: 4 },
  msgRow: { flexDirection: 'row', marginVertical: 2 },
  msgRowMe: { justifyContent: 'flex-end' },
  msgRowOther: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '82%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9, gap: 4 },
  replySnippet: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, marginBottom: 2 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginTop: 2 },
  reactionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  reactionPill: { borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  contextBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 10,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 33, 61, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  emojiBar: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 6 },
  emojiBtn: { padding: 6 },
});
