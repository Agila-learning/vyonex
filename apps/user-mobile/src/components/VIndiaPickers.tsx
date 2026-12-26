import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  BusinessCategoryItem,
  DEFAULT_BUSINESS_CATEGORIES,
  INDIA_STATES_AND_UTS,
  IndiaLocationItem,
} from '@vyonex/shared-types';
import { isValidIndianPinCode } from '@vyonex/shared-utils';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';
import { VBadge, VButton, VHeader, VInput } from './ui';

export interface IndiaLocationSelection {
  country: 'India';
  state?: string;
  district?: string;
  city?: string;
  pinCode?: string;
}

const FALLBACK_LOCATIONS: IndiaLocationItem[] = INDIA_STATES_AND_UTS.map((item, idx) => ({
  id: `in-${idx}`,
  code: item.code,
  name: item.name,
  type: item.type,
  districts: [...item.districts],
  majorCities: [...item.majorCities],
  isActive: true,
  updatedAt: '',
}));

const FALLBACK_CATEGORIES: BusinessCategoryItem[] = DEFAULT_BUSINESS_CATEGORIES.map((c, idx) => ({
  id: c.slug,
  slug: c.slug,
  name: c.name,
  description: c.description,
  icon: c.icon,
  subcategories: [...c.subcategories],
  sortOrder: idx + 1,
  isActive: true,
  createdAt: '',
  updatedAt: '',
}));

export const VIndiaLocationPicker: React.FC<{
  value: { state?: string; district?: string; city?: string; pinCode?: string };
  onChange: (next: IndiaLocationSelection) => void;
  showPinCode?: boolean;
  compact?: boolean;
}> = ({ value, onChange, showPinCode = true, compact = false }) => {
  const { theme } = useTheme();
  const [locations, setLocations] = useState<IndiaLocationItem[]>(FALLBACK_LOCATIONS);
  const [pickerMode, setPickerMode] = useState<'state' | 'district' | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    let active = true;
    void userApi.platform
      .getIndiaLocations()
      .then((res) => {
        if (active && res.data.length > 0) {
          setLocations(res.data);
        }
      })
      .catch(() => {
        // Fallback already populated
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedStateObj = useMemo(
    () =>
      locations.find((l) => l.name.toLowerCase() === (value.state ?? '').trim().toLowerCase()) ??
      null,
    [locations, value.state],
  );

  const filteredStates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return locations;
    return locations.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.majorCities.some((c) => c.toLowerCase().includes(q)),
    );
  }, [locations, searchQuery]);

  const districtOptions = useMemo(() => {
    const list = selectedStateObj?.districts ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((d) => d.toLowerCase().includes(q));
  }, [selectedStateObj, searchQuery]);

  const cleanPin = (value.pinCode ?? '').trim();
  const pinValid = cleanPin.length === 0 || isValidIndianPinCode(cleanPin);

  return (
    <View style={styles.container}>
      {!compact && (
        <View style={[styles.indiaBanner, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
          <Ionicons name="location" size={16} color={theme.secondary} />
          <Text style={[styles.indiaBannerText, { color: theme.textPrimary }]}>
            Country: India (+91) · INR (₹)
          </Text>
          <VBadge label="India-First" tone="blue" />
        </View>
      )}

      <View style={styles.row}>
        <TouchableOpacity
          onPress={() => {
            setSearchQuery('');
            setPickerMode('state');
          }}
          style={[
            styles.selectorField,
            { backgroundColor: theme.surface, borderColor: theme.border, flex: 1 },
          ]}
        >
          <Text style={[styles.selectorLabel, { color: theme.textSecondary }]}>
            State / Union Territory
          </Text>
          <View style={styles.selectorValRow}>
            <Text
              numberOfLines={1}
              style={{
                color: value.state ? theme.textPrimary : theme.textMuted,
                fontSize: 14,
                fontWeight: '600',
                flex: 1,
              }}
            >
              {value.state || 'Select State / UT'}
            </Text>
            <Ionicons name="chevron-down" size={16} color={theme.textMuted} />
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => {
            setSearchQuery('');
            setPickerMode('district');
          }}
          disabled={!selectedStateObj}
          style={[
            styles.selectorField,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              flex: 1,
              opacity: selectedStateObj ? 1 : 0.6,
            },
          ]}
        >
          <Text style={[styles.selectorLabel, { color: theme.textSecondary }]}>District</Text>
          <View style={styles.selectorValRow}>
            <Text
              numberOfLines={1}
              style={{
                color: value.district ? theme.textPrimary : theme.textMuted,
                fontSize: 14,
                fontWeight: '600',
                flex: 1,
              }}
            >
              {value.district || (selectedStateObj ? 'Select District' : 'Pick State first')}
            </Text>
            <Ionicons name="chevron-down" size={16} color={theme.textMuted} />
          </View>
        </TouchableOpacity>
      </View>

      {selectedStateObj && selectedStateObj.majorCities.length > 0 && (
        <View style={styles.chipWrap}>
          {selectedStateObj.majorCities.slice(0, 6).map((cityName) => {
            const active = (value.city ?? '').toLowerCase() === cityName.toLowerCase();
            return (
              <TouchableOpacity
                key={cityName}
                onPress={() =>
                  onChange({
                    country: 'India',
                    state: value.state,
                    district: value.district,
                    city: cityName,
                    pinCode: value.pinCode,
                  })
                }
                style={[
                  styles.quickChip,
                  {
                    backgroundColor: active ? theme.secondary : theme.surfaceSubtle,
                    borderColor: active ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '600',
                    color: active ? '#FFFFFF' : theme.textSecondary,
                  }}
                >
                  {cityName}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <VInput
            label="City / Town"
            placeholder="e.g. Chennai, Bengaluru"
            value={value.city ?? ''}
            onChangeText={(city) =>
              onChange({
                country: 'India',
                state: value.state,
                district: value.district,
                city,
                pinCode: value.pinCode,
              })
            }
          />
        </View>
        {showPinCode && (
          <View style={{ flex: 0.85 }}>
            <VInput
              label="Indian PIN Code"
              placeholder="600001"
              keyboardType="number-pad"
              maxLength={6}
              value={value.pinCode ?? ''}
              onChangeText={(pinCode) =>
                onChange({
                  country: 'India',
                  state: value.state,
                  district: value.district,
                  city: value.city,
                  pinCode: pinCode.replace(/\D/g, '').slice(0, 6),
                })
              }
            />
          </View>
        )}
      </View>

      {showPinCode && cleanPin.length > 0 && (
        <Text
          style={{
            fontSize: 11,
            fontWeight: '600',
            color: pinValid ? theme.success : theme.danger,
            marginTop: -6,
          }}
        >
          {pinValid
            ? 'Valid 6-digit Indian PIN code'
            : 'PIN code must be 6 digits starting from 1–8'}
        </Text>
      )}

      <Modal visible={pickerMode !== null} animationType="slide">
        <SafeAreaView style={[styles.modalSafe, { backgroundColor: theme.background }]}>
          <View style={styles.modalHeader}>
            <VHeader
              title={pickerMode === 'state' ? 'Select Indian State / UT' : `Districts in ${value.state}`}
              onBack={() => setPickerMode(null)}
            />
            <VInput
              placeholder={
                pickerMode === 'state' ? 'Search state, UT, or city...' : 'Search district...'
              }
              leftIcon="search-outline"
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
          </View>

          {pickerMode === 'state' ? (
            <FlatList
              data={filteredStates}
              keyExtractor={(item) => item.code}
              contentContainerStyle={{ padding: 16, gap: 8 }}
              renderItem={({ item }) => (
                <TouchableOpacity
                  onPress={() => {
                    onChange({
                      country: 'India',
                      state: item.name,
                      district: undefined,
                      city: value.city,
                      pinCode: value.pinCode,
                    });
                    setPickerMode(null);
                  }}
                  style={[
                    styles.listRow,
                    {
                      backgroundColor: theme.surface,
                      borderColor: value.state === item.name ? theme.secondary : theme.border,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>
                      {item.name}
                    </Text>
                    <Text style={{ fontSize: 11, color: theme.textMuted }}>
                      {item.type === 'UNION_TERRITORY' ? 'Union Territory' : 'State'} · {item.majorCities.slice(0, 3).join(', ')}
                    </Text>
                  </View>
                  <VBadge label={item.code} tone={value.state === item.name ? 'blue' : 'cyan'} />
                </TouchableOpacity>
              )}
            />
          ) : (
            <FlatList
              data={districtOptions}
              keyExtractor={(item) => item}
              contentContainerStyle={{ padding: 16, gap: 8 }}
              ListFooterComponent={
                searchQuery.trim().length > 1 ? (
                  <VButton
                    title={`Use "${searchQuery.trim()}"`}
                    variant="outline"
                    onPress={() => {
                      onChange({
                        country: 'India',
                        state: value.state,
                        district: searchQuery.trim(),
                        city: value.city,
                        pinCode: value.pinCode,
                      });
                      setPickerMode(null);
                    }}
                  />
                ) : null
              }
              renderItem={({ item }) => (
                <TouchableOpacity
                  onPress={() => {
                    onChange({
                      country: 'India',
                      state: value.state,
                      district: item,
                      city: value.city,
                      pinCode: value.pinCode,
                    });
                    setPickerMode(null);
                  }}
                  style={[
                    styles.listRow,
                    {
                      backgroundColor: theme.surface,
                      borderColor: value.district === item ? theme.secondary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 14, fontWeight: '600', color: theme.textPrimary }}>
                    {item}
                  </Text>
                  {value.district === item && (
                    <Ionicons name="checkmark-circle" size={18} color={theme.secondary} />
                  )}
                </TouchableOpacity>
              )}
            />
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
};

export const VBusinessCategoryPicker: React.FC<{
  categorySlug?: string;
  subcategory?: string;
  onChange: (categorySlug?: string, categoryName?: string, subcategory?: string) => void;
  label?: string;
}> = ({ categorySlug, subcategory, onChange, label = 'Business Category' }) => {
  const { theme } = useTheme();
  const [categories, setCategories] = useState<BusinessCategoryItem[]>(FALLBACK_CATEGORIES);
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    let active = true;
    void userApi.platform
      .getBusinessCategories()
      .then((res) => {
        if (active && res.data.length > 0) {
          setCategories(res.data);
        }
      })
      .catch(() => {
        // Keep fallback
      });
    return () => {
      active = false;
    };
  }, []);

  const selected = useMemo(
    () => categories.find((c) => c.slug === categorySlug) ?? null,
    [categories, categorySlug],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.subcategories.some((s) => s.toLowerCase().includes(q)),
    );
  }, [categories, searchQuery]);

  return (
    <View style={styles.container}>
      <TouchableOpacity
        onPress={() => {
          setSearchQuery('');
          setOpen(true);
        }}
        style={[
          styles.selectorField,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.selectorLabel, { color: theme.textSecondary }]}>{label}</Text>
        <View style={styles.selectorValRow}>
          <Text
            numberOfLines={1}
            style={{
              color: selected ? theme.textPrimary : theme.textMuted,
              fontSize: 14,
              fontWeight: '600',
              flex: 1,
            }}
          >
            {selected ? selected.name : 'Select Business Category'}
          </Text>
          <Ionicons name="chevron-down" size={16} color={theme.textMuted} />
        </View>
      </TouchableOpacity>

      {selected && selected.subcategories.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={[styles.selectorLabel, { color: theme.textSecondary }]}>
            Subcategory ({selected.name})
          </Text>
          <View style={styles.chipWrap}>
            {selected.subcategories.map((sub) => {
              const active = subcategory === sub;
              return (
                <TouchableOpacity
                  key={sub}
                  onPress={() =>
                    onChange(selected.slug, selected.name, active ? undefined : sub)
                  }
                  style={[
                    styles.quickChip,
                    {
                      backgroundColor: active ? theme.accent : theme.surfaceSubtle,
                      borderColor: active ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '600',
                      color: active ? '#FFFFFF' : theme.textSecondary,
                    }}
                  >
                    {sub}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      <Modal visible={open} animationType="slide">
        <SafeAreaView style={[styles.modalSafe, { backgroundColor: theme.background }]}>
          <View style={styles.modalHeader}>
            <VHeader title="Select Business Category" onBack={() => setOpen(false)} />
            <VInput
              placeholder="Search industry, category, or subcategory..."
              leftIcon="search-outline"
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
          </View>
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.slug}
            contentContainerStyle={{ padding: 16, gap: 8 }}
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => {
                  onChange(item.slug, item.name, undefined);
                  setOpen(false);
                }}
                style={[
                  styles.listRow,
                  {
                    backgroundColor: theme.surface,
                    borderColor: item.slug === categorySlug ? theme.secondary : theme.border,
                  },
                ]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>
                    {item.name}
                  </Text>
                  <Text numberOfLines={2} style={{ fontSize: 11, color: theme.textMuted }}>
                    {item.subcategories.slice(0, 4).join(' · ')}
                  </Text>
                </View>
                {item.slug === categorySlug && (
                  <Ionicons name="checkmark-circle" size={18} color={theme.secondary} />
                )}
              </TouchableOpacity>
            )}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  indiaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  indiaBannerText: { flex: 1, fontSize: 12, fontWeight: '700' },
  selectorField: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  selectorLabel: { fontSize: 11, fontWeight: '700' },
  selectorValRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  quickChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  modalSafe: { flex: 1 },
  modalHeader: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
});
