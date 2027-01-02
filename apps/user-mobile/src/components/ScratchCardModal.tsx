import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { UserScratchCardItem } from '@vyonex/shared-types';
import { VBadge, VButton, VCard, useVToast } from './ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

interface ScratchCardModalProps {
  card: UserScratchCardItem | null;
  onClose: () => void;
  onRevealed: (updated: UserScratchCardItem) => void;
}

export const ScratchCardModal: React.FC<ScratchCardModalProps> = ({
  card,
  onClose,
  onRevealed,
}) => {
  const { theme } = useTheme();
  const { showToast } = useVToast();
  const [revealing, setRevealing] = useState(false);
  const [revealedCard, setRevealedCard] = useState<UserScratchCardItem | null>(null);
  const [scratchProgress, setScratchProgress] = useState(0);
  const foilOpacity = useRef(new Animated.Value(1)).current;
  const revealedRef = useRef(false);

  useEffect(() => {
    setRevealedCard(card?.status === 'REVEALED' ? card : null);
    setScratchProgress(card?.status === 'REVEALED' ? 100 : 0);
    foilOpacity.setValue(card?.status === 'REVEALED' ? 0 : 1);
    revealedRef.current = card?.status === 'REVEALED';
    setRevealing(false);
  }, [card?.id, card?.status, foilOpacity]);

  const triggerReveal = async () => {
    if (!card || revealing || revealedRef.current) return;
    revealedRef.current = true;
    setRevealing(true);
    try {
      const res = await userApi.rewards.revealScratchCard(card.id);
      setRevealedCard(res.data);
      Animated.timing(foilOpacity, {
        toValue: 0,
        duration: 420,
        useNativeDriver: true,
      }).start();
      onRevealed(res.data);
      if ((res.data.awardedPoints ?? 0) > 0) {
        showToast(
          'Points Won!',
          `+${res.data.awardedPoints} pts credited to your wallet.`,
          'success',
        );
      }
    } catch (err) {
      revealedRef.current = false;
      setScratchProgress(0);
      showToast(
        'Scratch Failed',
        err instanceof Error ? err.message : 'Unable to reveal scratch card',
        'error',
      );
    } finally {
      setRevealing(false);
    }
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !revealedRef.current,
      onMoveShouldSetPanResponder: () => !revealedRef.current,
      onPanResponderMove: (_evt, gesture) => {
        if (revealedRef.current) return;
        const dist = Math.abs(gesture.dx) + Math.abs(gesture.dy);
        setScratchProgress((prev) => {
          const next = Math.min(100, prev + Math.max(4, Math.round(dist / 22)));
          if (next >= 65 && !revealedRef.current) {
            void triggerReveal();
          }
          return next;
        });
      },
    }),
  ).current;

  if (!card) return null;
  const active = revealedCard ?? card;
  const isRevealed = active.status === 'REVEALED';

  return (
    <Modal
      visible={Boolean(card)}
      transparent
      animationType={Platform.OS === 'web' ? 'none' : 'fade'}
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <VCard style={styles.cardWrap}>
          <View style={styles.topHeader}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: theme.textPrimary }]}>
                {active.campaignTitle}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textMuted }}>
                {active.grantedReason}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color={theme.textPrimary} />
            </TouchableOpacity>
          </View>

          <View style={[styles.scratchSurface, { borderColor: theme.border }]} {...panResponder.panHandlers}>
            {/* Under-layer Reveal Result */}
            <LinearGradient
              colors={
                active.awardedPrizeType === 'BETTER_LUCK'
                  ? ['#1E293B', '#334155']
                  : ['#0F172A', '#1D4ED8', '#7C3AED']
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.prizeCanvas}
            >
              <Ionicons
                name={
                  active.awardedPrizeType === 'POINTS'
                    ? 'trophy'
                    : active.awardedPrizeType === 'COUPON'
                    ? 'pricetag'
                    : 'sparkles-outline'
                }
                size={44}
                color="#FBBF24"
              />
              <Text style={styles.prizeHeadline}>
                {isRevealed ? active.awardedLabel ?? 'Reward Unlocked' : 'Scratching...'}
              </Text>
              {isRevealed && (active.awardedPoints ?? 0) > 0 && (
                <VBadge label={`+${active.awardedPoints} Reward Points`} tone="success" />
              )}
              {isRevealed && active.awardedCouponCode && (
                <View style={styles.couponBox}>
                  <Text style={styles.couponCode}>{active.awardedCouponCode}</Text>
                </View>
              )}
            </LinearGradient>

            {/* Foil Layer */}
            {!isRevealed && (
              <Animated.View style={[styles.foilLayer, { opacity: foilOpacity }]}>
                <LinearGradient
                  colors={['#F59E0B', '#EC4899', '#6366F1']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.foilGradient}
                >
                  {revealing ? (
                    <ActivityIndicator color="#FFFFFF" size="large" />
                  ) : (
                    <>
                      <Ionicons name="sparkles" size={38} color="#FFFFFF" />
                      <Text style={styles.foilTitle}>Swipe Here to Scratch</Text>
                      <Text style={styles.foilSub}>
                        {scratchProgress > 0
                          ? `Revealing ${scratchProgress}%...`
                          : 'Drag across the card or tap Reveal below'}
                      </Text>
                    </>
                  )}
                </LinearGradient>
              </Animated.View>
            )}
          </View>

          {!isRevealed ? (
            <VButton
              title="Tap to Scratch & Reveal"
              loading={revealing}
              onPress={() => void triggerReveal()}
              leftIcon={<Ionicons name="gift-outline" size={16} color="#FFFFFF" />}
            />
          ) : (
            <VButton title="Done" onPress={onClose} />
          )}
        </VCard>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.72)',
    justifyContent: 'center',
    padding: 20,
  },
  cardWrap: { gap: 14, width: '100%' },
  topHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 17, fontWeight: '800' },
  scratchSurface: {
    height: 220,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  prizeCanvas: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 16,
  },
  prizeHeadline: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  couponBox: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
  couponCode: { color: '#FDE68A', fontSize: 16, fontWeight: '800', letterSpacing: 1.5 },
  foilLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  foilGradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 16,
  },
  foilTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: '800' },
  foilSub: { color: '#F8FAFC', fontSize: 12, textAlign: 'center' },
});
