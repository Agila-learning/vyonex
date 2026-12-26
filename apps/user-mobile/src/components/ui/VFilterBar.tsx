import React, { useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SHADOWS } from '@vyonex/design-tokens';
import { useTheme } from '../../context/ThemeContext';
import { VButton } from './VButton';

export interface VFilterChipOption {
  label: string;
  value: string;
}

interface VFilterBarProps {
  searchValue: string;
  onSearchChange: (val: string) => void;
  searchPlaceholder?: string;
  onSubmitSearch?: () => void;
  quickChips?: VFilterChipOption[];
  selectedChip?: string;
  onSelectChip?: (val: string) => void;
  activeFilterCount?: number;
  onClearAll?: () => void;
  onResetFilters?: () => void;
  advancedContent?: React.ReactNode;
  sheetTitle?: string;
}

export const VFilterBar: React.FC<VFilterBarProps> = ({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search...',
  onSubmitSearch,
  quickChips,
  selectedChip,
  onSelectChip,
  activeFilterCount = 0,
  onClearAll,
  onResetFilters,
  advancedContent,
  sheetTitle = 'Advanced Filters',
}) => {
  const { theme } = useTheme();
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <View style={styles.container}>
      <View style={styles.searchRow}>
        <View
          style={[
            styles.searchInputWrap,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Ionicons name="search-outline" size={18} color={theme.textMuted} />
          <TextInput
            value={searchValue}
            onChangeText={onSearchChange}
            onSubmitEditing={onSubmitSearch}
            returnKeyType="search"
            placeholder={searchPlaceholder}
            placeholderTextColor={theme.textMuted}
            accessibilityLabel={searchPlaceholder}
            style={[styles.searchInput, { color: theme.textPrimary }]}
          />
          {searchValue.length > 0 && (
            <TouchableOpacity
              onPress={() => onSearchChange('')}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              style={styles.clearIconBtn}
            >
              <Ionicons name="close-circle" size={18} color={theme.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        {advancedContent && (
          <TouchableOpacity
            onPress={() => setSheetOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Open filters, ${activeFilterCount} applied`}
            style={[
              styles.filterBtn,
              {
                backgroundColor: activeFilterCount > 0 ? theme.secondary : theme.surface,
                borderColor: activeFilterCount > 0 ? theme.secondary : theme.border,
              },
            ]}
          >
            <Ionicons
              name="options-outline"
              size={18}
              color={activeFilterCount > 0 ? '#FFFFFF' : theme.textPrimary}
            />
            <Text
              style={{
                color: activeFilterCount > 0 ? '#FFFFFF' : theme.textPrimary,
                fontSize: 12,
                fontWeight: '700',
              }}
            >
              {activeFilterCount > 0 ? `(${activeFilterCount})` : 'Filters'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {quickChips && quickChips.length > 0 && onSelectChip && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScroll}
        >
          {quickChips.map((chip) => {
            const active = selectedChip === chip.value;
            return (
              <TouchableOpacity
                key={chip.value}
                onPress={() => onSelectChip(chip.value)}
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
                    color: active ? '#FFFFFF' : theme.textSecondary,
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  {chip.label}
                </Text>
              </TouchableOpacity>
            );
          })}
          {(activeFilterCount > 0 || searchValue.length > 0) && onClearAll && (
            <TouchableOpacity
              onPress={onClearAll}
              style={[styles.chip, { backgroundColor: theme.dangerSoft, borderColor: theme.danger }]}
            >
              <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '700' }}>
                Clear All
              </Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      )}

      {advancedContent && (
        <Modal
          visible={sheetOpen}
          transparent
          animationType={Platform.OS === 'web' ? 'none' : 'slide'}
          onRequestClose={() => setSheetOpen(false)}
        >
          <View style={[styles.sheetOverlay, { backgroundColor: theme.overlay }]}>
            <SafeAreaView
              edges={['bottom', 'left', 'right']}
              style={[
                styles.sheetBox,
                SHADOWS.lg,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={[styles.sheetHeader, { borderBottomColor: theme.divider }]}>
                <View>
                  <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>{sheetTitle}</Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                    {activeFilterCount} filter{activeFilterCount === 1 ? '' : 's'} currently active
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setSheetOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Close filters"
                  style={styles.closeSheetBtn}
                >
                  <Ionicons name="close" size={22} color={theme.textPrimary} />
                </TouchableOpacity>
              </View>

              <ScrollView contentContainerStyle={styles.sheetBody}>{advancedContent}</ScrollView>

              <View style={[styles.sheetFooter, { borderTopColor: theme.divider }]}>
                <VButton
                  title="Reset"
                  variant="outline"
                  onPress={() => {
                    onResetFilters?.();
                    onClearAll?.();
                  }}
                  style={{ flex: 1 }}
                />
                <VButton
                  title="Apply Filters"
                  onPress={() => setSheetOpen(false)}
                  style={{ flex: 1.4 }}
                />
              </View>
            </SafeAreaView>
          </View>
        </Modal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 10 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchInputWrap: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: { flex: 1, minHeight: 42, fontSize: 14 },
  clearIconBtn: { minWidth: 28, minHeight: 28, alignItems: 'center', justifyContent: 'center' },
  filterBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipsScroll: { gap: 8, paddingVertical: 2 },
  chip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetBox: {
    maxHeight: '84%',
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    borderWidth: 1,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
  },
  sheetTitle: { fontSize: 17, fontWeight: '700' },
  closeSheetBtn: { minWidth: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  sheetBody: { padding: 16, gap: 14 },
  sheetFooter: {
    flexDirection: 'row',
    gap: 10,
    padding: 16,
    borderTopWidth: 1,
  },
});
