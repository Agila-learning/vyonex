import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BUSINESS_PROFILE_TYPE_LABELS,
  BUSINESS_PROFILE_TYPES,
  BusinessProfileType,
} from '@vyonex/shared-types';
import { updateProfileSchema } from '@vyonex/validation';
import { VBusinessCategoryPicker, VIndiaLocationPicker } from '../components/VIndiaPickers';
import { VButton, VCard, VHeader, VInput } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

interface ProfileSetupScreenProps {
  onComplete: () => void;
  onBack?: () => void;
}

export const ProfileSetupScreen: React.FC<ProfileSetupScreenProps> = ({
  onComplete,
  onBack,
}) => {
  const { user, updateProfile } = useAuth();
  const { theme } = useTheme();

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [businessName, setBusinessName] = useState(user?.businessName ?? '');
  const [businessProfileType, setBusinessProfileType] = useState<BusinessProfileType>('BUSINESS_OWNER');
  const [businessCategorySlug, setBusinessCategorySlug] = useState<string | undefined>(undefined);
  const [businessCategoryName, setBusinessCategoryName] = useState<string | undefined>(undefined);
  const [businessSubcategory, setBusinessSubcategory] = useState<string | undefined>(undefined);
  const [industry, setIndustry] = useState(user?.industry ?? '');
  const [city, setCity] = useState(user?.location?.city ?? '');
  const [district, setDistrict] = useState(user?.location?.district ?? '');
  const [state, setState] = useState(user?.location?.state ?? '');
  const [pinCode, setPinCode] = useState(user?.location?.pinCode ?? '');
  const [preferredLanguage, setPreferredLanguage] = useState(user?.preferredLanguage ?? 'English');
  const [skillsText, setSkillsText] = useState((user?.skills ?? []).join(', '));
  const [interestsText, setInterestsText] = useState((user?.interests ?? []).join(', '));
  const [bio, setBio] = useState(user?.bio ?? '');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const splitCsv = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSave = async () => {
    setError(null);
    const payload = {
      fullName: fullName.trim() || undefined,
      businessName: businessName.trim() || undefined,
      industry: industry.trim() || businessCategoryName || undefined,
      preferredLanguage: preferredLanguage.trim() || 'English',
      location: {
        city: city.trim() || undefined,
        district: district.trim() || undefined,
        state: state.trim() || undefined,
        country: 'India',
        pinCode: pinCode.trim() || undefined,
      },
      skills: splitCsv(skillsText),
      interests: splitCsv(interestsText),
      bio: bio.trim() || undefined,
      onboardingCompleted: true,
    };

    const parsed = updateProfileSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please review profile fields');
      return;
    }

    setLoading(true);
    try {
      await updateProfile(parsed.data);
      if (businessCategorySlug || businessProfileType) {
        await userApi.profiles
          .updateMine({
            businessProfileType,
            businessCategorySlug,
            businessSubcategory,
            location: payload.location,
          })
          .catch(() => undefined);
      }
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <VHeader
          title="India Business Profile Setup"
          subtitle="Complete your Indian business & professional profile"
          onBack={onBack}
        />

        <VCard style={styles.card}>
          <VInput label="Full Name" value={fullName} onChangeText={setFullName} />
          <VInput
            label="Business / Studio Name"
            value={businessName}
            onChangeText={setBusinessName}
            placeholder="e.g. Bharath Precision Engineering Pvt Ltd"
          />

          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
            Profile Classification
          </Text>
          <View style={styles.chipWrap}>
            {BUSINESS_PROFILE_TYPES.map((typeKey) => {
              const active = businessProfileType === typeKey;
              return (
                <TouchableOpacity
                  key={typeKey}
                  onPress={() => setBusinessProfileType(typeKey)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.secondary : theme.surfaceSubtle,
                      borderColor: active ? theme.secondary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#FFF' : theme.textSecondary }}>
                    {BUSINESS_PROFILE_TYPE_LABELS[typeKey]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <VBusinessCategoryPicker
            categorySlug={businessCategorySlug}
            subcategory={businessSubcategory}
            onChange={(slug, name, sub) => {
              setBusinessCategorySlug(slug);
              setBusinessCategoryName(name);
              setBusinessSubcategory(sub);
              if (name && !industry.trim()) setIndustry(name);
            }}
          />

          <VInput
            label="Industry Focus"
            value={industry}
            onChangeText={setIndustry}
            placeholder="e.g. Software Development, Textile Manufacturing"
          />

          <VIndiaLocationPicker
            value={{ state, district, city, pinCode }}
            onChange={(loc) => {
              setState(loc.state ?? '');
              setDistrict(loc.district ?? '');
              setCity(loc.city ?? '');
              setPinCode(loc.pinCode ?? '');
            }}
          />

          <VInput
            label="Preferred Language"
            value={preferredLanguage}
            onChangeText={setPreferredLanguage}
            placeholder="English, Tamil, Hindi..."
          />
          <VInput
            label="Skills (comma-separated)"
            value={skillsText}
            onChangeText={setSkillsText}
            placeholder="Product Strategy, TypeScript, UI/UX"
          />
          <VInput
            label="Business Interests (comma-separated)"
            value={interestsText}
            onChangeText={setInterestsText}
            placeholder="Startup Ideas, SaaS, B2B Partnerships"
          />
          <VInput
            label="Short Business Bio"
            value={bio}
            onChangeText={setBio}
            placeholder="Tell founders and collaborators what you build..."
            multiline
          />

          {error && (
            <View style={[styles.errorBox, { backgroundColor: theme.dangerSoft }]}>
              <Text style={{ color: theme.danger, fontSize: 13 }}>{error}</Text>
            </View>
          )}

          <VButton title="Save & Enter FIC VYONEX" onPress={handleSave} loading={loading} />
        </VCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, gap: 16 },
  card: { gap: 12 },
  row: { flexDirection: 'row', gap: 10 },
  sectionLabel: { fontSize: 12, fontWeight: '700' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  errorBox: { padding: 12, borderRadius: 10 },
});
