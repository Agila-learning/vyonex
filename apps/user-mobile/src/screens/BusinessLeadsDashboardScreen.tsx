import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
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
  BusinessLeadItem,
  LEAD_SOURCE_LABELS,
  LEAD_STATUSES,
  LeadAnalyticsOverviewResponse,
  LeadStatus,
} from '@vyonex/shared-types';
import { formatPaiseInr } from '@vyonex/shared-utils';
import { VyonexApiError } from '@vyonex/api-client';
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
  VSegmentedControl,
  VTintedBand,
} from '../components/ui';

interface BusinessLeadsDashboardScreenProps {
  onBack: () => void;
  onOpenLead: (leadId: string) => void;
  onOpenSettings: () => void;
  onOpenSubscription: () => void;
}

export const BusinessLeadsDashboardScreen: React.FC<BusinessLeadsDashboardScreenProps> = ({
  onBack,
  onOpenLead,
  onOpenSettings,
  onOpenSubscription,
}) => {
  const { theme } = useTheme();
  const [section, setSection] = useState<'pipeline' | 'analytics'>('pipeline');
  const [leads, setLeads] = useState<BusinessLeadItem[]>([]);
  const [analytics, setAnalytics] = useState<LeadAnalyticsOverviewResponse | null>(null);
  const [statusFilter, setStatusFilter] = useState<LeadStatus | 'ALL'>('ALL');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [entitlementBlocked, setEntitlementBlocked] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setEntitlementBlocked(null);
    try {
      const [leadsRes, analyticsRes] = await Promise.all([
        userApi.leads.listLeads({
          status: statusFilter === 'ALL' ? undefined : statusFilter,
          followUpOverdue: overdueOnly || undefined,
          q: searchText.trim() || undefined,
          limit: 40,
        }),
        userApi.leads.getAnalyticsOverview('30d').catch(() => null),
      ]);
      setLeads(leadsRes.data.items);
      if (analyticsRes) setAnalytics(analyticsRes.data);
    } catch (err) {
      if (
        err instanceof VyonexApiError &&
        (err.status === 402 || err.code === 'SUBSCRIPTION_ENTITLEMENT_REQUIRED')
      ) {
        setEntitlementBlocked(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load leads pipeline');
      }
      setLeads([]);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, overdueOnly, searchText]);

  useEffect(() => {
    void load();
  }, [load]);

  const statusTone = (status: LeadStatus) => {
    if (status === 'CONVERTED') return 'success' as const;
    if (status === 'LOST' || status === 'SPAM') return 'danger' as const;
    if (status === 'QUALIFIED' || status === 'PROPOSAL_SENT') return 'violet' as const;
    return 'blue' as const;
  };

  if (entitlementBlocked) {
    return (
      <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
        <VHeader title="Business Lead CRM" onBack={onBack} />
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
          <VHeroBanner
            tone="navy"
            eyebrow="FIC VYONEX PREMIUM"
            title="Unlock Client Lead CRM"
            subtitle="Incoming visitor enquiries are safely captured for your business. Activate ₹149/month Premium to view contacts, manage follow-ups, and track conversions."
            icon="lock-closed-outline"
          />
          <VTintedBand tone="blue" style={{ gap: 12 }}>
            <Text style={{ fontSize: 13, color: theme.textSecondary, lineHeight: 20 }}>
              {entitlementBlocked}
            </Text>
            <VButton
              title="View Membership & Upgrade"
              onPress={onOpenSubscription}
              leftIcon={<Ionicons name="sparkles-outline" size={16} color="#FFFFFF" />}
            />
          </VTintedBand>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <VHeader
        title="Business Lead CRM"
        subtitle="Turn visibility into verified deals"
        onBack={onBack}
        rightElement={
          <TouchableOpacity onPress={onOpenSettings} hitSlop={8}>
            <Ionicons name="settings-outline" size={21} color={theme.textPrimary} />
          </TouchableOpacity>
        }
      />

      <View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 10 }}>
        <VHeroBanner
          tone="brand"
          eyebrow="CLIENT ACQUISITION CRM"
          title="Lead Pipeline & Conversion"
          subtitle="Manage incoming enquiries, assign sales teammates, and convert deals."
          icon="funnel-outline"
          rightBadge={
            analytics ? (
              <VBadge label={`${analytics.conversionRatePercent}% Won`} tone="cyan" />
            ) : undefined
          }
        />

        <VSegmentedControl
          selectedKey={section}
          onSelect={(v) => setSection(v as 'pipeline' | 'analytics')}
          options={[
            { key: 'pipeline', label: 'Lead Pipeline' },
            { key: 'analytics', label: 'CRM Analytics' },
          ]}
        />

        {analytics && (
          <View style={styles.kpiRow}>
            <VTintedBand tone="blue" style={styles.kpiBox}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: '#356DF3' }}>
                {analytics.overview.totalLeads}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary, fontWeight: '600' }}>
                Leads (30d)
              </Text>
            </VTintedBand>
            <VTintedBand tone="emerald" style={styles.kpiBox}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: '#16A34A' }}>
                {analytics.overview.convertedLeads}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary, fontWeight: '600' }}>
                Converted
              </Text>
            </VTintedBand>
            <VTintedBand tone="violet" style={styles.kpiBox}>
              <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textPrimary }} numberOfLines={1}>
                {formatPaiseInr(analytics.revenue.convertedDealValuePaise)}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary, fontWeight: '600' }}>
                Won Revenue
              </Text>
            </VTintedBand>
          </View>
        )}

        {error && (
          <VTintedBand tone="amber" style={{ gap: 6 }}>
            <Text style={{ fontSize: 12, color: '#92400E', fontWeight: '600' }}>{error}</Text>
            <VButton title="Retry" variant="outline" onPress={() => void load()} />
          </VTintedBand>
        )}
      </View>

      {section === 'pipeline' ? (
        <>
          <View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 8 }}>
            <VInput
              placeholder="Search reference, customer name, company, product..."
              value={searchText}
              onChangeText={setSearchText}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              <TouchableOpacity
                onPress={() => setOverdueOnly((v) => !v)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: overdueOnly ? '#DC2626' : theme.surface,
                    borderColor: overdueOnly ? '#DC2626' : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: overdueOnly ? '#FFF' : '#DC2626' }}>
                  Overdue ({analytics?.overview.overdueFollowUps ?? 0})
                </Text>
              </TouchableOpacity>
              {(['ALL', ...LEAD_STATUSES] as const).map((st) => {
                const active = statusFilter === st;
                return (
                  <TouchableOpacity
                    key={st}
                    onPress={() => setStatusFilter(st)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.secondary : theme.surface,
                        borderColor: active ? theme.secondary : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '700',
                        color: active ? '#FFF' : theme.textSecondary,
                      }}
                    >
                      {st === 'ALL' ? 'All Leads' : st}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <FlatList
            data={leads}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
            renderItem={({ item }) => (
              <TouchableOpacity activeOpacity={0.85} onPress={() => onOpenLead(item.id)}>
                <VCard style={{ gap: 10 }}>
                  <View style={styles.rowBetween}>
                    <View style={styles.leadHeaderLeft}>
                      <VAvatar name={item.customerName} size="sm" />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textPrimary }} numberOfLines={1}>
                          {item.customerName}
                          {item.customerCompany ? ` · ${item.customerCompany}` : ''}
                        </Text>
                        <Text style={{ fontSize: 11, color: theme.textMuted }}>
                          {item.referenceNumber} · {LEAD_SOURCE_LABELS[item.source]}
                        </Text>
                      </View>
                    </View>
                    <VBadge label={item.status} tone={statusTone(item.status)} />
                  </View>

                  <Text style={{ fontSize: 13, color: theme.textSecondary, lineHeight: 19 }} numberOfLines={2}>
                    {item.requirementDescription}
                  </Text>

                  <View style={styles.metaRow}>
                    <VBadge label={item.priority} tone={item.priority === 'URGENT' ? 'danger' : 'navy'} />
                    {item.location?.state && <VBadge label={item.location.state} tone="navy" />}
                    {item.isDuplicateFlagged && <VBadge label="Possible Duplicate" tone="warning" />}
                    {item.assignedToName && <VBadge label={`@${item.assignedToName}`} tone="violet" />}
                  </View>

                  <View style={[styles.rowBetween, { paddingTop: 6, borderTopWidth: 1, borderTopColor: theme.border }]}>
                    <Text style={{ fontSize: 11, color: theme.textMuted }}>
                      {item.nextFollowUpAt
                        ? `Next follow-up: ${new Date(item.nextFollowUpAt).toLocaleDateString()}`
                        : `Received ${new Date(item.createdAt).toLocaleDateString()}`}
                    </Text>
                    {item.actualConvertedValuePaise ? (
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#16A34A' }}>
                        {formatPaiseInr(item.actualConvertedValuePaise)}
                      </Text>
                    ) : item.estimatedDealValuePaise ? (
                      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.secondary }}>
                        Est. {formatPaiseInr(item.estimatedDealValuePaise)}
                      </Text>
                    ) : null}
                  </View>
                </VCard>
              </TouchableOpacity>
            )}
            ListEmptyComponent={
              loading ? (
                <View style={{ gap: 12 }}>
                  <VCardSkeleton />
                  <VCardSkeleton />
                </View>
              ) : (
                <VEmptyState
                  icon="people-outline"
                  title="No Leads Found"
                  description="Incoming enquiries from your profile, business videos, products, and projects will appear here."
                />
              )
            }
          />
        </>
      ) : (
        <ScrollView contentContainerStyle={styles.listContent}>
          {analytics ? (
            <>
              <VTintedBand tone="emerald" style={{ gap: 6 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textPrimary }}>
                  Pipeline vs Converted Value (30 Days)
                </Text>
                <Text style={{ fontSize: 13, color: theme.textSecondary }}>
                  Estimated Open Pipeline: {formatPaiseInr(analytics.revenue.estimatedPipelineValuePaise)}
                </Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#16A34A' }}>
                  Confirmed Converted Deals: {formatPaiseInr(analytics.revenue.convertedDealValuePaise)}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  Average Won Deal: {formatPaiseInr(analytics.revenue.averageConvertedDealPaise)}
                </Text>
              </VTintedBand>

              <VCard style={{ gap: 10 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textPrimary }}>
                  Leads by Source
                </Text>
                {analytics.bySource
                  .filter((s) => s.total > 0)
                  .map((s) => (
                    <View key={s.source} style={styles.rowBetween}>
                      <Text style={{ fontSize: 13, color: theme.textPrimary }}>
                        {LEAD_SOURCE_LABELS[s.source]}
                      </Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.secondary }}>
                        {s.total} total · {s.converted} won ({s.conversionRatePercent}%)
                      </Text>
                    </View>
                  ))}
              </VCard>

              {analytics.byLocation.length > 0 && (
                <VCard style={{ gap: 10 }}>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textPrimary }}>
                    Top Locations (India)
                  </Text>
                  {analytics.byLocation.map((loc) => (
                    <View key={loc.state} style={styles.rowBetween}>
                      <Text style={{ fontSize: 13, color: theme.textPrimary }}>{loc.state}</Text>
                      <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                        {loc.total} leads ({loc.converted} won)
                      </Text>
                    </View>
                  ))}
                </VCard>
              )}
            </>
          ) : (
            <VEmptyState
              icon="bar-chart-outline"
              title="Analytics Unavailable"
              description="Analytics appear once your account or team role has CRM analytics permission."
            />
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  kpiRow: { flexDirection: 'row', gap: 8 },
  kpiBox: { flex: 1, alignItems: 'center', paddingVertical: 10, gap: 2 },
  chipRow: { gap: 8, paddingVertical: 2 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  listContent: { padding: 16, gap: 12, paddingBottom: 32 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  leadHeaderLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
