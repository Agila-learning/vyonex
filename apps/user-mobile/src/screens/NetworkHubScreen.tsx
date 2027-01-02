import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ConnectionRequestItem, NetworkUserItem } from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import {
  VAvatar,
  VBadge,
  VButton,
  VCard,
  VEmptyState,
  VHeader,
  VInput,
  VSegmentedControl,
  useVToast,
} from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

type NetworkTab = 'connections' | 'requests' | 'followers' | 'following';

export const NetworkHubScreen: React.FC<{
  initialTab?: NetworkTab;
  onBack: () => void;
  onOpenPublicProfile: (userId: string) => void;
  onOpenChat?: (conversationId: string) => void;
  onOpenProfileViews?: () => void;
}> = ({ initialTab = 'connections', onBack, onOpenPublicProfile, onOpenChat, onOpenProfileViews }) => {
  const { theme } = useTheme();
  const { showToast } = useVToast();
  const [tab, setTab] = useState<NetworkTab>(initialTab);
  const [reqDirection, setReqDirection] = useState<'incoming' | 'outgoing'>('incoming');
  const [search, setSearch] = useState('');
  const [connections, setConnections] = useState<NetworkUserItem[]>([]);
  const [requests, setRequests] = useState<ConnectionRequestItem[]>([]);
  const [followers, setFollowers] = useState<NetworkUserItem[]>([]);
  const [following, setFollowing] = useState<NetworkUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [connRes, reqRes, folRes, fwingRes] = await Promise.all([
        userApi.network.listConnections({ search: search.trim() || undefined, limit: 30 }),
        userApi.network.listConnectionRequests(reqDirection, 1, 30),
        userApi.network.listFollowers(undefined, 1, 30),
        userApi.network.listFollowing(undefined, 1, 30),
      ]);
      setConnections(connRes.data.items);
      setRequests(reqRes.data.items);
      setFollowers(folRes.data.items);
      setFollowing(fwingRes.data.items);
    } catch {
      // Transient fetch error
    } finally {
      setLoading(false);
    }
  }, [reqDirection, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRespond = async (requestId: string, action: 'ACCEPT' | 'REJECT' | 'WITHDRAW') => {
    setBusyId(requestId);
    try {
      await userApi.network.respondConnectionRequest(requestId, action);
      showToast(
        action === 'ACCEPT'
          ? 'Connection added'
          : action === 'REJECT'
          ? 'Request declined'
          : 'Request withdrawn',
        'success',
      );
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConnect = async (peerId: string) => {
    setBusyId(peerId);
    try {
      await userApi.network.sendConnectionRequest(peerId);
      showToast('Connection request sent', 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send request', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleMessage = async (peerId: string) => {
    if (!onOpenChat) return;
    setBusyId(peerId);
    try {
      const res = await userApi.messages.createOrGetDirectConversation(peerId);
      onOpenChat(res.data.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Messaging unavailable', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const renderUserCard = (item: NetworkUserItem, allowDisconnect = false) => (
    <VCard key={item.userId} style={{ gap: 10 }}>
      <TouchableOpacity
        style={styles.row}
        activeOpacity={0.8}
        onPress={() => onOpenPublicProfile(item.userId)}
      >
        <VAvatar name={item.fullName} imageUrl={item.avatarUrl} size="md" verified={item.isVerified} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Text style={[styles.name, { color: theme.textPrimary }]}>{item.fullName}</Text>
            {item.openToWork && <VBadge label="Open to Work" tone="success" />}
            {item.availability && item.availability !== 'OFFLINE' && (
              <VBadge label={item.availability.replace(/_/g, ' ')} tone="cyan" />
            )}
          </View>
          <Text style={{ fontSize: 12, color: theme.secondary, fontWeight: '600' }}>
            @{item.username} · {getRoleLabel(item.activeRole)}
          </Text>
          {item.headline && (
            <Text style={{ fontSize: 12, color: theme.textSecondary }} numberOfLines={1}>
              {item.headline}
            </Text>
          )}
          {item.statusMessage && (
            <Text style={{ fontSize: 11, color: theme.accent }} numberOfLines={1}>
              {item.statusEmoji ? `${item.statusEmoji} ` : ''}
              {item.statusMessage}
            </Text>
          )}
          {typeof item.mutualConnectionsCount === 'number' && item.mutualConnectionsCount > 0 && (
            <Text style={{ fontSize: 11, color: theme.textMuted }}>
              {item.mutualConnectionsCount} mutual connection{item.mutualConnectionsCount === 1 ? '' : 's'}
            </Text>
          )}
        </View>
      </TouchableOpacity>
      <View style={styles.actionsRow}>
        {item.isConnected ? (
          <>
            {onOpenChat && (
              <VButton
                title="Message"
                variant="secondary"
                loading={busyId === item.userId}
                onPress={() => void handleMessage(item.userId)}
                style={{ flex: 1 }}
              />
            )}
            {allowDisconnect && (
              <VButton
                title="Disconnect"
                variant="outline"
                loading={busyId === item.userId}
                onPress={async () => {
                  setBusyId(item.userId);
                  try {
                    await userApi.network.removeConnection(item.userId);
                    await load();
                  } finally {
                    setBusyId(null);
                  }
                }}
                style={{ flex: 1 }}
              />
            )}
          </>
        ) : item.connectionStatus === 'PENDING_SENT' ? (
          <VButton title="Request Pending" variant="outline" disabled onPress={() => {}} style={{ flex: 1 }} />
        ) : item.connectionStatus === 'PENDING_RECEIVED' && item.connectionRequestId ? (
          <VButton
            title="Accept Request"
            loading={busyId === item.connectionRequestId}
            onPress={() => void handleRespond(item.connectionRequestId!, 'ACCEPT')}
            style={{ flex: 1 }}
          />
        ) : (
          <VButton
            title="Connect"
            loading={busyId === item.userId}
            onPress={() => void handleConnect(item.userId)}
            style={{ flex: 1 }}
          />
        )}
        <VButton
          title="Profile"
          variant="ghost"
          onPress={() => onOpenPublicProfile(item.userId)}
        />
      </View>
    </VCard>
  );

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      >
        <VHeader
          title="Professional Network"
          subtitle="Mutual connections stay distinct from public follows"
          onBack={onBack}
          rightElement={
            onOpenProfileViews ? (
              <TouchableOpacity onPress={onOpenProfileViews} style={{ padding: 6 }}>
                <Ionicons name="eye-outline" size={22} color={theme.secondary} />
              </TouchableOpacity>
            ) : undefined
          }
        />

        <VSegmentedControl
          options={[
            { key: 'connections', label: `Connections (${connections.length})` },
            { key: 'requests', label: `Requests (${requests.length})` },
            { key: 'followers', label: `Followers (${followers.length})` },
            { key: 'following', label: `Following (${following.length})` },
          ]}
          selectedKey={tab}
          onSelect={(val) => setTab(val as NetworkTab)}
        />

        {tab === 'connections' && (
          <View style={{ gap: 10 }}>
            <VInput
              placeholder="Search connections by name, username, or headline..."
              value={search}
              onChangeText={setSearch}
            />
            {connections.length === 0 && !loading ? (
              <VEmptyState
                icon="people-outline"
                title="No Mutual Connections Yet"
                description="Send connection requests on profiles to collaborate privately and unlock connections-only messaging."
              />
            ) : (
              connections.map((item) => renderUserCard(item, true))
            )}
          </View>
        )}

        {tab === 'requests' && (
          <View style={{ gap: 10 }}>
            <VSegmentedControl
              options={[
                { key: 'incoming', label: 'Incoming' },
                { key: 'outgoing', label: 'Sent' },
              ]}
              selectedKey={reqDirection}
              onSelect={(v) => setReqDirection(v as 'incoming' | 'outgoing')}
            />
            {requests.length === 0 && !loading ? (
              <VEmptyState
                icon="person-add-outline"
                title={reqDirection === 'incoming' ? 'No Incoming Requests' : 'No Sent Requests'}
                description="Pending mutual connection requests appear here."
              />
            ) : (
              requests.map((reqItem) => (
                <VCard key={reqItem.id} style={{ gap: 10 }}>
                  <TouchableOpacity
                    style={styles.row}
                    onPress={() => onOpenPublicProfile(reqItem.peer.userId)}
                  >
                    <VAvatar
                      name={reqItem.peer.fullName}
                      imageUrl={reqItem.peer.avatarUrl}
                      size="md"
                      verified={reqItem.peer.isVerified}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.name, { color: theme.textPrimary }]}>
                        {reqItem.peer.fullName}
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.secondary }}>
                        @{reqItem.peer.username} · {getRoleLabel(reqItem.peer.activeRole)}
                      </Text>
                      {reqItem.note && (
                        <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 4 }}>
                          “{reqItem.note}”
                        </Text>
                      )}
                    </View>
                  </TouchableOpacity>
                  <View style={styles.actionsRow}>
                    {reqDirection === 'incoming' ? (
                      <>
                        <VButton
                          title="Accept"
                          loading={busyId === reqItem.id}
                          onPress={() => void handleRespond(reqItem.id, 'ACCEPT')}
                          style={{ flex: 1 }}
                        />
                        <VButton
                          title="Decline"
                          variant="outline"
                          loading={busyId === reqItem.id}
                          onPress={() => void handleRespond(reqItem.id, 'REJECT')}
                          style={{ flex: 1 }}
                        />
                      </>
                    ) : (
                      <VButton
                        title="Withdraw Request"
                        variant="outline"
                        loading={busyId === reqItem.id}
                        onPress={() => void handleRespond(reqItem.id, 'WITHDRAW')}
                        style={{ flex: 1 }}
                      />
                    )}
                  </View>
                </VCard>
              ))
            )}
          </View>
        )}

        {tab === 'followers' && (
          <View style={{ gap: 10 }}>
            {followers.length === 0 && !loading ? (
              <VEmptyState
                icon="people-outline"
                title="No Followers Yet"
                description="People who follow your public videos and updates appear here."
              />
            ) : (
              followers.map((item) => renderUserCard(item))
            )}
          </View>
        )}

        {tab === 'following' && (
          <View style={{ gap: 10 }}>
            {following.length === 0 && !loading ? (
              <VEmptyState
                icon="people-outline"
                title="Not Following Anyone"
                description="Follow creators, companies, and innovators to see their Reels and Posts."
              />
            ) : (
              following.map((item) => renderUserCard(item))
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 15, fontWeight: '700' },
  actionsRow: { flexDirection: 'row', gap: 8 },
});
