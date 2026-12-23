import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  ViewStyle,
} from 'react-native';
import { RADII } from '@vyonex/design-tokens';
import { useTheme } from '../../context/ThemeContext';

type Variant = 'primary' | 'secondary' | 'outline' | 'danger';

interface VButtonProps {
  title: string;
  onPress: () => void;
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}

export const VButton: React.FC<VButtonProps> = ({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  style,
}) => {
  const { theme } = useTheme();

  const backgroundMap: Record<Variant, string> = {
    primary: theme.secondary,
    secondary: theme.primary,
    outline: 'transparent',
    danger: theme.danger,
  };

  const textMap: Record<Variant, string> = {
    primary: '#FFFFFF',
    secondary: '#FFFFFF',
    outline: theme.textPrimary,
    danger: '#FFFFFF',
  };

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      disabled={disabled || loading}
      onPress={onPress}
      style={[
        styles.button,
        {
          backgroundColor: backgroundMap[variant],
          borderColor: variant === 'outline' ? theme.border : 'transparent',
          borderWidth: variant === 'outline' ? 1 : 0,
          opacity: disabled || loading ? 0.6 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textMap[variant]} size="small" />
      ) : (
        <Text style={[styles.label, { color: textMap[variant] }]}>{title}</Text>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    height: 48,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  label: {
    fontSize: 15,
    fontWeight: '600',
  },
});
