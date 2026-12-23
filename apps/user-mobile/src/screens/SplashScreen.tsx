import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GRADIENTS, VYONEX_BRAND } from '@vyonex/design-tokens';

export const SplashScreen: React.FC = () => {
  return (
    <LinearGradient colors={[...GRADIENTS.brandHero]} style={styles.container}>
      <View style={styles.logoBox}>
        <Text style={styles.logoText}>V</Text>
      </View>
      <Text style={styles.title}>{VYONEX_BRAND.name}</Text>
      <Text style={styles.tagline}>{VYONEX_BRAND.tagline}</Text>
      <ActivityIndicator color="#35C9D0" size="large" style={styles.spinner} />
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  logoBox: {
    width: 72,
    height: 72,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  logoText: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '800',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 2,
  },
  tagline: {
    color: '#CBD5E1',
    fontSize: 14,
    marginTop: 6,
  },
  spinner: {
    marginTop: 32,
  },
});
