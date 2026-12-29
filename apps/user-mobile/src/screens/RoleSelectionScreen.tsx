import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  AccountRole,
  ROLE_METADATA,
  USER_ASSIGNABLE_ROLES,
} from '@vyonex/shared-types';
import { VButton, VCard, VHeader, VTintedBand } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

interface RoleSelectionScreenProps {
  onComplete: () => void;
  onBack?: () => void;
}

export const RoleSelectionScreen: React.FC<RoleSelectionScreenProps> = ({
  onComplete,
  onBack,
}) => {
  const { user, assignRoles } = useAuth();
  const { theme } = useTheme();
  const [selected, setSelected] = useState<AccountRole[]>(
    user?.roles.filter((r) => r !== 'SUPER_ADMIN') ?? ['FREELANCER'],
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleRole = (role: AccountRole) => {
    setSelected((prev) =>
      prev.includes(role) ? (prev.length > 1 ? prev.filter((r) => r !== role) : prev) : [...prev, role],
    );
  };

  const handleSave = async () => {
    setError(null);
    setLoading(true);
    try {
      await assignRoles(selected);
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save roles');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <VHeader
          title="Choose Your Professional Roles"
          subtitle="Select one or more account-level business identities"
          onBack={onBack}
        />

        <VTintedBand tone="blue" style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="information-circle-outline" size={16} color={theme.secondary} />
            <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
              Account Roles vs Project Participation
            </Text>
          </View>
          <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 17 }}>
            Account-level professional roles describe how you appear across FIC VYONEX and never grant Super Admin or moderation permissions.
          </Text>
          <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 17 }}>
            Project participation roles (such as Developer, Designer, Investor, or Consultant) are selected separately when posting or joining a project.
          </Text>
        </VTintedBand>

        <View style={styles.list}>
          {USER_ASSIGNABLE_ROLES.map((roleKey) => {
            const meta = ROLE_METADATA[roleKey];
            const isSelected = selected.includes(roleKey);
            return (
              <TouchableOpacity
                key={roleKey}
                activeOpacity={0.85}
                onPress={() => toggleRole(roleKey)}
              >
                <VCard
                  style={{
                    borderColor: isSelected ? theme.secondary : theme.border,
                    borderWidth: isSelected ? 2 : 1,
                  }}
                >
                  <View style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.roleTitle, { color: theme.textPrimary }]}>
                        {meta.label}
                      </Text>
                      <Text style={[styles.roleDesc, { color: theme.textSecondary }]}>
                        {meta.description}
                      </Text>
                    </View>
                    <Ionicons
                      name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                      size={24}
                      color={isSelected ? theme.secondary : theme.textMuted}
                    />
                  </View>
                </VCard>
              </TouchableOpacity>
            );
          })}
        </View>

        {error && <Text style={{ color: theme.danger, fontSize: 13 }}>{error}</Text>}

        <VButton title="Save Roles & Continue" onPress={handleSave} loading={loading} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, gap: 16 },
  list: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  roleTitle: { fontSize: 16, fontWeight: '700' },
  roleDesc: { fontSize: 13, marginTop: 4, lineHeight: 18 },
});
