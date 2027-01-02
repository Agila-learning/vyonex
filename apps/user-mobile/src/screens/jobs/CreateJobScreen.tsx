import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  JOB_EMPLOYMENT_TYPES,
  JOB_EXPERIENCE_LEVELS,
  JOB_SALARY_PERIODS,
  JOB_WORK_MODES,
  JobEmploymentType,
  JobExperienceLevel,
  JobSalaryPeriod,
  JobWorkMode,
} from '@vyonex/shared-types';
import { createJobSchema } from '@vyonex/validation';
import { VButton, VCard, VHeader, VInput, useVToast } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { userApi } from '../../lib/api';

export const CreateJobScreen: React.FC<{
  onBack: () => void;
  onCreated: (jobId: string) => void;
}> = ({ onBack, onCreated }) => {
  const { theme } = useTheme();
  const { showToast } = useVToast();

  const [companyName, setCompanyName] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Technology');
  const [skillsText, setSkillsText] = useState('');
  const [workMode, setWorkMode] = useState<JobWorkMode>('HYBRID');
  const [employmentType, setEmploymentType] = useState<JobEmploymentType>('FULL_TIME');
  const [experienceLevel, setExperienceLevel] = useState<JobExperienceLevel>('MID');
  const [salaryMin, setSalaryMin] = useState('');
  const [salaryMax, setSalaryMax] = useState('');
  const [salaryPeriod, setSalaryPeriod] = useState<JobSalaryPeriod>('MONTHLY');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);
    const payload = {
      companyName: companyName.trim(),
      title: title.trim(),
      description: description.trim(),
      category: category.trim() || 'Technology',
      requiredSkills: skillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      workMode,
      employmentType,
      experienceLevel,
      salaryMin: salaryMin.trim() ? Number(salaryMin) : undefined,
      salaryMax: salaryMax.trim() ? Number(salaryMax) : undefined,
      salaryCurrency: 'INR',
      salaryPeriod,
      location:
        city.trim() || state.trim()
          ? { country: 'India', city: city.trim() || undefined, state: state.trim() || undefined }
          : undefined,
    };

    const parsed = createJobSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please review job details');
      return;
    }

    setSaving(true);
    try {
      const res = await userApi.jobs.create(parsed.data);
      showToast('Job posting published', 'success');
      onCreated(res.data.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create job posting');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.background }]}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <VHeader title="Post a Job Opening" onBack={onBack} />
        <VCard style={{ gap: 12 }}>
          <VInput label="Company / Hiring Brand *" value={companyName} onChangeText={setCompanyName} />
          <VInput label="Role Title *" value={title} onChangeText={setTitle} placeholder="e.g. Senior React Native Engineer" />
          <VInput label="Category" value={category} onChangeText={setCategory} />
          <VInput
            label="Job Description *"
            value={description}
            onChangeText={setDescription}
            multiline
            placeholder="Responsibilities, stack, growth expectations..."
          />
          <VInput
            label="Required Skills (comma-separated)"
            value={skillsText}
            onChangeText={setSkillsText}
            placeholder="TypeScript, Node.js, MongoDB"
          />

          <Text style={[styles.label, { color: theme.textSecondary }]}>Work Mode</Text>
          <View style={styles.chipWrap}>
            {JOB_WORK_MODES.map((m) => (
              <TouchableOpacity
                key={m}
                onPress={() => setWorkMode(m)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: workMode === m ? theme.secondary : theme.surfaceSubtle,
                    borderColor: workMode === m ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, color: workMode === m ? '#FFF' : theme.textSecondary }}>
                  {m}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.label, { color: theme.textSecondary }]}>Employment Type</Text>
          <View style={styles.chipWrap}>
            {JOB_EMPLOYMENT_TYPES.map((t) => (
              <TouchableOpacity
                key={t}
                onPress={() => setEmploymentType(t)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: employmentType === t ? theme.secondary : theme.surfaceSubtle,
                    borderColor: employmentType === t ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, color: employmentType === t ? '#FFF' : theme.textSecondary }}>
                  {t.replace(/_/g, ' ')}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.label, { color: theme.textSecondary }]}>Experience Level</Text>
          <View style={styles.chipWrap}>
            {JOB_EXPERIENCE_LEVELS.map((lvl) => (
              <TouchableOpacity
                key={lvl}
                onPress={() => setExperienceLevel(lvl)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: experienceLevel === lvl ? theme.accent : theme.surfaceSubtle,
                    borderColor: experienceLevel === lvl ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, color: experienceLevel === lvl ? '#FFF' : theme.textSecondary }}>
                  {lvl}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <VInput label="Min Salary (INR)" value={salaryMin} onChangeText={setSalaryMin} keyboardType="numeric" />
            </View>
            <View style={{ flex: 1 }}>
              <VInput label="Max Salary (INR)" value={salaryMax} onChangeText={setSalaryMax} keyboardType="numeric" />
            </View>
          </View>

          <View style={styles.chipWrap}>
            {JOB_SALARY_PERIODS.map((p) => (
              <TouchableOpacity
                key={p}
                onPress={() => setSalaryPeriod(p)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: salaryPeriod === p ? theme.primary : theme.surfaceSubtle,
                    borderColor: salaryPeriod === p ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, color: salaryPeriod === p ? '#FFF' : theme.textSecondary }}>
                  {p}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <VInput label="City" value={city} onChangeText={setCity} />
            </View>
            <View style={{ flex: 1 }}>
              <VInput label="State" value={state} onChangeText={setState} />
            </View>
          </View>

          {error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}
          <VButton title="Publish Job" loading={saving} onPress={() => void handleSubmit()} />
        </VCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  label: { fontSize: 12, fontWeight: '700' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
});
