import React from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GRADIENTS, VYONEX_BRAND } from '@vyonex/design-tokens';
import { AnimatedConceptArtwork } from '../components/AnimatedConceptArtwork';

const BRAND_LOGO = require('../../assets/brand-logo.png');

export const SplashScreen: React.FC = () => {
  return (
    <LinearGradient colors={[...GRADIENTS.brandHero]} style={styles.container}>
      <View style={styles.logoBox}>
        <Image source={BRAND_LOGO} resizeMode="contain" style={styles.logoImage} accessibilityLabel="FIC VYONEX Logo" />
      </View>
      <Text style={styles.title}>{VYONEX_BRAND.name}</Text>
      <Text style={styles.tagline}>{VYONEX_BRAND.tagline}</Text>
      <View style={{ width: '100%', maxWidth: 360, marginTop: 18 }}>
        <AnimatedConceptArtwork compact darkSurface />
      </View>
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
    width: 96,
    height: 96,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    marginBottom: 18,
  },
  logoImage: {
    width: '100%',
    height: '100%',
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
