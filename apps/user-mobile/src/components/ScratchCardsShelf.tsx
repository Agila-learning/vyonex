import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { UserScratchCardItem } from '@vyonex/shared-types';
import { ScratchCardModal } from './ScratchCardModal';
import { VBadge, VCard } from './ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

interface ScratchCardsShelfProps {
  focusCardId?: string;
  onRevealed?: () => void;
}

export const ScratchCardsShelf: React.FC<ScratchCardsShelfProps> = ({
  focusCardId,
  onRevealed,
}) => {
  const { theme } = useTheme();
  const [cards, setCards] = useState<UserScratchCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCard, setActiveCard] = useState<UserScratchCardItem | null>(null);
  const handledFocusIdRef = React.useRef<string | null>(null);

  const loadCards = useCallback(async () => {
    try {
      const res = await userApi.rewards.listScratchCards();
      const loaded = res.data ?? [];
      setCards(loaded);
      if (focusCardId && handledFocusIdRef.current !== focusCardId) {
        handledFocusIdRef.current = focusCardId;
        const owned = loaded.find(
          (c) => c.id === focusCardId && c.status !== 'EXPIRED',
        );
        if (owned) {
          setActiveCard(owned);
        }
      }
    } catch {
      // Non-blocking shelf
    } finally {
      setLoading(false);
    }
  }, [focusCardId]);

  useEffect(() => {
    void loadCards();
  }, [loadCards]);

  const unscratchedCount = cards.filter((c) => c.status === 'UNSCRATCHED').length;

  return (
    <VCard style={{ gap: 10 }}>
      <View style={styles.headerRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="sparkles" size={18} color="#F59E0B" />
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            Scratch &amp; Win Cards
          </Text>
        </View>
        {unscratchedCount > 0 ? (
          <VBadge label={`${unscratchedCount} Ready`} tone="warning" />
        ) : (
          <VBadge label={`${cards.length} Total`} tone="blue" />
        )}
      </View>

      {loading ? (
        <ActivityIndicator color={theme.secondary} style={{ paddingVertical: 12 }} />
      ) : cards.length === 0 ? (
        <Text style={{ color: theme.textMuted, fontSize: 12 }}>
          Earn milestone scratch cards as you publish reels, verify your profile, and refer partners.
        </Text>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.row}
        >
          {cards.map((card) => {
            const isReady = card.status === 'UNSCRATCHED';
            const isExpired = card.status === 'EXPIRED';
            return (
              <TouchableOpacity
                key={card.id}
                disabled={isExpired}
                onPress={() => setActiveCard(card)}
                activeOpacity={0.85}
                style={[styles.cardTile, { opacity: isExpired ? 0.55 : 1 }]}
              >
                <LinearGradient
                  colors={
                    isReady
                      ? ['#F59E0B', '#EC4899', '#7C3AED']
                      : ['#1E293B', '#334155']
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.tileGradient}
                >
                  <Ionicons
                    name={isReady ? 'gift' : (card.awardedPoints ?? 0) > 0 ? 'trophy' : 'ticket-outline'}
                    size={26}
                    color="#FFFFFF"
                  />
                  <Text style={styles.tileTitle} numberOfLines={2}>
                    {card.campaignTitle}
                  </Text>
                  <Text style={styles.tileStatus} numberOfLines={1}>
                    {isReady
                      ? 'Tap to Scratch!'
                      : isExpired
                      ? 'Expired'
                      : card.awardedLabel ?? 'Revealed'}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      <ScratchCardModal
        card={activeCard}
        onClose={() => setActiveCard(null)}
        onRevealed={(updated) => {
          setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
          setActiveCard(updated);
          onRevealed?.();
        }}
      />
    </VCard>
  );
};

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 15, fontWeight: '800' },
  row: { gap: 10, paddingVertical: 4 },
  cardTile: {
    width: 146,
    height: 122,
    borderRadius: 14,
    overflow: 'hidden',
  },
  tileGradient: {
    flex: 1,
    padding: 12,
    justifyContent: 'space-between',
  },
  tileTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  tileStatus: { color: '#FDE68A', fontSize: 11, fontWeight: '700' },
});
