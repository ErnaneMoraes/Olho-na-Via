import { FontAwesome6 } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PrimaryButton, SecondaryButton } from '../../components/common/Buttons';
import { useAppSettings } from '../context/AppSettingsContext';
import {
  fetchUserGamificationProfile,
  shareAppContent,
} from '../services/gamificationService';
import { hapticSelection } from '../utils/haptics';
import { useModalScaleIn } from '../utils/motion';
import { mapUnlockedBadgesToEmojis } from '../utils/shareCardGenerator';
import { WeeklyRecapVideoModal } from './WeeklyRecapVideoModal';

export function WeeklyRecapModal({ visible, recap, session, cityName = null, onClose }) {
  const isWeb = Platform.OS === 'web';
  const { animatedCardStyle } = useModalScaleIn(visible);
  const { colors, radiusCard, radiusInput, borderWidth, cardShadow, typography } =
    useAppSettings();
  const [shareMsg, setShareMsg] = useState('');
  const [gamificationProfile, setGamificationProfile] = useState(null);
  const [videoModalVisible, setVideoModalVisible] = useState(false);

  useEffect(() => {
    if (!visible || !session?.userId || session?.isDemo) {
      setGamificationProfile(null);
      return;
    }
    let active = true;
    fetchUserGamificationProfile(session.userId)
      .then((prof) => {
        if (active) setGamificationProfile(prof || null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [visible, session?.userId, session?.isDemo]);

  if (!recap) return null;

  const handleShare = async () => {
    hapticSelection();
    const rankStr = recap.rank ? `#${recap.rank} no Ranking Semanal` : 'participante da semana';
    const text =
      `📊 Minha Retrospectiva no Olho na Via (${recap.rangeLabel})!\n` +
      `Fiquei em ${rankStr} com ${recap.totalPoints} pontos (${recap.reportsCount} relatos, ${recap.verificationsCount} verificações, ${recap.commentsCount} comentários).`;
    try {
      const levelLabel = gamificationProfile?.levelInfo
        ? `🛡️ Nível ${gamificationProfile.levelInfo.level} • ${gamificationProfile.levelInfo.name}`
        : '';
      const medalIcons = mapUnlockedBadgesToEmojis(gamificationProfile?.badges);
      const res = await shareAppContent({
        title: 'Retrospectiva Semanal — Olho na Via',
        message: text,
        fileName: 'olho-na-via-retrospectiva.png',
        cardData: {
          crownSymbol: recap.rank === 1 ? '👑' : '🏆',
          badgeText: recap.rank ? `Top #${recap.rank} da Semana` : 'Retrospectiva Semanal',
          titleName: recap.displayName || session?.nickname || 'Minha Semana',
          subtitle: `Retrospectiva • ${recap.rangeLabel}`,
          metrics: [
            { value: String(recap.totalPoints || 0), label: 'Pontos' },
            { value: String(recap.reportsCount || 0), label: 'Relatos' },
            { value: String(recap.verificationsCount || 0), label: 'Verificações' },
          ],
          levelLabel,
          medalIcons,
          footerLine: 'Olho na Via • Colabore você também!',
        },
      });
      if (res?.method === 'image-download') {
        setShareMsg('Imagem do pódio salva! Pronta para compartilhar.');
        setTimeout(() => setShareMsg(''), 3000);
      } else if (res?.method === 'clipboard') {
        setShareMsg('Retrospectiva copiada para compartilhar!');
        setTimeout(() => setShareMsg(''), 2500);
      }
    } catch {
      // Cancelado
    }
  };

  return (
    <>
      <Modal
        visible={visible && !videoModalVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={onClose}
      >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Fechar retrospectiva"
        />

        <Animated.View
          style={[
            styles.card,
            cardShadow,
            animatedCardStyle,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusCard,
              maxHeight: isWeb ? '88dvh' : '88%',
            },
          ]}
        >
          <View style={styles.heroIcon}>
            <FontAwesome6 name="calendar-check" size={24} color="#FFFFFF" />
          </View>

          <Text style={[styles.title, { color: colors.text }]}>
            Retrospectiva da Semana
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Período: {recap.rangeLabel}
          </Text>

          <View
            style={[
              styles.highlightBox,
              {
                backgroundColor: colors.accentSoft,
                borderColor: colors.primary,
                borderRadius: radiusInput,
              },
            ]}
          >
            <Text style={[styles.rankText, { color: colors.primary, fontVariant: typography.fontVariant }]}>
              {recap.rank ? `#${recap.rank} Colocado` : 'Sem pontuação'}
            </Text>
            <Text style={[styles.pointsText, { color: colors.text, fontVariant: typography.fontVariant }]}>
              {recap.totalPoints} pontos acumulados na semana
            </Text>
          </View>

          <View style={styles.breakdownRow}>
            <View style={[styles.metricBox, { backgroundColor: colors.surfaceMuted, borderRadius: radiusInput }]}>
              <Text style={[styles.metricVal, { color: colors.text }]}>{recap.reportsCount}</Text>
              <Text style={[styles.metricLbl, { color: colors.textSecondary }]}>Relatos</Text>
            </View>
            <View style={[styles.metricBox, { backgroundColor: colors.surfaceMuted, borderRadius: radiusInput }]}>
              <Text style={[styles.metricVal, { color: colors.text }]}>{recap.verificationsCount}</Text>
              <Text style={[styles.metricLbl, { color: colors.textSecondary }]}>Verificações</Text>
            </View>
            <View style={[styles.metricBox, { backgroundColor: colors.surfaceMuted, borderRadius: radiusInput }]}>
              <Text style={[styles.metricVal, { color: colors.text }]}>{recap.commentsCount}</Text>
              <Text style={[styles.metricLbl, { color: colors.textSecondary }]}>Comentários</Text>
            </View>
          </View>

          {shareMsg ? (
            <Text style={[styles.shareToast, { color: colors.success }]}>{shareMsg}</Text>
          ) : null}

          <View style={styles.actions}>
            {!session?.isDemo && session?.userId ? (
              <SecondaryButton
                label="Ver Vídeo da Semana (9:16)"
                icon="film"
                onPress={() => {
                  hapticSelection();
                  setVideoModalVisible(true);
                }}
              />
            ) : null}
            {recap.totalPoints > 0 ? (
              <SecondaryButton
                label="Compartilhar Resultado"
                icon="share-nodes"
                onPress={handleShare}
              />
            ) : null}
            <PrimaryButton label="Começar Nova Semana" icon="check" onPress={onClose} />
          </View>
        </Animated.View>
      </View>
    </Modal>

    <WeeklyRecapVideoModal
      visible={videoModalVisible}
      userId={session?.userId}
      initialPeriod="previous"
      fallbackRecap={recap}
      displayName={recap?.displayName || session?.nickname || 'Cidadão'}
      cityName={cityName}
      onClose={() => setVideoModalVisible(false)}
    />
  </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  heroIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#1A73E8',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  highlightBox: {
    width: '100%',
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    gap: 2,
    marginTop: 4,
  },
  rankText: {
    fontSize: 20,
    fontWeight: '800',
  },
  pointsText: {
    fontSize: 13,
    fontWeight: '700',
  },
  breakdownRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 8,
  },
  metricBox: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 2,
  },
  metricVal: {
    fontSize: 16,
    fontWeight: '800',
  },
  metricLbl: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  shareToast: {
    fontSize: 12.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    gap: 8,
    marginTop: 6,
  },
});

export default WeeklyRecapModal;
