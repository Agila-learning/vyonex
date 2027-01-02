import React, { useEffect, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import {
  BUSINESS_PROFILE_TYPE_LABELS,
  BUSINESS_PROFILE_TYPES,
  BUSINESS_SERVICE_SCOPE_LABELS,
  BUSINESS_SERVICE_SCOPES,
  BusinessProfileType,
  BusinessServiceScope,
  BusinessVerificationStatus,
  IndiaEligibilityStatus,
  PROFILE_VISIBILITY_MODES,
  ProfileVisibilityMode,
  VideoItem,
} from '@vyonex/shared-types';
import { upsertProfessionalProfileSchema } from '@vyonex/validation';
import { VBusinessCategoryPicker, VIndiaLocationPicker } from '../components/VIndiaPickers';
import { VBadge, VButton, VCard, VHeader, VInput, VTintedBand, useVToast } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

export const EditProfessionalProfileScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { refreshSession } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useVToast();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<string | null>(null);
  const [businessProfileType, setBusinessProfileType] = useState<BusinessProfileType>('BUSINESS_OWNER');
  const [businessCategorySlug, setBusinessCategorySlug] = useState<string | undefined>(undefined);
  const [businessSubcategory, setBusinessSubcategory] = useState<string | undefined>(undefined);
  const [professionalCategory, setProfessionalCategory] = useState('');
  const [industry, setIndustry] = useState('');
  const [headline, setHeadline] = useState('');
  const [about, setAbout] = useState('');
  const [servicesOfferedText, setServicesOfferedText] = useState('');
  const [openToWork, setOpenToWork] = useState(false);
  const [bio, setBio] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [state, setState] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [serviceScope, setServiceScope] = useState<BusinessServiceScope>('DISTRICT');
  const [serviceStatesText, setServiceStatesText] = useState('');
  const [productsText, setProductsText] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [teamSize, setTeamSize] = useState('');
  const [website, setWebsite] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [businessIntroVideoId, setBusinessIntroVideoId] = useState<string | undefined>(undefined);
  const [myVideos, setMyVideos] = useState<VideoItem[]>([]);
  const [verificationStatus, setVerificationStatus] = useState<BusinessVerificationStatus>('UNVERIFIED');
  const [indiaEligibility, setIndiaEligibility] = useState<IndiaEligibilityStatus>('ELIGIBLE');
  const [verificationNotes, setVerificationNotes] = useState('');
  const [portfolioTitle, setPortfolioTitle] = useState('');
  const [portfolioDesc, setPortfolioDesc] = useState('');
  const [profileVisibility, setProfileVisibility] = useState<ProfileVisibilityMode>('PUBLIC');
  const [showEmail, setShowEmail] = useState(false);
  const [showPhone, setShowPhone] = useState(false);
  const [showPortfolio, setShowPortfolio] = useState(true);
  const [showServices, setShowServices] = useState(true);
  const [showAvailability, setShowAvailability] = useState(true);
  const [showLocationDetails, setShowLocationDetails] = useState(true);
  const [saving, setSaving] = useState(false);
  const [requestingVerification, setRequestingVerification] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const [profileRes, videosRes] = await Promise.all([
          userApi.profiles.getMine(),
          userApi.videos.getMine(1, 15).catch(() => null),
        ]);
        const p = profileRes.data;
        setFullName(p.fullName);
        setUsername(p.username);
        if (p.businessProfileType) setBusinessProfileType(p.businessProfileType);
        setBusinessCategorySlug(p.businessCategorySlug);
        setBusinessSubcategory(p.businessSubcategory);
        setProfessionalCategory(p.professionalCategory ?? '');
        setHeadline(p.headline ?? '');
        setAbout(p.about ?? '');
        setServicesOfferedText((p.servicesOffered ?? []).join(', '));
        setOpenToWork(Boolean(p.openToWork));
        setIndustry(p.industry ?? '');
        setBio(p.bio ?? '');
        setCity(p.location.city ?? '');
        setDistrict(p.location.district ?? '');
        setState(p.location.state ?? '');
        setPinCode(p.location.pinCode ?? '');
        setAddressLine(p.operatingAddress?.addressLine ?? '');
        if (p.serviceAreas?.scope) setServiceScope(p.serviceAreas.scope);
        setServiceStatesText((p.serviceAreas?.states ?? []).join(', '));
        setProductsText((p.productsAndServices ?? []).join(', '));
        setCompanyName(p.companyDetails?.companyName ?? '');
        setTeamSize(p.companyDetails?.teamSize ?? '');
        setWebsite(p.website ?? '');
        setLinkedin(p.socialLinks?.linkedin ?? '');
        setSkillsText((p.skills ?? []).join(', '));
        setBusinessIntroVideoId(p.businessIntroVideoId);
        if (p.businessVerificationStatus) setVerificationStatus(p.businessVerificationStatus);
        if (p.indiaEligibilityStatus) setIndiaEligibility(p.indiaEligibilityStatus);
        if (p.privacy?.profileVisibility) setProfileVisibility(p.privacy.profileVisibility);
        setShowEmail(Boolean(p.privacy?.showEmail));
        setShowPhone(Boolean(p.privacy?.showPhone));
        setShowPortfolio(p.privacy?.showPortfolio !== false);
        setShowServices(p.privacy?.showServices !== false);
        setShowAvailability(p.privacy?.showAvailability !== false);
        setShowLocationDetails(p.privacy?.showLocationDetails !== false);
        if (videosRes?.data.items) setMyVideos(videosRes.data.items);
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
    const splitCsv = (raw: string) =>
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

    const payload: Record<string, unknown> = {
      fullName: fullName.trim() || undefined,
      username: username.trim().toLowerCase() || undefined,
      businessProfileType,
      businessCategorySlug,
      businessSubcategory,
      professionalCategory: professionalCategory.trim() || undefined,
      headline: headline.trim() || undefined,
      about: about.trim() || undefined,
      servicesOffered: splitCsv(servicesOfferedText),
      openToWork,
      industry: industry.trim() || undefined,
      bio: bio.trim() || undefined,
      website: website.trim() || undefined,
      productsAndServices: splitCsv(productsText),
      location: {
        city: city.trim() || undefined,
        district: district.trim() || undefined,
        state: state.trim() || undefined,
        country: 'India',
        pinCode: pinCode.trim() || undefined,
      },
      operatingAddress:
        addressLine.trim() || state.trim() || city.trim() || pinCode.trim()
          ? {
              addressLine: addressLine.trim() || undefined,
              city: city.trim() || undefined,
              district: district.trim() || undefined,
              state: state.trim() || undefined,
              pinCode: pinCode.trim() || undefined,
              country: 'India',
            }
          : undefined,
      serviceAreas: {
        scope: serviceScope,
        states: splitCsv(serviceStatesText),
        districts: district.trim() ? [district.trim()] : [],
        cities: city.trim() ? [city.trim()] : [],
      },
      businessIntroVideoId: businessIntroVideoId || undefined,
      companyDetails: {
        companyName: companyName.trim() || undefined,
        teamSize: teamSize.trim() || undefined,
      },
      socialLinks: {
        linkedin: linkedin.trim() || undefined,
      },
      skills: splitCsv(skillsText),
      privacy: {
        profileVisibility,
        showEmail,
        showPhone,
        showPortfolio,
        showServices,
        showAvailability,
        showLocationDetails,
      },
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
      showToast('Business profile saved', 'success');
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile');
    } finally {
      setSaving(false);
    }
  };

  const handleRequestVerification = async () => {
    setError(null);
    setRequestingVerification(true);
    try {
      const res = await userApi.profiles.requestBusinessVerification(
        verificationNotes.trim() || undefined,
      );
      if (res.data.businessVerificationStatus) {
        setVerificationStatus(res.data.businessVerificationStatus);
      }
      if (res.data.indiaEligibilityStatus) {
        setIndiaEligibility(res.data.indiaEligibilityStatus);
      }
      showToast('Business verification submitted for Super Admin review', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit verification request');
    } finally {
      setRequestingVerification(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <VHeader title="Edit India Business Profile" onBack={onBack} />

        <VTintedBand tone="blue" style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
              Verification &amp; India Eligibility
            </Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <VBadge
                label={verificationStatus}
                tone={verificationStatus === 'VERIFIED' ? 'success' : verificationStatus === 'PENDING' ? 'warning' : 'cyan'}
              />
              <VBadge label={indiaEligibility} tone="blue" />
            </View>
          </View>
          {verificationStatus !== 'VERIFIED' && (
            <View style={{ gap: 8 }}>
              <VInput
                label="Verification Note (GST / Udyam / Business Info - Optional)"
                placeholder="Share Indian business registration details for faster admin review"
                value={verificationNotes}
                onChangeText={setVerificationNotes}
              />
              <VButton
                title={
                  verificationStatus === 'PENDING'
                    ? 'Update Verification Request'
                    : 'Request Business Verification'
                }
                variant="outline"
                loading={requestingVerification}
                onPress={() => void handleRequestVerification()}
              />
            </View>
          )}
        </VTintedBand>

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

          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
            Business Profile Type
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
              setBusinessSubcategory(sub);
              if (name && !professionalCategory.trim()) setProfessionalCategory(name);
            }}
          />

          <VInput
            label="Profile Headline (Short Tagline)"
            value={headline}
            onChangeText={setHeadline}
            placeholder="e.g. Cloud Architect | Helping Indian SaaS scale"
          />
          <VInput
            label="Professional Headline / Category"
            value={professionalCategory}
            onChangeText={setProfessionalCategory}
            placeholder="e.g. SaaS Founder, Full-Stack Architect"
          />
          <VInput label="Industry" value={industry} onChangeText={setIndustry} />
          <VInput
            label="Services Offered (comma-separated)"
            value={servicesOfferedText}
            onChangeText={setServicesOfferedText}
            placeholder="UI/UX Audits, React Native Apps, DevOps Retainer"
          />
          <VInput
            label="Products & Services (comma-separated)"
            value={productsText}
            onChangeText={setProductsText}
            placeholder="Custom ERP, Cloud Migration, Logistics Consulting"
          />
          <VInput
            label="About / Extended Professional Summary"
            value={about}
            onChangeText={setAbout}
            multiline
            placeholder="Share your background, key wins, and collaboration focus..."
          />
          <VInput label="Short Bio" value={bio} onChangeText={setBio} multiline />
          <View style={styles.switchRow}>
            <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
              Open to Job &amp; Freelance Opportunities
            </Text>
            <Switch value={openToWork} onValueChange={setOpenToWork} />
          </View>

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
            label="Business Operating Address"
            value={addressLine}
            onChangeText={setAddressLine}
            placeholder="Building, Street, Industrial Estate / Tech Park"
          />

          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
            Service Coverage Area
          </Text>
          <View style={styles.chipWrap}>
            {BUSINESS_SERVICE_SCOPES.map((scopeKey) => {
              const active = serviceScope === scopeKey;
              return (
                <TouchableOpacity
                  key={scopeKey}
                  onPress={() => setServiceScope(scopeKey)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.accent : theme.surfaceSubtle,
                      borderColor: active ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#FFF' : theme.textSecondary }}>
                    {BUSINESS_SERVICE_SCOPE_LABELS[scopeKey]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {serviceScope === 'STATE' && (
            <VInput
              label="Indian States Served (comma-separated)"
              value={serviceStatesText}
              onChangeText={setServiceStatesText}
              placeholder="Tamil Nadu, Karnataka"
            />
          )}

          {myVideos.length > 0 && (
            <View style={{ gap: 6 }}>
              <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
                Business Introduction Video (Featured on Profile)
              </Text>
              <View style={styles.chipWrap}>
                <TouchableOpacity
                  onPress={() => setBusinessIntroVideoId(undefined)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: !businessIntroVideoId ? theme.primary : theme.surfaceSubtle,
                      borderColor: !businessIntroVideoId ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, color: !businessIntroVideoId ? '#FFF' : theme.textSecondary }}>
                    None
                  </Text>
                </TouchableOpacity>
                {myVideos.slice(0, 6).map((vid) => {
                  const active = businessIntroVideoId === vid.id;
                  return (
                    <TouchableOpacity
                      key={vid.id}
                      onPress={() => setBusinessIntroVideoId(vid.id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? theme.secondary : theme.surfaceSubtle,
                          borderColor: active ? theme.secondary : theme.border,
                        },
                      ]}
                    >
                      <Text numberOfLines={1} style={{ fontSize: 12, color: active ? '#FFF' : theme.textSecondary }}>
                        {vid.title}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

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

          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
            Profile Visibility
          </Text>
          <View style={styles.chipWrap}>
            {PROFILE_VISIBILITY_MODES.map((visKey) => {
              const active = profileVisibility === visKey;
              return (
                <TouchableOpacity
                  key={visKey}
                  onPress={() => setProfileVisibility(visKey)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.accent : theme.surfaceSubtle,
                      borderColor: active ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#FFF' : theme.textSecondary }}>
                    {visKey.replace(/_/g, ' ')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.switchRow}>
            <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
              Show Email Publicly
            </Text>
            <Switch value={showEmail} onValueChange={setShowEmail} />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
              Show Phone Publicly
            </Text>
            <Switch value={showPhone} onValueChange={setShowPhone} />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
              Show Portfolio &amp; Links
            </Text>
            <Switch value={showPortfolio} onValueChange={setShowPortfolio} />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
              Show Services &amp; Products
            </Text>
            <Switch value={showServices} onValueChange={setShowServices} />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
              Show Availability &amp; Status Note
            </Text>
            <Switch value={showAvailability} onValueChange={setShowAvailability} />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
              Show City, District &amp; PIN Details
            </Text>
            <Switch value={showLocationDetails} onValueChange={setShowLocationDetails} />
          </View>

          {error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}
          <VButton title="Save India Business Profile" onPress={() => void handleSave()} loading={saving} />
        </VCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  sectionLabel: { fontSize: 12, fontWeight: '700' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
