import React, { useEffect, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { upsertProfessionalProfileSchema } from '@vyonex/validation';
import { VButton, VCard, VHeader, VInput } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

export const EditProfessionalProfileScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { refreshSession } = useAuth();
  const { theme } = useTheme();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<string | null>(null);
  const [professionalCategory, setProfessionalCategory] = useState('');
  const [industry, setIndustry] = useState('');
  const [bio, setBio] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [country, setCountry] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [teamSize, setTeamSize] = useState('');
  const [website, setWebsite] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [portfolioTitle, setPortfolioTitle] = useState('');
  const [portfolioDesc, setPortfolioDesc] = useState('');
  const [showEmail, setShowEmail] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await userApi.profiles.getMine();
        const p = res.data;
        setFullName(p.fullName);
        setUsername(p.username);
        setProfessionalCategory(p.professionalCategory ?? '');
        setIndustry(p.industry ?? '');
        setBio(p.bio ?? '');
        setCity(p.location.city ?? '');
        setState(p.location.state ?? '');
        setCountry(p.location.country ?? '');
        setCompanyName(p.companyDetails?.companyName ?? '');
        setTeamSize(p.companyDetails?.teamSize ?? '');
        setWebsite(p.website ?? '');
        setLinkedin(p.socialLinks?.linkedin ?? '');
        setSkillsText((p.skills ?? []).join(', '));
        setShowEmail(Boolean(p.privacy?.showEmail));
      } catch {
        // Ignore initial load error
      }
    })();
  }, []);

  const checkUsername = async (val: string) => {
    setUsername(val);
    const cleaned = val.trim().toLowerCase();
    if (cleaned.length < 3) {
      setUsernameStatus(null);
      return;
    }
    try {
      const res = await userApi.profiles.checkUsername(cleaned);
      setUsernameStatus(res.data.available ? 'Username available' : 'Username already taken');
    } catch {
      setUsernameStatus(null);
    }
  };

  const uploadMediaField = async (field: 'avatar' | 'cover') => {
    const pick = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.85,
    });
    if (pick.canceled || !pick.assets[0]) return;
    const asset = pick.assets[0];
    const formData = new FormData();
    if (Platform.OS === 'web' && (asset as unknown as { file?: File }).file) {
      formData.append(field, (asset as unknown as { file: File }).file);
    } else {
      formData.append(field, {
        uri: asset.uri,
        name: asset.fileName || `${field}-${Date.now()}.jpg`,
        type: asset.mimeType || 'image/jpeg',
      } as unknown as Blob);
    }
    await userApi.profiles.uploadMedia(formData);
  };

  const handleSave = async () => {
    setError(null);
    const payload: Record<string, unknown> = {
      fullName: fullName.trim() || undefined,
      username: username.trim().toLowerCase() || undefined,
      professionalCategory: professionalCategory.trim() || undefined,
      industry: industry.trim() || undefined,
      bio: bio.trim() || undefined,
      website: website.trim() || undefined,
      location: {
        city: city.trim() || undefined,
        state: state.trim() || undefined,
        country: country.trim() || undefined,
      },
      companyDetails: {
        companyName: companyName.trim() || undefined,
        teamSize: teamSize.trim() || undefined,
      },
      socialLinks: {
        linkedin: linkedin.trim() || undefined,
      },
      skills: skillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      privacy: { showEmail },
    };

    if (portfolioTitle.trim()) {
      const existing = await userApi.profiles.getMine();
      payload.portfolio = [
        ...existing.data.portfolio,
        { title: portfolioTitle.trim(), description: portfolioDesc.trim() || undefined },
      ];
    }

    const parsed = upsertProfessionalProfileSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please review profile fields');
      return;
    }

    setSaving(true);
    try {
      await userApi.profiles.updateMine(parsed.data);
      await refreshSession();
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <VHeader title="Edit Professional Profile" onBack={onBack} />

        <VCard style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <VButton
              title="Upload Photo"
              variant="outline"
              onPress={() => void uploadMediaField('avatar')}
              style={{ flex: 1 }}
            />
            <VButton
              title="Upload Cover"
              variant="outline"
              onPress={() => void uploadMediaField('cover')}
              style={{ flex: 1 }}
            />
          </View>

          <VInput label="Full Name" value={fullName} onChangeText={setFullName} />
          <VInput
            label="Unique Username"
            value={username}
            onChangeText={(v) => void checkUsername(v)}
            autoCapitalize="none"
          />
          {usernameStatus && (
            <Text style={{ fontSize: 12, color: theme.secondary }}>{usernameStatus}</Text>
          )}
          <VInput
            label="Professional Category"
            value={professionalCategory}
            onChangeText={setProfessionalCategory}
            placeholder="e.g. SaaS Founder, Full-Stack Architect"
          />
          <VInput label="Industry" value={industry} onChangeText={setIndustry} />
          <VInput label="Bio" value={bio} onChangeText={setBio} multiline />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <VInput label="City" value={city} onChangeText={setCity} />
            </View>
            <View style={{ flex: 1 }}>
              <VInput label="State" value={state} onChangeText={setState} />
            </View>
          </View>
          <VInput label="Country" value={country} onChangeText={setCountry} />
          <VInput label="Company Name" value={companyName} onChangeText={setCompanyName} />
          <VInput label="Team Size" value={teamSize} onChangeText={setTeamSize} placeholder="e.g. 11-50" />
          <VInput label="Website" value={website} onChangeText={setWebsite} placeholder="https://..." />
          <VInput label="LinkedIn URL" value={linkedin} onChangeText={setLinkedin} placeholder="https://linkedin.com/in/..." />
          <VInput label="Skills (comma-separated)" value={skillsText} onChangeText={setSkillsText} />

          <VInput
            label="Add Portfolio Item Title (Optional)"
            value={portfolioTitle}
            onChangeText={setPortfolioTitle}
          />
          <VInput
            label="Portfolio Summary (Optional)"
            value={portfolioDesc}
            onChangeText={setPortfolioDesc}
          />

          <View style={styles.switchRow}>
            <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
              Show Email Publicly
            </Text>
            <Switch value={showEmail} onValueChange={setShowEmail} />
          </View>

          {error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}
          <VButton title="Save Professional Profile" onPress={() => void handleSave()} loading={saving} />
        </VCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
