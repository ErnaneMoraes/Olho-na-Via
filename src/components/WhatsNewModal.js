import { FontAwesome6 } from '@expo/vector-icons';
import React from 'react';
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { PrimaryButton, SecondaryButton } from '../../components/common/Buttons';
import { APP_VERSION } from '../constants/appVersion';
import { useAppSettings } from '../context/AppSettingsContext';
import { useModalScaleIn } from '../utils/motion';

export const WHATS_NEW_VERSION = APP_VERSION;
export const WHATS_NEW_LATEST_KEY = `@olho_na_via_whats_new_v${String(APP_VERSION).replace(/\./g, '_')}`;
export const WHATS_NEW_V1_9_11_KEY = WHATS_NEW_LATEST_KEY;

const RELEASE_HIGHLIGHTS = [
  {
    icon: 'award',
    tone: 'primary',
    title: 'Patentes e Medalhas (Conquistas)',
    desc: 'Evolua do zero de Observador a Lenda Urbana e desbloqueie medalhas em Configurações → Conquistas.',
  },
  {
    icon: 'fire',
    tone: 'danger',
    title: 'Ofensiva Diária no Sino',
    desc: 'Contribua em dias seguidos e acompanhe seu progresso pelas notificações com o ícone de fogo.',
  },
  {
    icon: 'hand-point-up',
    tone: 'success',
    title: 'Confirmação em 1 Toque e Tags',
    desc: 'Confirme que o problema continua na via sem foto e classifique tipo e gravidade ao registrar.',
  },
  {
    icon: 'share-nodes',
    tone: 'primary',
    title: 'Compartilhar e Zoom por Pinça',
    desc: 'Compartilhe relatos e conquistas no WhatsApp e amplie fotos usando a pinça com dois dedos.',
  },
];

export function WhatsNewModal({
  visible,
  onViewRanking,
  onViewAchievements,
  onDismiss,
}) {
  const isWeb = Platform.OS === 'web';
  const {
    colors,
    isDark,
    radiusCard,
    radiusInput,
    borderWidth,
    cardShadow,
    appSoundsEnabled,
    setAppSoundsEnabled,
  } = useAppSettings();
  const { animatedCardStyle } = useModalScaleIn(visible);

  const goldBg = isDark ? 'rgba(217, 119, 6, 0.22)' : '#FFFBEB';
  const goldBorder = isDark ? 'rgba(251, 191, 36, 0.5)' : '#F59E0B';
  const goldAccent = isDark ? '#FBBF24' : '#D97706';

  const getToneColor = (tone) => {
    if (tone === 'danger') return colors.danger;
    if (tone === 'success') return colors.success;
    if (tone === 'gold') return goldAccent;
    return colors.primary;
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onDismiss}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss} />

        <Animated.View
          style={[
            styles.card,
            cardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusCard,
              maxHeight: isWeb ? '86dvh' : '85%',
            },
            animatedCardStyle,
          ]}
        >
          <View
            style={[
              styles.heroTrophyCircle,
              { backgroundColor: goldBg, borderColor: goldBorder },
            ]}
          >
            <FontAwesome6 name="star" size={26} color={goldAccent} />
          </View>

          <View
            style={[
              styles.versionPill,
              { backgroundColor: goldBg, borderColor: goldBorder },
            ]}
          >
            <Text style={[styles.versionPillText, { color: goldAccent }]}>
              Novidades na v{APP_VERSION}
            </Text>
          </View>

          <Text style={[styles.title, { color: colors.text }]}>
            Evolução, Conquistas e Mais Agilidade!
          </Text>

          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.highlightsList}>
              {/* 1º item: Sons Épicos do Aplicativo com opção direta para ativar/desativar */}
              <View
                style={[
                  styles.ruleCard,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: goldBorder,
                    borderRadius: radiusInput,
                  },
                ]}
              >
                <View style={styles.soundSwitchRow}>
                  <View style={styles.soundSwitchInfo}>
                    <View style={styles.itemHeaderRow}>
                      <FontAwesome6 name="volume-high" size={13} color={goldAccent} />
                      <Text style={[styles.pointsBadge, { color: goldAccent }]}>
                        Sons Épicos do Aplicativo
                      </Text>
                    </View>
                    <Text style={[styles.highlightText, { color: colors.text }]}>
                      Efeitos sonoros em relatos, conquistas, notificações, ranking e câmera.
                    </Text>
                  </View>
                  <Switch
                    value={appSoundsEnabled}
                    onValueChange={setAppSoundsEnabled}
                    trackColor={{ false: colors.border, true: colors.primary }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </View>

              {RELEASE_HIGHLIGHTS.map((item) => {
                const toneColor = getToneColor(item.tone);
                return (
                  <View
                    key={item.title}
                    style={[
                      styles.ruleCard,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        borderRadius: radiusInput,
                      },
                    ]}
                  >
                    <View style={styles.itemHeaderRow}>
                      <FontAwesome6 name={item.icon} size={13} color={toneColor} />
                      <Text style={[styles.pointsBadge, { color: toneColor }]}>
                        {item.title}
                      </Text>
                    </View>
                    <Text style={[styles.highlightText, { color: colors.text }]}>
                      {item.desc}
                    </Text>
                  </View>
                );
              })}
            </View>
          </ScrollView>

          <View style={styles.actionsColumn}>
            <PrimaryButton
              label={onViewAchievements ? 'Ver Minhas Conquistas' : 'Ver Ranking Agora'}
              icon={onViewAchievements ? 'award' : 'trophy'}
              onPress={onViewAchievements || onViewRanking}
            />
            <SecondaryButton
              label="Entendi"
              icon="check"
              onPress={onDismiss}
            />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    paddingHorizontal: 18,
    paddingVertical: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 440,
    padding: 22,
    alignItems: 'center',
    gap: 12,
  },
  heroTrophyCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  versionPill: {
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  versionPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  scrollArea: {
    width: '100%',
    flexShrink: 1,
  },
  scrollContent: {
    gap: 10,
    paddingVertical: 2,
  },
  introText: {
    fontSize: 13.5,
    lineHeight: 19.5,
    textAlign: 'center',
  },
  highlightsList: {
    width: '100%',
    gap: 9,
    marginTop: 2,
  },
  ruleCard: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  itemHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  soundSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  soundSwitchInfo: {
    flex: 1,
    gap: 4,
  },
  pointsBadge: {
    fontSize: 14,
    fontWeight: '800',
  },
  highlightText: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '500',
  },
  footnote: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  actionsColumn: {
    width: '100%',
    gap: 10,
    marginTop: 6,
  },
});

export default WhatsNewModal;
