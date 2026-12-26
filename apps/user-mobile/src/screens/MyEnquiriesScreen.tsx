import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CustomerEnquiryItem, LEAD_SOURCE_LABELS } from '@vyonex/shared-types';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';
import {
  VAvatar,
  VBadge,
  VButton,
  VCard,
  VCardSkeleton,
  VEmptyState,
  VHeader,
  VHeroBanner,
  VInput,
  VTintedBand,
} from '../components/ui';

interface MyEnquiriesScreenProps {
  onBack: () => void;
  onOpenChat: (conversationId: string) => void;
  onOpenBusinessProfile: (userId: string) => void;
}

export const MyEnquiriesScreen: React.FC<MyEnquiriesScreenProps> = ({
  onBack,
  onOpenChat,
  onOpenBusinessProfile,
}) => {
  const { theme } = useTheme();
  const [items, setItems] = useState<CustomerEnquiryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lookupOpen, setLookupOpen] = useState(false);
  const [refInput, setRefInput] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [lookupResult, setLookupResult] = useState<CustomerEnquiryItem | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await userApi.leads.getMyEnquiries(1, 30);
      setItems(res.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load submitted enquiries');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleLookup = async () => {
    if (!refInput.trim()) {
      setLookupError('Enter an enquiry reference number (e.g., VX-ENQ-...)');
      return;
    }
    setLookupError(null);
    setLookupResult(null);
    setLookupBusy(true);
    try {
      const res = await userApi.leads.getEnquiryByReference(
        refInput.trim(),
        tokenInput.trim() || undefined,
      );
      setLookupResult(res.data);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Unable to verify enquiry');
    } finally {
      setLookupBusy(false);
    }
  };

  const statusTone = (status: CustomerEnquiryItem['status']) => {
    if (status === 'CONVERTED') return 'success' as const;
    if (status === 'LOST' || status === 'SPAM') return 'danger' as const;
    if (status === 'PROPOSAL_SENT' || status === 'QUALIFIED') return 'violet' as const;
    return 'blue' as const;
  };

  const renderEnquiry = (item: CustomerEnquiryItem) => (
    <VCard style={{ gap: 10 }}>
      <View style={styles.rowBetween}>
        <TouchableOpacity
          onPress={() => onOpenBusinessProfile(item.businessUserId)}
          style={styles.bizHeader}
        >
          <VAvatar name={item.businessName} size="sm" />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textPrimary }} numberOfLines={1}>
              {item.businessName}
            </Text>
            <Text style={{ fontSize: 11, color: theme.textMuted }}>
              {item.referenceNumber} · {item.sourceLabel || LEAD_SOURCE_LABELS[item.source]}
            </Text>
          </View>
        </TouchableOpacity>
        <VBadge label={item.status} tone={statusTone(item.status)} />
      </View>

      {item.productOrService && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="pricetag-outline" size={14} color={theme.secondary} />
          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.secondary }}>
            {item.productOrService}
          </Text>
        </View>
      )}

      <Text style={{ fontSize: 13, color: theme.textSecondary, lineHeight: 19 }} numberOfLines={3}>
        {item.requirementDescription}
      </Text>

      {item.customerVisibleResponse && (
        <VTintedBand tone="blue" style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="chatbox-ellipses-outline" size={14} color={theme.secondary} />
            <Text style={{ fontSize: 11, fontWeight: '700', color: theme.secondary }}>
              BUSINESS RESPONSE
            </Text>
          </View>
          <Text style={{ fontSize: 13, color: theme.textPrimary }}>{item.customerVisibleResponse}</Text>
        </VTintedBand>
      )}

      <View style={[styles.rowBetween, { paddingTop: 6, borderTopWidth: 1, borderTopColor: theme.border }]}>
        <Text style={{ fontSize: 11, color: theme.textMuted }}>
          Sent {new Date(item.createdAt).toLocaleDateString()}
        </Text>
        {item.linkedConversationId && (
          <VButton
            title="Open Chat"
            variant="outline"
            onPress={() => onOpenChat(item.linkedConversationId!)}
            leftIcon={<Ionicons name="chatbubbles-outline" size={14} color={theme.secondary} />}
            style={{ height: 32, paddingHorizontal: 12 }}
          />
        )}
      </View>
    </VCard>
  );

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <VHeader
        title="My Sent Enquiries"
        subtitle="Track business responses and status"
        onBack={onBack}
        rightElement={
          <TouchableOpacity onPress={() => setLookupOpen((v) => !v)} hitSlop={8}>
            <Ionicons name="key-outline" size={21} color={theme.secondary} />
          </TouchableOpacity>
        }
      />

      {lookupOpen && (
        <VTintedBand tone="violet" style={{ marginHorizontal: 16, marginTop: 10, gap: 8 }}>
          <Text style={{ fontSize: 13, fontWeight: '800', color: theme.textPrimary }}>
            Lookup by Reference &amp; Token
          </Text>
          <VInput
            placeholder="Reference (e.g., VX-ENQ-A1B2C3D4)"
            value={refInput}
            onChangeText={setRefInput}
          />
          <VInput
            placeholder="Guest Lookup Token (required for guest enquiries)"
            value={tokenInput}
            onChangeText={setTokenInput}
          />
          {lookupError && <Text style={{ fontSize: 12, color: '#DC2626', fontWeight: '600' }}>{lookupError}</Text>}
          <VButton
            title={lookupBusy ? 'Verifying...' : 'Verify & Lookup'}
            onPress={() => void handleLookup()}
            loading={lookupBusy}
          />
          {lookupResult && renderEnquiry(lookupResult)}
        </VTintedBand>
      )}

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
        ListHeaderComponent={
          <View style={{ gap: 10, marginBottom: 4 }}>
            <VHeroBanner
              tone="brand"
              eyebrow="CUSTOMER PORTAL"
              title="Sent Business Enquiries"
              subtitle="Track real-time responses, enquiry status updates, and direct VYONEX chat threads with businesses."
              icon="mail-open-outline"
              rightBadge={<VBadge label={`${items.length} Sent`} tone="cyan" />}
            />
            {error && (
              <VTintedBand tone="amber" style={{ gap: 8 }}>
                <Text style={{ fontSize: 12, color: '#92400E', fontWeight: '600' }}>{error}</Text>
                <VButton title="Retry" variant="outline" onPress={() => void load()} />
              </VTintedBand>
            )}
          </View>
        }
        renderItem={({ item }) => renderEnquiry(item)}
        ListEmptyComponent={
          loading ? (
            <View style={{ gap: 12 }}>
              <VCardSkeleton />
              <VCardSkeleton />
            </View>
          ) : (
            <VEmptyState
              icon="mail-open-outline"
              title="No Enquiries Yet"
              description="Enquire from any business profile, video showcase, or project listing to track responses here."
            />
          )
        }
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  listContent: { padding: 16, gap: 12, paddingBottom: 32 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  bizHeader: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
