import React, { useCallback, useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BusinessTeamMemberItem, LeadEnquirySettingsItem } from '@vyonex/shared-types';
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
  useVToast,
} from '../components/ui';

export const LeadCrmSettingsScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { theme } = useTheme();
  const { showToast } = useVToast();

  const [settings, setSettings] = useState<LeadEnquirySettingsItem | null>(null);
  const [team, setTeam] = useState<BusinessTeamMemberItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRoleTitle, setMemberRoleTitle] = useState('Sales Executive');
  const [canViewAll, setCanViewAll] = useState(false);
  const [canViewAnalytics, setCanViewAnalytics] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, tRes] = await Promise.all([
        userApi.leads.getSettings(),
        userApi.leads.listTeamMembers(),
      ]);
      setSettings(sRes.data);
      setTeam(tRes.data);
    } catch (err) {
      showToast('Error', err instanceof Error ? err.message : 'Unable to load settings', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const res = await userApi.leads.updateSettings({
        enquiriesEnabled: settings.enquiriesEnabled,
        allowVideoEnquiriesByDefault: settings.allowVideoEnquiriesByDefault,
        autoNotifyTeamOnNewLead: settings.autoNotifyTeamOnNewLead,
        responseWindowNote: settings.responseWindowNote,
        duplicateWindowHours: settings.duplicateWindowHours,
        maxEnquiriesPerSenderPerDay: settings.maxEnquiriesPerSenderPerDay,
      });
      setSettings(res.data);
      showToast('Updated', 'Enquiry settings saved', 'success');
    } catch (err) {
      showToast('Failed', err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddMember = async () => {
    if (!memberEmail.trim()) return;
    try {
      await userApi.leads.addTeamMember({
        memberEmail: memberEmail.trim(),
        memberRoleTitle: memberRoleTitle.trim() || undefined,
        canViewAllLeads: canViewAll,
        canEditAssignedLeads: true,
        canAssignLeads: canViewAll,
        canViewAnalytics,
      });
      setMemberEmail('');
      await load();
      showToast('Team Updated', 'Member added to CRM team', 'success');
    } catch (err) {
      showToast('Failed', err instanceof Error ? err.message : 'Could not add member', 'error');
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <VHeader title="CRM Settings & Team" subtitle="Enquiry rules & scoped team access" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <VHeroBanner
          tone="violet"
          eyebrow="CRM GOVERNANCE"
          title="Lead Intake & Team Access"
          subtitle="Control enquiry channels, duplicate windows, and scoped employee permissions."
          icon="shield-checkmark-outline"
        />

        {loading && !settings ? (
          <VCardSkeleton />
        ) : settings ? (
          <VCard style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="options-outline" size={18} color={theme.secondary} />
              <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textPrimary }}>
                Incoming Enquiry Controls
              </Text>
            </View>
            <View style={styles.switchRow}>
              <Text style={{ color: theme.textPrimary, flex: 1 }}>Accept Business Enquiries</Text>
              <Switch
                value={settings.enquiriesEnabled}
                onValueChange={(v) => setSettings({ ...settings, enquiriesEnabled: v })}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={{ color: theme.textPrimary, flex: 1 }}>Enable Enquiries on Videos by Default</Text>
              <Switch
                value={settings.allowVideoEnquiriesByDefault}
                onValueChange={(v) => setSettings({ ...settings, allowVideoEnquiriesByDefault: v })}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={{ color: theme.textPrimary, flex: 1 }}>Notify Team Managers on New Leads</Text>
              <Switch
                value={settings.autoNotifyTeamOnNewLead}
                onValueChange={(v) => setSettings({ ...settings, autoNotifyTeamOnNewLead: v })}
              />
            </View>
            <VInput
              label="Response Window Message"
              value={settings.responseWindowNote ?? ''}
              onChangeText={(v) => setSettings({ ...settings, responseWindowNote: v })}
            />
            <VButton
              title={saving ? 'Saving...' : 'Save Enquiry Settings'}
              onPress={() => void handleSaveSettings()}
              loading={saving}
            />
          </VCard>
        ) : null}

        <VCard style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="people-outline" size={18} color={theme.secondary} />
            <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textPrimary }}>
              CRM Team Access ({team.length})
            </Text>
          </View>
          <VTintedBand tone="violet">
            <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 18 }}>
              Members can only access leads assigned to them unless you enable &quot;Can View All Leads&quot;. Revoking access disconnects their lead access and lead chats immediately.
            </Text>
          </VTintedBand>

          <VInput
            label="Member Account Email"
            value={memberEmail}
            onChangeText={setMemberEmail}
            placeholder="teammate@company.in"
            keyboardType="email-address"
          />
          <VInput
            label="Role Title"
            value={memberRoleTitle}
            onChangeText={setMemberRoleTitle}
            placeholder="Sales Executive"
          />
          <View style={styles.switchRow}>
            <Text style={{ color: theme.textPrimary, flex: 1, fontSize: 13 }}>
              Can View All Business Leads (Off = Assigned Only)
            </Text>
            <Switch value={canViewAll} onValueChange={setCanViewAll} />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: theme.textPrimary, flex: 1, fontSize: 13 }}>
              Can View CRM Analytics
            </Text>
            <Switch value={canViewAnalytics} onValueChange={setCanViewAnalytics} />
          </View>
          <VButton
            title="Grant Team Access"
            onPress={() => void handleAddMember()}
            leftIcon={<Ionicons name="person-add-outline" size={16} color="#FFFFFF" />}
          />

          {team.length === 0 ? (
            <VEmptyState
              icon="people-outline"
              title="No Active Team Members"
              description="Add a team member above to delegate and assign incoming business leads."
            />
          ) : (
            team.map((m) => (
              <View key={m.id} style={[styles.memberRow, { borderColor: theme.border }]}>
                <VAvatar name={m.memberName} size="sm" />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                    {m.memberName} · {m.memberRoleTitle || 'Team Member'}
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textSecondary }}>{m.memberEmail}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    <VBadge
                      label={m.canViewAllLeads ? 'All Leads' : 'Assigned Only'}
                      tone={m.canViewAllLeads ? 'violet' : 'blue'}
                    />
                    {m.canViewAnalytics && <VBadge label="Analytics" tone="cyan" />}
                  </View>
                </View>
                <VButton
                  title="Revoke"
                  variant="outline"
                  onPress={async () => {
                    await userApi.leads.revokeTeamMember(m.memberUserId);
                    await load();
                    showToast('Revoked', 'Team member access removed immediately', 'success');
                  }}
                  style={{ height: 32, paddingHorizontal: 10 }}
                />
              </View>
            ))
          )}
        </VCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 32 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 12, borderTopWidth: 1 },
});
