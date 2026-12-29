import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  COMPENSATION_LABELS,
  COMPENSATION_TYPES,
  CompensationType,
  EXPERIENCE_LEVELS,
  ExperienceLevel,
  PARTICIPATION_ROLE_LABELS,
  PROJECT_CATEGORIES,
  PROJECT_PARTICIPATION_ROLES,
  PROJECT_VISIBILITIES,
  ProjectParticipationRole,
  ProjectVisibility,
  WORK_MODES,
  WorkMode,
} from '@vyonex/shared-types';
import { createProjectSchema } from '@vyonex/validation';
import { VIndiaLocationPicker } from '../components/VIndiaPickers';
import { VButton, VCard, VHeader, VInput } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

interface CreateProjectScreenProps {
  onBack: () => void;
  onCreated: (projectId: string) => void;
}

export const CreateProjectScreen: React.FC<CreateProjectScreenProps> = ({
  onBack,
  onCreated,
}) => {
  const { theme } = useTheme();
  const [categories, setCategories] = useState<string[]>([...PROJECT_CATEGORIES]);
  const [title, setTitle] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [detailedDescription, setDetailedDescription] = useState('');
  const [category, setCategory] = useState<string>(PROJECT_CATEGORIES[0]);
  const [industry, setIndustry] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [state, setState] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [workMode, setWorkMode] = useState<WorkMode>('REMOTE');
  const [compensationType, setCompensationType] = useState<CompensationType>('FIXED_BUDGET');
  const [minBudget, setMinBudget] = useState('');
  const [maxBudget, setMaxBudget] = useState('');
  const [expectedDuration, setExpectedDuration] = useState('3 months');
  const [collaboratorsNeeded, setCollaboratorsNeeded] = useState('2');
  const [requiredRoles, setRequiredRoles] = useState<ProjectParticipationRole[]>(['DEVELOPER']);
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>('INTERMEDIATE');
  const [visibility, setVisibility] = useState<ProjectVisibility>('PUBLIC');
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [commissionRequiredForAcceptance, setCommissionRequiredForAcceptance] = useState(true);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await userApi.projects.getConfig();
        if (res.data.categories.length > 0) {
          setCategories(res.data.categories);
          setCategory(res.data.categories[0]);
        }
      } catch {
        // Fallback to default categories
      }
    })();
  }, []);

  const toggleRole = (role: ProjectParticipationRole) => {
    setRequiredRoles((prev) =>
      prev.includes(role)
        ? prev.length > 1
          ? prev.filter((r) => r !== role)
          : prev
        : [...prev, role],
    );
  };

  const handleSubmit = async (status: 'DRAFT' | 'PUBLISHED') => {
    setError(null);
    const parsed = createProjectSchema.safeParse({
      title,
      shortDescription,
      detailedDescription,
      category,
      industry: industry.trim() || undefined,
      requiredSkills: skillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      location: {
        city: city.trim() || undefined,
        district: district.trim() || undefined,
        state: state.trim() || undefined,
        country: 'India',
        pinCode: pinCode.trim() || undefined,
      },
      workMode,
      budgetRange: {
        min: minBudget ? Number(minBudget) : undefined,
        max: maxBudget ? Number(maxBudget) : undefined,
        currency: 'INR',
      },
      compensationType,
      expectedDuration,
      collaboratorsNeeded: Number(collaboratorsNeeded) || 1,
      requiredRoles,
      experienceLevel,
      visibility,
      status,
      allowMultipleApplicationsPerUser: allowMultiple,
      commissionRequiredForAcceptance,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please review project fields');
      return;
    }

    setSaving(true);
    try {
      const res = await userApi.projects.create(parsed.data);
      onCreated(res.data.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create project');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <VHeader
          title="Post Business Project"
          subtitle="Publish to the marketplace or save as draft"
          onBack={onBack}
        />

        <VCard style={{ gap: 12 }}>
          <VInput label="Project Title" value={title} onChangeText={setTitle} placeholder="e.g. AI Supply Chain MVP" />
          <VInput
            label="Short Summary"
            value={shortDescription}
            onChangeText={setShortDescription}
            placeholder="Concise 1-2 line pitch for project cards..."
          />
          <VInput
            label="Detailed Description & Scope"
            value={detailedDescription}
            onChangeText={setDetailedDescription}
            placeholder="Outline goals, deliverables, business model, and collaboration expectations..."
            multiline
          />

          <Text style={[styles.label, { color: theme.textPrimary }]}>Category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {categories.map((cat) => (
              <TouchableOpacity
                key={cat}
                onPress={() => setCategory(cat)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: category === cat ? theme.secondary : theme.background,
                    borderColor: category === cat ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: category === cat ? '#FFF' : theme.textSecondary }}>
                  {cat}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <VInput label="Industry" value={industry} onChangeText={setIndustry} placeholder="e.g. SaaS, FinTech, Retail" />
          <VInput
            label="Required Skills (comma-separated)"
            value={skillsText}
            onChangeText={setSkillsText}
            placeholder="TypeScript, React Native, Node.js, UI Design"
          />

          <Text style={[styles.label, { color: theme.textPrimary }]}>
            Required Roles (Project Participation)
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12, lineHeight: 16 }}>
            Select collaborator roles needed inside this project. These are separate from account-level professional roles.
          </Text>
          <View style={styles.wrapRow}>
            {PROJECT_PARTICIPATION_ROLES.map((role) => {
              const active = requiredRoles.includes(role);
              return (
                <TouchableOpacity
                  key={role}
                  onPress={() => toggleRole(role)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.primary : theme.background,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11, color: active ? '#FFF' : theme.textSecondary }}>
                    {PARTICIPATION_ROLE_LABELS[role]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.label, { color: theme.textPrimary }]}>Work Mode</Text>
          <View style={styles.wrapRow}>
            {WORK_MODES.map((wm) => (
              <TouchableOpacity
                key={wm}
                onPress={() => setWorkMode(wm)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: workMode === wm ? theme.secondary : theme.background,
                    borderColor: workMode === wm ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: workMode === wm ? '#FFF' : theme.textSecondary }}>
                  {wm}
                </Text>
              </TouchableOpacity>
            ))}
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

          <Text style={[styles.label, { color: theme.textPrimary }]}>Compensation Type</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {COMPENSATION_TYPES.map((ct) => (
              <TouchableOpacity
                key={ct}
                onPress={() => setCompensationType(ct)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: compensationType === ct ? theme.accent : theme.background,
                    borderColor: compensationType === ct ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: compensationType === ct ? '#FFF' : theme.textSecondary }}>
                  {COMPENSATION_LABELS[ct]}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <VInput label="Min Budget (INR)" value={minBudget} onChangeText={setMinBudget} keyboardType="numeric" />
            </View>
            <View style={{ flex: 1 }}>
              <VInput label="Max Budget (INR)" value={maxBudget} onChangeText={setMaxBudget} keyboardType="numeric" />
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <VInput label="Expected Duration" value={expectedDuration} onChangeText={setExpectedDuration} />
            </View>
            <View style={{ flex: 1 }}>
              <VInput label="Collaborators Needed" value={collaboratorsNeeded} onChangeText={setCollaboratorsNeeded} keyboardType="numeric" />
            </View>
          </View>

          <Text style={[styles.label, { color: theme.textPrimary }]}>Experience & Visibility</Text>
          <View style={styles.wrapRow}>
            {EXPERIENCE_LEVELS.map((lvl) => (
              <TouchableOpacity
                key={lvl}
                onPress={() => setExperienceLevel(lvl)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: experienceLevel === lvl ? theme.secondary : theme.background,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: experienceLevel === lvl ? '#FFF' : theme.textSecondary }}>
                  {lvl}
                </Text>
              </TouchableOpacity>
            ))}
            {PROJECT_VISIBILITIES.map((vis) => (
              <TouchableOpacity
                key={vis}
                onPress={() => setVisibility(vis)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: visibility === vis ? theme.primary : theme.background,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: visibility === vis ? '#FFF' : theme.textSecondary }}>
                  {vis}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.switchRow}>
            <Text style={{ color: theme.textPrimary, fontSize: 13 }}>
              Allow multiple role applications per user
            </Text>
            <Switch value={allowMultiple} onValueChange={setAllowMultiple} />
          </View>

          <View style={styles.switchRow}>
            <Text style={{ color: theme.textPrimary, fontSize: 13, flex: 1, paddingRight: 8 }}>
              Require 5% FIC VYONEX Commission Agreement before proposal acceptance
            </Text>
            <Switch
              value={commissionRequiredForAcceptance}
              onValueChange={setCommissionRequiredForAcceptance}
            />
          </View>
          <Text style={{ color: theme.textMuted, fontSize: 11 }}>
            Commission applies only to verified project milestone payments processed through approved payment flows (e.g., ₹1,00,000 → ₹5,000 commission · ₹95,000 owner share).
          </Text>

          {error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <VButton
              title="Save Draft"
              variant="outline"
              loading={saving}
              onPress={() => void handleSubmit('DRAFT')}
              style={{ flex: 1 }}
            />
            <VButton
              title="Publish Project"
              loading={saving}
              onPress={() => void handleSubmit('PUBLISHED')}
              style={{ flex: 1 }}
            />
          </View>
        </VCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  label: { fontSize: 13, fontWeight: '600' },
  chips: { gap: 8 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
