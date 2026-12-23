import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { updateProfileSchema } from '@vyonex/validation';
import { VButton, VCard, VHeader, VInput } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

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
  const [industry, setIndustry] = useState(user?.industry ?? '');
  const [city, setCity] = useState(user?.location?.city ?? '');
  const [state, setState] = useState(user?.location?.state ?? '');
  const [country, setCountry] = useState(user?.location?.country ?? 'India');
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
      industry: industry.trim() || undefined,
      preferredLanguage: preferredLanguage.trim() || 'English',
      location: {
        city: city.trim() || undefined,
        state: state.trim() || undefined,
        country: country.trim() || undefined,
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
          title="Business Profile Setup"
          subtitle="Complete your professional details"
          onBack={onBack}
        />

        <VCard style={styles.card}>
          <VInput label="Full Name" value={fullName} onChangeText={setFullName} />
          <VInput
            label="Business / Studio Name"
            value={businessName}
            onChangeText={setBusinessName}
            placeholder="e.g. Acme Tech Labs"
          />
          <VInput
            label="Industry"
            value={industry}
            onChangeText={setIndustry}
            placeholder="e.g. Software, Manufacturing, FinTech"
          />
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <VInput label="City" value={city} onChangeText={setCity} placeholder="Bengaluru" />
            </View>
            <View style={{ flex: 1 }}>
              <VInput label="State" value={state} onChangeText={setState} placeholder="Karnataka" />
            </View>
          </View>
          <VInput label="Country" value={country} onChangeText={setCountry} placeholder="India" />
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

          <VButton title="Save & Enter VYONEX" onPress={handleSave} loading={loading} />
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
  errorBox: { padding: 12, borderRadius: 10 },
});
