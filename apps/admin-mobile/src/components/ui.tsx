import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SHADOWS } from '@vyonex/design-tokens';
import { useTheme } from '../context/ThemeContext';

export const AdminCard: React.FC<{ children: React.ReactNode; style?: ViewStyle }> = ({
  children,
  style,
}) => {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.card,
        SHADOWS.sm,
        { backgroundColor: theme.surface, borderColor: theme.border },
        style,
      ]}
    >
      {children}
    </View>
  );
};

export const AdminButton: React.FC<{
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}> = ({ title, onPress, variant = 'primary', loading = false, disabled = false, style }) => {
  const { theme } = useTheme();
  const bg =
    variant === 'primary'
      ? theme.secondary
      : variant === 'secondary'
        ? theme.primary
        : variant === 'danger'
          ? theme.danger
          : theme.surface;
  const color = variant === 'outline' ? theme.textPrimary : '#FFFFFF';

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={[
        styles.btn,
        {
          backgroundColor: bg,
          borderColor: variant === 'outline' ? theme.border : 'transparent',
          borderWidth: variant === 'outline' ? 1 : 0,
          opacity: disabled || loading ? 0.6 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color} size="small" />
      ) : (
        <Text style={[styles.btnText, { color }]}>{title}</Text>
      )}
    </TouchableOpacity>
  );
};

export const AdminInput: React.FC<
  TextInputProps & {
    label?: string;
    error?: string;
    showPasswordToggle?: boolean;
  }
> = ({ label, error, showPasswordToggle = false, secureTextEntry, style, ...props }) => {
  const { theme } = useTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const effectiveSecure =
    (showPasswordToggle || Boolean(secureTextEntry)) && Boolean(secureTextEntry ?? true) && !revealed;

  return (
    <View style={{ gap: 6 }}>
      {label && <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>{label}</Text>}
      <View
        style={[
          styles.inputWrap,
          {
            backgroundColor: theme.surface,
            borderColor: error ? theme.danger : focused ? theme.secondary : theme.border,
            borderWidth: focused || error ? 1.5 : 1,
          },
        ]}
      >
        <TextInput
          placeholderTextColor={theme.textMuted}
          secureTextEntry={effectiveSecure}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.input, { color: theme.textPrimary }, style]}
          {...props}
        />
        {showPasswordToggle && (
          <TouchableOpacity
            onPress={() => setRevealed((v) => !v)}
            style={styles.eyeBtn}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
          >
            <Ionicons
              name={revealed ? 'eye-off-outline' : 'eye-outline'}
              size={18}
              color={theme.textSecondary}
            />
          </TouchableOpacity>
        )}
      </View>
      {error && <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '500' }}>{error}</Text>}
    </View>
  );
};

export const AdminBadge: React.FC<{
  label: string;
  tone?: 'blue' | 'violet' | 'cyan' | 'success' | 'warning' | 'danger' | 'navy';
}> = ({ label, tone = 'blue' }) => {
  const { theme } = useTheme();
  const bgMap = {
    blue: theme.infoSoft,
    violet: theme.violetSoft,
    cyan: theme.cyanSoft,
    success: theme.successSoft,
    warning: theme.warningSoft,
    danger: theme.dangerSoft,
    navy: theme.navySoft,
  };
  const fgMap = {
    blue: theme.secondary,
    violet: theme.accent,
    cyan: '#0E7490',
    success: theme.success,
    warning: theme.warning,
    danger: theme.danger,
    navy: theme.primary,
  };
  return (
    <View style={[styles.badge, { backgroundColor: bgMap[tone] }]}>
      <View style={[styles.badgeDot, { backgroundColor: fgMap[tone] }]} />
      <Text style={[styles.badgeText, { color: fgMap[tone] }]}>{label}</Text>
    </View>
  );
};

export const AdminSkeleton: React.FC<{ height?: number }> = ({ height = 84 }) => {
  const { theme } = useTheme();
  return (
    <View
      style={{
        height,
        borderRadius: RADII.lg,
        backgroundColor: theme.shimmerBase,
        borderWidth: 1,
        borderColor: theme.border,
      }}
    />
  );
};

export const AdminEmptyState: React.FC<{
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
}> = ({ icon = 'layers-outline', title, description }) => {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.emptyCard,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
    >
      <View style={[styles.emptyIconBox, { backgroundColor: theme.infoSoft }]}>
        <Ionicons name={icon} size={22} color={theme.secondary} />
      </View>
      <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>{title}</Text>
      <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>{description}</Text>
    </View>
  );
};

export const AdminConfirmModal: React.FC<{
  visible: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  visible,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  const { theme } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={[styles.modalOverlay, { backgroundColor: theme.overlay }]}>
        <View
          style={[
            styles.modalCard,
            SHADOWS.lg,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>{title}</Text>
          <Text style={[styles.modalDesc, { color: theme.textSecondary }]}>{description}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <AdminButton title="Cancel" variant="outline" onPress={onCancel} style={{ flex: 1 }} />
            <AdminButton
              title={confirmLabel}
              variant={destructive ? 'danger' : 'primary'}
              onPress={onConfirm}
              loading={loading}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: 16,
  },
  btn: {
    minHeight: 44,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  btnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  inputWrap: {
    minHeight: 44,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  input: {
    flex: 1,
    minHeight: 42,
    fontSize: 14,
  },
  eyeBtn: {
    minWidth: 34,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  emptyCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  emptyIconBox: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: RADII.xl,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  modalDesc: {
    fontSize: 13,
    lineHeight: 19,
  },
});
