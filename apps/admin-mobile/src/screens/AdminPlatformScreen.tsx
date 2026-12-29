import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BusinessCategoryItem,
  IndiaLocationItem,
  PlatformPoliciesConfig,
  UserProfile,
} from '@vyonex/shared-types';
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminInput,
  AdminSkeleton,
} from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';

type TabMode = 'categories' | 'locations' | 'verify' | 'policies';

export const AdminPlatformScreen: React.FC = () => {
  const { theme } = useTheme();
  const [tab, setTab] = useState<TabMode>('categories');
  const [loading, setLoading] = useState(false);

  const [categories, setCategories] = useState<BusinessCategoryItem[]>([]);
  const [newCatName, setNewCatName] = useState('');
  const [newCatSubs, setNewCatSubs] = useState('');

  const [locations, setLocations] = useState<IndiaLocationItem[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [policies, setPolicies] = useState<PlatformPoliciesConfig | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'categories') {
        const res = await adminMobileApi.admin.listBusinessCategories();
        setCategories(res.data);
      } else if (tab === 'locations') {
        const res = await adminMobileApi.admin.listIndiaLocations();
        setLocations(res.data);
      } else if (tab === 'verify') {
        const res = await adminMobileApi.admin.listUsers({ page: 1, limit: 25 });
        setUsers(res.data.items);
      } else {
        const res = await adminMobileApi.admin.getPlatformPolicies();
        setPolicies(res.data);
      }
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAddCategory = async () => {
    if (!newCatName.trim()) return;
    await adminMobileApi.admin.createBusinessCategory({
      name: newCatName.trim(),
      subcategories: newCatSubs
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setNewCatName('');
    setNewCatSubs('');
    await loadData();
  };

  const handleToggleCategory = async (c: BusinessCategoryItem) => {
    await adminMobileApi.admin.updateBusinessCategory(c.id, { isActive: !c.isActive });
    await loadData();
  };

  const handleVerifyBusiness = async (u: UserProfile, status: 'VERIFIED' | 'REJECTED') => {
    await adminMobileApi.admin.verifyBusinessProfile(u.id, {
      status,
      indiaEligibilityStatus: status === 'VERIFIED' ? 'ELIGIBLE' : 'REVIEW_REQUIRED',
      notes: 'Reviewed via Admin Mobile',
    });
    await loadData();
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} />}
      >
        <Text style={[styles.heading, { color: theme.textPrimary }]}>
          India &amp; Business Config
        </Text>

        <View style={styles.tabRow}>
          {(
            [
              { key: 'categories', label: 'Categories' },
              { key: 'locations', label: 'India States' },
              { key: 'verify', label: 'Verify Biz' },
              { key: 'policies', label: 'Policies' },
            ] as const
          ).map((item) => {
            const active = tab === item.key;
            return (
              <TouchableOpacity
                key={item.key}
                onPress={() => setTab(item.key)}
                style={[
                  styles.tabChip,
                  {
                    backgroundColor: active ? theme.secondary : theme.surface,
                    borderColor: active ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#FFF' : theme.textSecondary }}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading && (
          <View style={{ gap: 10 }}>
            <AdminSkeleton height={96} />
            <AdminSkeleton height={96} />
          </View>
        )}

        {tab === 'categories' && (
          <>
            <AdminCard style={{ gap: 10 }}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                Add Business Category
              </Text>
              <AdminInput
                placeholder="Category name (e.g. Textile & Apparel)"
                value={newCatName}
                onChangeText={setNewCatName}
              />
              <AdminInput
                placeholder="Subcategories (comma-separated)"
                value={newCatSubs}
                onChangeText={setNewCatSubs}
              />
              <AdminButton title="Add Category" onPress={() => void handleAddCategory()} />
            </AdminCard>

            {categories.map((c) => (
              <AdminCard key={c.id} style={{ gap: 6 }}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary, flex: 1 }]}>
                    #{c.sortOrder} · {c.name}
                  </Text>
                  <AdminBadge
                    label={c.isActive ? 'ACTIVE' : 'DISABLED'}
                    tone={c.isActive ? 'success' : 'warning'}
                  />
                </View>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  {c.subcategories.join(', ')}
                </Text>
                <AdminButton
                  title={c.isActive ? 'Disable Category' : 'Enable Category'}
                  variant="outline"
                  onPress={() => void handleToggleCategory(c)}
                />
              </AdminCard>
            ))}
          </>
        )}

        {tab === 'locations' &&
          (locations.length === 0 ? (
            <AdminEmptyState title="No India locations loaded" description="Pull to refresh." />
          ) : (
            locations.map((loc) => (
              <AdminCard key={loc.id} style={{ gap: 4 }}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                    {loc.name} ({loc.code})
                  </Text>
                  <AdminBadge label={loc.type} tone="cyan" />
                </View>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  Districts ({loc.districts.length}): {loc.districts.slice(0, 5).join(', ')}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  Major cities: {loc.majorCities.join(', ')}
                </Text>
              </AdminCard>
            ))
          ))}

        {tab === 'verify' &&
          users.map((u) => (
            <AdminCard key={u.id} style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                    {u.businessName || u.fullName}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>{u.email}</Text>
                </View>
                <AdminBadge
                  label={u.isVerified ? 'VERIFIED' : 'UNVERIFIED'}
                  tone={u.isVerified ? 'success' : 'navy'}
                />
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <AdminButton
                  title="Approve Business"
                  onPress={() => void handleVerifyBusiness(u, 'VERIFIED')}
                  style={{ flex: 1 }}
                />
                <AdminButton
                  title="Reject"
                  variant="outline"
                  onPress={() => void handleVerifyBusiness(u, 'REJECTED')}
                  style={{ flex: 1 }}
                />
              </View>
            </AdminCard>
          ))}

        {tab === 'policies' && policies && (
          <AdminCard style={{ gap: 8 }}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
              FIC VYONEX India Platform Policies
            </Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>
              Country: {policies.indiaEligibility.enforcedCountry} ({policies.indiaEligibility.callingCode} ·{' '}
              {policies.indiaEligibility.currency})
            </Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>
              Commission Disclosure: {policies.projectCommissionDisclosure.defaultRateBps / 100}% —{' '}
              {policies.projectCommissionDisclosure.disclosureText}
            </Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>
              Membership Disclosure: ₹{policies.subscriptionDisclosure.monthlyPricePaise / 100}/month ·{' '}
              {policies.subscriptionDisclosure.freeTrialDays}-day trial
            </Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>
              Privacy Policy Version: {policies.dataPrivacyConsent.activePolicyVersion} · Non-cash points policy active
            </Text>
          </AdminCard>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  heading: { fontSize: 20, fontWeight: '800' },
  tabRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tabChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  sectionTitle: { fontSize: 14, fontWeight: '700' },
  cardTitle: { fontSize: 14, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
});
