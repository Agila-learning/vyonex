import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VBadge, VCard, VEmptyState } from '../components/ui';
import { useTheme } from '../context/ThemeContext';

interface ModulePlaceholderScreenProps {
  title: string;
  milestone: string;
  icon: keyof typeof Ionicons.glyphMap;
  description: string;
  features: string[];
}

export const ModulePlaceholderScreen: React.FC<ModulePlaceholderScreenProps> = ({
  title,
  milestone,
  icon,
  description,
  features,
}) => {
  const { theme } = useTheme();
  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>{title}</Text>
          <VBadge label={milestone} tone="violet" />
        </View>

        <VEmptyState icon={icon} title={`${title} (${milestone})`} description={description} />

        <VCard style={{ gap: 10 }}>
          <Text style={[styles.subTitle, { color: theme.textPrimary }]}>Upcoming Capabilities</Text>
          {features.map((feat) => (
            <View key={feat} style={styles.itemRow}>
              <View style={[styles.dot, { backgroundColor: theme.secondary }]} />
              <Text style={[styles.itemText, { color: theme.textSecondary }]}>{feat}</Text>
            </View>
          ))}
        </VCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 22, fontWeight: '800' },
  subTitle: { fontSize: 15, fontWeight: '700' },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  itemText: { fontSize: 13, flex: 1 },
});
