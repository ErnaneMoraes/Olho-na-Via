import { FontAwesome6 } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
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

export function CitizenProfileModal({
  visible,
  session,
  onOpenWeeklyRecap,
  onClose,
}) {
  const isWeb = Platform.OS === 'web';
  const { animatedCardStyle } = useModalScaleIn(visible);
  const { colors, isDark, radiusCard, radiusInput, borderWidth, cardShadow, typography } =
    useAppSettings();

  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState(null);
  const [shareMsg, setShareMsg] = useState('');

  useEffect(() => {
    if (!visible) return undefined;
    let active = true;
    setLoading(true);
    setShareMsg('');
    fetchUserGamificationProfile(session?.isDemo ? null : session?.userId)
      .then((res) => {
        if (active) setProfile(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible, session?.userId, session?.isDemo]);

  const levelInfo = profile?.levelInfo;
  const stats = profile?.stats;
  const badges = profile?.badges || [];
  const unlockedBadges = badges.filter((b) => b.unlocked);

  const handleShareProfile = async () => {
    if (!profile || !levelInfo || !stats) return;
    hapticSelection();
    const msg =
      `🏆 Meu progresso no Olho na Via!\n` +
      `Patente: ${levelInfo.name} (Nível ${levelInfo.level}) • ${stats.lifetimePoints} pts\n` +
      `🔥 Ofensiva diária: ${stats.streakDays} ${stats.streakDays === 1 ? 'dia' : 'dias'}\n` +
      `🏅 Medalhas: ${profile.unlockedCount}/${badges.length} | ✅ Vias resolvidas: ${stats.fixedReports}`;
    try {
      const res = await shareAppContent({
        title: 'Meu Progresso — Olho na Via',
        message: msg,
        fileName: 'olho-na-via-conquistas.png',
        cardData: {
          crownSymbol: '🏅',
          badgeText: 'Minhas Conquistas',
          titleName: session?.nickname || 'Cidadão',
          subtitle: `${stats.fixedReports || 0} vias resolvidas • ${stats.totalReports || 0} relatos`,
          metrics: [
            { value: String(stats.lifetimePoints || 0), label: 'Pontos' },
            { value: `${profile.unlockedCount}/${badges.length}`, label: 'Medalhas' },
            { value: `${stats.streakDays || 0}d`, label: 'Ofensiva' },
          ],
          levelLabel: `🛡️ Nível ${levelInfo.level} • ${levelInfo.name}`,
          medalIcons: mapUnlockedBadgesToEmojis(badges),
          footerLine: 'Olho na Via • Colabore você também!',
        },
      });
      if (res?.method === 'image-download') {
        setShareMsg('Imagem das conquistas salva! Pronta para compartilhar.');
        setTimeout(() => setShareMsg(''), 3000);
      } else if (res?.method === 'clipboard') {
        setShareMsg('Resumo copiado para compartilhar!');
        setTimeout(() => setShareMsg(''), 2500);
      }
    } catch {
      // Cancelado pelo usuário
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Fechar perfil e conquistas"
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
          <View style={[styles.header, { borderBottomColor: colors.dividerColor }]}>
            <View style={styles.headerTitleRow}>
              <View style={[styles.headerIconBox, { backgroundColor: colors.accentSoft }]}>
                <FontAwesome6 name="award" size={16} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, { color: colors.text }]}>
                  Conquistas
                </Text>
                <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                  {session?.isDemo ? 'Modo Demonstração' : session?.nickname || 'Cidadão'}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityLabel="Fechar"
              style={[styles.closeBtn, { backgroundColor: colors.surfaceMuted }]}
            >
              <FontAwesome6 name="xmark" size={16} color={colors.text} />
            </Pressable>
          </View>

          {loading || !profile ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
                Calculando patente e medalhas...
              </Text>
            </View>
          ) : (
            <ScrollView
              contentContainerStyle={styles.body}
              showsVerticalScrollIndicator={false}
            >
              {/* 1A: Patente / Nível Permanente */}
              <View
                style={[
                  styles.levelCard,
                  {
                    backgroundColor: isDark ? 'rgba(26, 115, 232, 0.14)' : colors.accentSoft,
                    borderColor: levelInfo.color,
                    borderRadius: radiusInput,
                  },
                ]}
              >
                <View style={styles.levelTopRow}>
                  <View style={[styles.levelIconCircle, { backgroundColor: levelInfo.color }]}>
                    <FontAwesome6 name={levelInfo.icon} size={18} color="#FFFFFF" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.levelTag, { color: levelInfo.color }]}>
                      NÍVEL {levelInfo.level} • PATENTE PERMANENTE
                    </Text>
                    <Text style={[styles.levelName, { color: colors.text }]}>
                      {levelInfo.name}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.levelPoints,
                      { color: colors.primary, fontVariant: typography.fontVariant },
                    ]}
                  >
                    {stats.lifetimePoints} pts
                  </Text>
                </View>

                <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${levelInfo.progressPct}%`, backgroundColor: levelInfo.color },
                    ]}
                  />
                </View>

                <Text style={[styles.progressHint, { color: colors.textSecondary }]}>
                  {levelInfo.nextLevel
                    ? `Faltam ${levelInfo.pointsToNext} pts para ${levelInfo.nextLevel.name}`
                    : 'Você atingiu a patente máxima da cidade!'}
                </Text>
              </View>

              {/* 1B: Ofensiva Diária */}
              <View
                style={[
                  styles.streakCard,
                  {
                    backgroundColor: isDark ? 'rgba(239, 68, 68, 0.14)' : '#FEF2F2',
                    borderColor: isDark ? 'rgba(248, 113, 113, 0.4)' : '#FECACA',
                    borderRadius: radiusInput,
                  },
                ]}
              >
                <View style={styles.streakLeft}>
                  <View style={styles.streakFlameBox}>
                    <FontAwesome6 name="fire" size={20} color="#EF4444" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.streakTitle, { color: colors.text }]}>
                      Ofensiva Diária:{' '}
                      {stats.streakDays === 0
                        ? 'Comece hoje!'
                        : `${stats.streakDays} ${stats.streakDays === 1 ? 'dia seguido' : 'dias seguidos'}`}
                    </Text>
                    <Text style={[styles.streakSub, { color: colors.textSecondary }]}>
                      {stats.activeToday
                        ? 'Contribuição de hoje garantida! Volte amanhã para manter o fogo aceso.'
                        : 'Publique um relato, confirme uma via ou comente hoje para somar +1 dia.'}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Impacto */}
              <View style={styles.statsGrid}>
                <View style={[styles.statBox, { backgroundColor: colors.surfaceMuted, borderRadius: radiusInput }]}>
                  <Text style={[styles.statVal, { color: colors.text, fontVariant: typography.fontVariant }]}>
                    {stats.totalReports}
                  </Text>
                  <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Relatos</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: colors.surfaceMuted, borderRadius: radiusInput }]}>
                  <Text style={[styles.statVal, { color: colors.text, fontVariant: typography.fontVariant }]}>
                    {stats.totalVerifications}
                  </Text>
                  <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Verificações</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: colors.surfaceMuted, borderRadius: radiusInput }]}>
                  <Text style={[styles.statVal, { color: colors.success, fontVariant: typography.fontVariant }]}>
                    {stats.fixedReports}
                  </Text>
                  <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Resolvidos</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: colors.surfaceMuted, borderRadius: radiusInput }]}>
                  <Text style={[styles.statVal, { color: colors.primary, fontVariant: typography.fontVariant }]}>
                    {stats.totalViews}
                  </Text>
                  <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Visualizações</Text>
                </View>
              </View>

              {/* 1C: Medalhas Conquistadas */}
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Medalhas Conquistadas ({unlockedBadges.length})
                </Text>
              </View>

              {unlockedBadges.length === 0 ? (
                <View
                  style={[
                    styles.emptyBadgesBox,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      borderRadius: radiusInput,
                    },
                  ]}
                >
                  <FontAwesome6 name="medal" size={20} color={colors.textMuted} />
                  <Text style={[styles.emptyBadgesText, { color: colors.textSecondary }]}>
                    Você ainda não conquistou medalhas. Publique relatos, confirme vias ou comente para desbloquear suas primeiras conquistas!
                  </Text>
                </View>
              ) : (
                <View style={styles.badgesList}>
                  {unlockedBadges.map((badge) => (
                    <View
                      key={badge.id}
                      style={[
                        styles.badgeRow,
                        {
                          backgroundColor: colors.card,
                          borderColor: badge.color,
                          borderRadius: radiusInput,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.badgeIconCircle,
                          { backgroundColor: badge.color },
                        ]}
                      >
                        <FontAwesome6
                          name={badge.icon}
                          size={14}
                          color="#FFFFFF"
                        />
                      </View>
                      <View style={styles.badgeTextCol}>
                        <Text style={[styles.badgeTitle, { color: colors.text }]} numberOfLines={1}>
                          {badge.title}
                        </Text>
                        <Text style={[styles.badgeDesc, { color: colors.textSecondary }]} numberOfLines={2}>
                          {badge.description}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.badgeDonePill,
                          { backgroundColor: colors.accentSoft, borderRadius: 999 },
                        ]}
                      >
                        <Text style={[styles.badgeProgress, { color: badge.color }]}>
                          Conquistada
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}

              {shareMsg ? (
                <Text style={[styles.shareToast, { color: colors.success }]}>{shareMsg}</Text>
              ) : null}

              <View style={styles.actionsColumn}>
                <PrimaryButton
                  label="Compartilhar Minhas Conquistas"
                  icon="share-nodes"
                  onPress={handleShareProfile}
                />
                {typeof onOpenWeeklyRecap === 'function' ? (
                  <SecondaryButton
                    label="Ver Retrospectiva da Semana Passada"
                    icon="calendar-week"
                    onPress={onOpenWeeklyRecap}
                  />
                ) : null}
              </View>
            </ScrollView>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingWrap: {
    paddingVertical: 42,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '600',
  },
  body: {
    padding: 16,
    gap: 12,
  },
  levelCard: {
    borderWidth: 1.5,
    padding: 14,
    gap: 10,
  },
  levelTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  levelIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelTag: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  levelName: {
    fontSize: 17,
    fontWeight: '800',
  },
  levelPoints: {
    fontSize: 16,
    fontWeight: '800',
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  progressHint: {
    fontSize: 12,
    fontWeight: '600',
  },
  streakCard: {
    borderWidth: 1,
    padding: 12,
  },
  streakLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  streakFlameBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  streakTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  streakSub: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  statBox: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 2,
  },
  statVal: {
    fontSize: 16,
    fontWeight: '800',
  },
  statLbl: {
    fontSize: 11,
    fontWeight: '600',
  },
  sectionHeader: {
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  badgesList: {
    gap: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  badgeIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  badgeTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  badgeDesc: {
    fontSize: 11.5,
    lineHeight: 15,
  },
  badgeDonePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexShrink: 0,
  },
  badgeProgress: {
    fontSize: 11,
    fontWeight: '700',
  },
  emptyBadgesBox: {
    borderWidth: 1,
    padding: 16,
    alignItems: 'center',
    gap: 8,
  },
  emptyBadgesText: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
    fontWeight: '600',
  },
  shareToast: {
    textAlign: 'center',
    fontSize: 12.5,
    fontWeight: '700',
  },
  actionsColumn: {
    gap: 8,
    marginTop: 4,
  },
});

export default CitizenProfileModal;
