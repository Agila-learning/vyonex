import React, { createContext, useCallback, useContext, useState } from 'react';
import {
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SHADOWS } from '@vyonex/design-tokens';
import { useTheme } from '../../context/ThemeContext';
import { VButton } from './VButton';

type VToastTone = 'success' | 'error' | 'warning' | 'info';

interface ToastState {
  title: string;
  message?: string;
  tone: VToastTone;
}

interface VToastContextValue {
  showToast: (title: string, message?: string, tone?: VToastTone) => void;
}

const VToastContext = createContext<VToastContextValue | undefined>(undefined);

export const VToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { theme } = useTheme();
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((title: string, message?: string, tone: VToastTone = 'info') => {
    setToast({ title, message, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.title === title ? null : curr));
    }, 3600);
  }, []);

  const iconName =
    toast?.tone === 'success'
      ? 'checkmark-circle'
      : toast?.tone === 'error'
        ? 'alert-circle'
        : toast?.tone === 'warning'
          ? 'warning'
          : 'information-circle';

  const toneColor =
    toast?.tone === 'success'
      ? theme.success
      : toast?.tone === 'error'
        ? theme.danger
        : toast?.tone === 'warning'
          ? theme.warning
          : theme.secondary;

  return (
    <VToastContext.Provider value={{ showToast }}>
      {children}
      {toast && (
        <View pointerEvents="box-none" style={styles.toastHost}>
          <View
            accessibilityRole="alert"
            style={[
              styles.toastBox,
              SHADOWS.lg,
              {
                backgroundColor: theme.surface,
                borderColor: toneColor,
              },
            ]}
          >
            <Ionicons name={iconName} size={20} color={toneColor} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.toastTitle, { color: theme.textPrimary }]}>{toast.title}</Text>
              {toast.message && (
                <Text style={[styles.toastMsg, { color: theme.textSecondary }]}>
                  {toast.message}
                </Text>
              )}
            </View>
            <TouchableOpacity
              onPress={() => setToast(null)}
              accessibilityRole="button"
              accessibilityLabel="Dismiss notification"
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={18} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>
      )}
    </VToastContext.Provider>
  );
};

export function useVToast(): VToastContextValue {
  const ctx = useContext(VToastContext);
  if (!ctx) throw new Error('useVToast must be used within VToastProvider');
  return ctx;
}

export const VConfirmModal: React.FC<{
  visible: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  visible,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  const { theme } = useTheme();
  return (
    <Modal
      visible={visible}
      transparent
      animationType={Platform.OS === 'web' ? 'none' : 'fade'}
      onRequestClose={onCancel}
    >
      <View style={[styles.backdrop, { backgroundColor: theme.overlay }]}>
        <View
          style={[
            styles.dialog,
            SHADOWS.lg,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.dialogTitle, { color: theme.textPrimary }]}>{title}</Text>
          <Text style={[styles.dialogDesc, { color: theme.textSecondary }]}>{description}</Text>
          <View style={styles.dialogActions}>
            <VButton
              title={cancelLabel}
              variant="outline"
              onPress={onCancel}
              disabled={loading}
              style={{ flex: 1 }}
            />
            <VButton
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
  toastHost: {
    position: 'absolute',
    bottom: 24,
    left: 16,
    right: 16,
    zIndex: 999,
  },
  toastBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: RADII.lg,
    borderWidth: 1.2,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  toastTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  toastMsg: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  dialog: {
    borderRadius: RADII.xl,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  dialogTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  dialogDesc: {
    fontSize: 14,
    lineHeight: 20,
  },
  dialogActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
});
