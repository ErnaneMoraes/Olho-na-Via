import { FontAwesome6 } from '@expo/vector-icons';
import React from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton, SecondaryButton } from '../../components/common/Buttons';
import { useAppSettings } from '../context/AppSettingsContext';

export const WHATS_NEW_V1_9_7_KEY = '@olho_na_via_whats_new_v1_9_7';

export function WhatsNewModal({ visible, onViewRanking, onDismiss }) {
  const isWeb = Platform.OS === 'web';
  const { colors, isDark, radiusCard, radiusInput, borderWidth, cardShadow } = useAppSettings();

  const goldBg = isDark ? 'rgba(217, 119, 6, 0.22)' : '#FFFBEB';
  const goldBorder = isDark ? 'rgba(251, 191, 36, 0.5)' : '#F59E0B';
  const goldAccent = isDark ? '#FBBF24' : '#D97706';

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

        <View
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
          ]}
        >
          <View
            style={[
              styles.heroTrophyCircle,
              { backgroundColor: goldBg, borderColor: goldBorder },
            ]}
          >
            <FontAwesome6 name="trophy" size={28} color={goldAccent} />
          </View>

          <View
            style={[
              styles.versionPill,
              { backgroundColor: goldBg, borderColor: goldBorder },
            ]}
          >
            <Text style={[styles.versionPillText, { color: goldAccent }]}>
              Novidade na v1.9.7
            </Text>
          </View>

          <Text style={[styles.title, { color: colors.text }]}>
            Novo: Ranking Semanal!
          </Text>

          <View style={styles.highlightsList}>
            <View
              style={[
                styles.ruleCard,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderRadius: radiusInput,
                },
              ]}
            >
              <Text style={[styles.pointsBadge, { color: colors.danger }]}>+3 pontos</Text>
              <Text style={[styles.highlightText, { color: colors.text }]}>
                Novo registro de ocorrência publicado na via
              </Text>
            </View>

            <View
              style={[
                styles.ruleCard,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderRadius: radiusInput,
                },
              ]}
            >
              <Text style={[styles.pointsBadge, { color: colors.success }]}>+2 pontos</Text>
              <Text style={[styles.highlightText, { color: colors.text }]}>
                Verificação de status (confirmar em aberto ou marcar como resolvido)
              </Text>
            </View>

            <View
              style={[
                styles.ruleCard,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderRadius: radiusInput,
                },
              ]}
            >
              <Text style={[styles.pointsBadge, { color: colors.primary }]}>+1 ponto</Text>
              <Text style={[styles.highlightText, { color: colors.text }]}>
                Comentário útil em relato de outro usuário
              </Text>
            </View>
          </View>

          <Text style={[styles.footnote, { color: colors.textSecondary }]}>
            A pontuação é reiniciada automaticamente toda segunda-feira à 00h.
          </Text>

          <View style={styles.actionsColumn}>
            <PrimaryButton
              label="Ver Ranking Agora"
              icon="trophy"
              onPress={onViewRanking}
            />
            <SecondaryButton
              label="Entendi"
              icon="check"
              onPress={onDismiss}
            />
          </View>
        </View>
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
  highlightsList: {
    width: '100%',
    gap: 9,
    marginTop: 2,
  },
  ruleCard: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2,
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
