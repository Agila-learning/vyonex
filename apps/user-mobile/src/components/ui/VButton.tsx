import React, { useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { MOTION, RADII } from '@vyonex/design-tokens';
import { useTheme } from '../../context/ThemeContext';
import { useReducedMotion } from './useReducedMotion';

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';

interface VButtonProps {
  title: string;
  onPress: () => void;
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  leftIcon?: React.ReactNode;
  style?: ViewStyle;
  accessibilityLabel?: string;
}

export const VButton: React.FC<VButtonProps> = ({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  leftIcon,
  style,
  accessibilityLabel,
}) => {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (val: number) => {
    if (reducedMotion) return;
    Animated.timing(scale, {
      toValue: val,
      duration: MOTION.fastMs,
      useNativeDriver: true,
    }).start();
  };

  const backgroundMap: Record<Variant, string> = {
    primary: theme.secondary,
    secondary: theme.primary,
    outline: theme.surface,
    ghost: 'transparent',
    danger: theme.danger,
  };

  const textMap: Record<Variant, string> = {
    primary: '#FFFFFF',
    secondary: '#FFFFFF',
    outline: theme.textPrimary,
    ghost: theme.secondary,
    danger: '#FFFFFF',
  };

  const flatStyle = StyleSheet.flatten(style) ?? {};
  const {
    flex,
    flexGrow,
    flexShrink,
    flexBasis,
    width,
    minWidth,
    maxWidth,
    alignSelf,
    margin,
    marginTop,
    marginBottom,
    marginLeft,
    marginRight,
    marginHorizontal,
    marginVertical,
    ...innerStyle
  } = flatStyle;

  const outerLayoutStyle: ViewStyle = {
    ...(flex !== undefined ? { flex } : {}),
    ...(flexGrow !== undefined ? { flexGrow } : {}),
    ...(flexShrink !== undefined ? { flexShrink } : {}),
    ...(flexBasis !== undefined ? { flexBasis } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(minWidth !== undefined ? { minWidth } : {}),
    ...(maxWidth !== undefined ? { maxWidth } : {}),
    ...(alignSelf !== undefined ? { alignSelf } : {}),
    ...(margin !== undefined ? { margin } : {}),
    ...(marginTop !== undefined ? { marginTop } : {}),
    ...(marginBottom !== undefined ? { marginBottom } : {}),
    ...(marginLeft !== undefined ? { marginLeft } : {}),
    ...(marginRight !== undefined ? { marginRight } : {}),
    ...(marginHorizontal !== undefined ? { marginHorizontal } : {}),
    ...(marginVertical !== undefined ? { marginVertical } : {}),
  };

  return (
    <Animated.View style={[outerLayoutStyle, { transform: [{ scale }] }]}>
      <TouchableOpacity
        activeOpacity={0.85}
        disabled={disabled || loading}
        onPress={onPress}
        onPressIn={() => animateTo(MOTION.pressScale)}
        onPressOut={() => animateTo(1)}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        accessibilityState={{ disabled: disabled || loading, busy: loading }}
        style={[
          styles.button,
          {
            backgroundColor: backgroundMap[variant],
            borderColor: variant === 'outline' ? theme.border : 'transparent',
            borderWidth: variant === 'outline' ? 1 : 0,
            opacity: disabled || loading ? 0.6 : 1,
          },
          innerStyle,
        ]}
      >
        {loading ? (
          <ActivityIndicator color={textMap[variant]} size="small" />
        ) : (
          <View style={styles.innerRow}>
            {leftIcon}
            <Text style={[styles.label, { color: textMap[variant] }]}>{title}</Text>
          </View>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  button: {
    minHeight: 46,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  innerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  label: {
    fontSize: 15,
    fontWeight: '600',
  },
});
