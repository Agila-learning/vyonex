import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADII } from '@vyonex/design-tokens';
import { useTheme } from '../../context/ThemeContext';

interface VInputProps extends TextInputProps {
  label?: string;
  error?: string;
  helperText?: string;
  successText?: string;
  leftIcon?: keyof typeof Ionicons.glyphMap;
  showPasswordToggle?: boolean;
}

export const VInput: React.FC<VInputProps> = ({
  label,
  error,
  helperText,
  successText,
  leftIcon,
  showPasswordToggle = false,
  secureTextEntry,
  editable = true,
  style,
  onFocus,
  onBlur,
  ...props
}) => {
  const { theme } = useTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const isPasswordField = showPasswordToggle || Boolean(secureTextEntry);
  const effectiveSecure = isPasswordField ? !revealed && Boolean(secureTextEntry ?? true) : false;

  const borderColor = error
    ? theme.danger
    : focused
      ? theme.secondary
      : successText
        ? theme.success
        : theme.border;

  return (
    <View style={styles.wrapper}>
      {label && <Text style={[styles.label, { color: theme.textPrimary }]}>{label}</Text>}
      <View
        style={[
          styles.fieldShell,
          {
            backgroundColor: editable ? theme.surface : theme.surfaceSubtle,
            borderColor,
            borderWidth: focused || error ? 1.5 : 1,
          },
        ]}
      >
        {leftIcon && (
          <Ionicons
            name={leftIcon}
            size={18}
            color={focused ? theme.secondary : theme.textMuted}
            style={styles.leftIcon}
          />
        )}
        <TextInput
          placeholderTextColor={theme.textMuted}
          editable={editable}
          secureTextEntry={effectiveSecure}
          autoCapitalize={props.autoCapitalize ?? (isPasswordField ? 'none' : 'sentences')}
          autoCorrect={props.autoCorrect ?? !isPasswordField}
          accessibilityLabel={props.accessibilityLabel ?? label ?? props.placeholder}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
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
              size={19}
              color={theme.textSecondary}
            />
          </TouchableOpacity>
        )}
      </View>
      {error ? (
        <Text style={[styles.feedback, { color: theme.danger }]}>{error}</Text>
      ) : successText ? (
        <Text style={[styles.feedback, { color: theme.success }]}>{successText}</Text>
      ) : helperText ? (
        <Text style={[styles.feedback, { color: theme.textSecondary }]}>{helperText}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  fieldShell: {
    minHeight: 46,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  leftIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    minHeight: 44,
    fontSize: 14,
    paddingVertical: 10,
  },
  eyeBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedback: {
    fontSize: 12,
    fontWeight: '500',
  },
});
