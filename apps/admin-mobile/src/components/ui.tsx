import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { RADII } from '@vyonex/design-tokens';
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
  variant?: 'primary' | 'outline' | 'danger';
  loading?: boolean;
  style?: ViewStyle;
}> = ({ title, onPress, variant = 'primary', loading = false, style }) => {
  const { theme } = useTheme();
  const bg =
    variant === 'primary'
      ? theme.secondary
      : variant === 'danger'
        ? theme.danger
        : 'transparent';
  const color = variant === 'outline' ? theme.textPrimary : '#FFFFFF';

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={loading}
      activeOpacity={0.85}
      style={[
        styles.btn,
        {
          backgroundColor: bg,
          borderColor: variant === 'outline' ? theme.border : 'transparent',
          borderWidth: variant === 'outline' ? 1 : 0,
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

export const AdminInput: React.FC<TextInputProps & { label?: string }> = ({
  label,
  style,
  ...props
}) => {
  const { theme } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {label && <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>{label}</Text>}
      <TextInput
        placeholderTextColor={theme.textMuted}
        style={[
          styles.input,
          { backgroundColor: theme.surface, borderColor: theme.border, color: theme.textPrimary },
          style,
        ]}
        {...props}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: 16,
  },
  btn: {
    height: 46,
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
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    fontSize: 14,
  },
});
