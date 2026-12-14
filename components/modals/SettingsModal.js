import { FontAwesome6 } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  UIManager,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_BUILD_TAG, APP_CHANGELOG, APP_NAME, APP_VERSION } from '../../src/constants/appVersion';
import {
  getAnonymousModeConfirmationCopy,
  useAppSettings,
} from '../../src/context/AppSettingsContext';
import { authService } from '../../src/services/authService';
import {
  clearDiagnosticLogs,
  formatDiagnosticReportText,
  getAnonymousDeviceContext,
  getDiagnosticLogs,
  recordDiagnosticEvent,
} from '../../src/services/diagnosticLogService';
import { potholeRepository } from '../../src/services/potholeRepository';
import { hapticSelection, hapticSuccess } from '../../src/utils/haptics';
import { useShakeAnimation } from '../../src/utils/motion';
import { AdminPanelModal } from '../../src/components/AdminPanelModal';
import { OnboardingScreen } from '../../src/screens/OnboardingScreen';
import { SharedStyles } from '../StyleSheet/Styles';
import { DangerButton, PrimaryButton, SecondaryButton } from '../common/Buttons';
import { ConfirmModal } from '../common/ConfirmModal';

if (
  Platform.OS === 'android' &&
  !global?.nativeFabricUIManager &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

function AccordionSection({
  title,
  subtitle = null,
  icon,
  isOpen,
  onToggle,
  variant = 'default',
  children,
}) {
  const { colors, radiusCard, borderWidth, cardShadow } = useAppSettings();
  const isDanger = variant === 'danger';

  return (
    <View
      style={[
        styles.accordionCard,
        !isDanger ? cardShadow : styles.noShadowCard,
        {
          backgroundColor: isDanger ? colors.adminCardBg : colors.card,
          borderColor: isDanger ? colors.adminCardBorder : colors.border,
          borderWidth,
          borderRadius: isDanger ? 20 : radiusCard,
        },
      ]}
    >
      <Pressable
        onPress={onToggle}
        android_ripple={{ color: isDanger ? colors.dangerSoft : colors.accentSoft }}
        style={styles.accordionHeader}
      >
        <View style={styles.accordionHeaderLeft}>
          <View
            style={[
              styles.accordionIcon,
              { backgroundColor: isDanger ? colors.dangerSoft : colors.accentSoft },
            ]}
          >
            <FontAwesome6
              name={icon}
              size={15}
              color={isDanger ? colors.adminCardTitle : colors.primary}
            />
          </View>
          <View style={styles.accordionTitleCol}>
            <Text
              numberOfLines={1}
              style={[
                styles.accordionTitle,
                { color: isDanger ? colors.adminCardTitle : colors.text },
              ]}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text
                numberOfLines={1}
                style={[
                  styles.accordionSubtitle,
                  { color: isDanger ? colors.adminCardTitle : colors.textSecondary },
                ]}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
        <View style={{ transform: [{ rotate: isOpen ? '180deg' : '0deg' }] }}>
          <FontAwesome6
            name="chevron-down"
            size={14}
            color={isDanger ? colors.adminCardTitle : colors.textSecondary}
          />
        </View>
      </Pressable>
      {isOpen ? (
        <View
          style={[
            styles.accordionBody,
            { borderTopColor: isDanger ? colors.adminCardBorder : colors.dividerColor },
          ]}
        >
          {children}
        </View>
      ) : null}
    </View>
  );
}

const MAP_RADIUS_OPTIONS = [
  { value: 5, label: '5 km' },
  { value: 7, label: '7 km' },
  { value: 10, label: '10 km' },
  { value: null, label: 'Tudo' },
];

export function SettingsModal({
  visible,
  session,
  radiusKm: radiusKmProp,
  onSelectRadius,
  onNicknameUpdated,
  onOpenOnboarding,
  onOpenWhatsNew,
  onOpenRecentReports,
  onOpenCitizenProfile,
  onSetAnonymousMode,
  onSetAnonymousInRanking,
  onModerationChange,
  onRequestLogout,
  onClose,
}) {
  const insets = useSafeAreaInsets();
  const {
    colors,
    darkMode,
    toggleDarkMode,
    defaultAnonymous,
    setDefaultAnonymous,
    anonymousInRanking,
    setAnonymousInRanking,
    appSoundsEnabled,
    setAppSoundsEnabled,
    adminModeEnabled,
    setAdminModeEnabled,
    mapRadiusKm,
    setMapRadiusKm,
    radiusCard,
    radiusButton,
    radiusInput,
    borderWidth,
    cardShadow,
    typography,
  } = useAppSettings();

  const resolvedRadiusKm = radiusKmProp !== undefined ? radiusKmProp : mapRadiusKm;

  const [openSection, setOpenSection] = useState(null);
  const [anonToastMsg, setAnonToastMsg] = useState('');
  const [pendingAnonymousTarget, setPendingAnonymousTarget] = useState(null);
  const [savingAnonymousInRanking, setSavingAnonymousInRanking] = useState(false);
  const [rankingPrivacyError, setRankingPrivacyError] = useState('');
  const anonToastTimerRef = useRef(null);
  const [logs, setLogs] = useState([]);
  const [diagFeedback, setDiagFeedback] = useState('');
  const [showQuickGuide, setShowQuickGuide] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [nicknameInput, setNicknameInput] = useState('');
  const [savingNickname, setSavingNickname] = useState(false);
  const [nicknameStatus, setNicknameStatus] = useState('idle');
  const [nicknameError, setNicknameError] = useState('');
  const [nicknameSuccess, setNicknameSuccess] = useState('');
  const [isPasswordFormOpen, setIsPasswordFormOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState('idle');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const { shakeStyle: profileShakeStyle, triggerShake: triggerProfileShake } = useShakeAnimation();

  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const isCompactWidth = windowWidth < 600;
  const isRealAdmin = Boolean(session?.isAdmin && !session?.isDemo);
  const effectiveIsAdmin = Boolean(isRealAdmin && adminModeEnabled);
  const currentAnonymousValue =
    typeof session?.isAnonymousMode === 'boolean' ? session.isAnonymousMode : defaultAnonymous;
  const currentAnonymousInRankingValue =
    typeof session?.anonymousInRanking === 'boolean'
      ? session.anonymousInRanking
      : anonymousInRanking;

  useEffect(() => {
    if (!effectiveIsAdmin && showAdminPanel) {
      setShowAdminPanel(false);
    }
  }, [effectiveIsAdmin, showAdminPanel]);

  const topSafePadding = 16;
  const backdropTopPadding = isWeb
    ? 16
    : Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 12) + 8;

  const triggerAnonToast = () => {
    if (anonToastTimerRef.current) {
      clearTimeout(anonToastTimerRef.current);
    }
    setAnonToastMsg(
      'Modo anônimo ativado: sua identidade continua visível apenas para administradores.'
    );
    anonToastTimerRef.current = setTimeout(() => {
      setAnonToastMsg('');
    }, 4000);
  };

  useEffect(() => {
    return () => {
      if (anonToastTimerRef.current) {
        clearTimeout(anonToastTimerRef.current);
      }
    };
  }, []);

  const loadLogs = useCallback(async () => {
    const items = await getDiagnosticLogs();
    setLogs(items);
  }, []);

  useEffect(() => {
    if (visible) {
      setOpenSection(null);
      setAnonToastMsg('');
      setPendingAnonymousTarget(null);
      setSavingAnonymousInRanking(false);
      setRankingPrivacyError('');
      if (effectiveIsAdmin) {
        loadLogs();
      } else {
        setLogs([]);
      }
      setDiagFeedback('');
      setShowQuickGuide(false);
      setShowAdminPanel(false);
      setNicknameInput(session?.nickname || '');
      setSavingNickname(false);
      setNicknameStatus('idle');
      setNicknameError('');
      setNicknameSuccess('');
      setIsPasswordFormOpen(false);
      setNewPassword('');
      setConfirmNewPassword('');
      setShowNewPwd(false);
      setPasswordStatus('idle');
      setPasswordError('');
      setPasswordSuccess('');
    }
  }, [visible, effectiveIsAdmin, loadLogs, session?.nickname]);

  const handleSaveNickname = async () => {
    if (savingNickname) return;
    setNicknameError('');
    setNicknameSuccess('');

    const cleanNickname = String(nicknameInput || '').trim();
    if (cleanNickname.length < 2 || cleanNickname.length > 40) {
      setNicknameError('Informe um apelido entre 2 e 40 caracteres.');
      triggerProfileShake();
      return;
    }

    setSavingNickname(true);
    setNicknameStatus('loading');
    try {
      const result = await potholeRepository.updateUserAuthorNickname(cleanNickname, {
        isDemoSession: Boolean(session?.isDemo),
      });
      const finalNickname = result?.nickname || cleanNickname;
      await authService.updateSession({ nickname: finalNickname });
      setNicknameInput(finalNickname);
      onNicknameUpdated?.(finalNickname);
      onModerationChange?.();
      hapticSuccess();
      setNicknameStatus('success');
      setTimeout(() => setNicknameStatus('idle'), 900);
      setNicknameSuccess('Apelido atualizado em seus relatos e comentários!');
    } catch (err) {
      setNicknameStatus('idle');
      setNicknameError(err?.message || 'Não foi possível atualizar seu apelido.');
      triggerProfileShake();
    } finally {
      setSavingNickname(false);
    }
  };

  const handleUpdatePassword = async () => {
    if (changingPassword) return;
    setPasswordError('');
    setPasswordSuccess('');

    if (newPassword.length < 6) {
      setPasswordError('A nova senha deve ter no mínimo 6 caracteres.');
      triggerProfileShake();
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('A confirmação não confere com a nova senha.');
      triggerProfileShake();
      return;
    }

    setChangingPassword(true);
    setPasswordStatus('loading');
    try {
      const result = await authService.updateOwnPassword(newPassword);
      hapticSuccess();
      setPasswordStatus('success');
      setTimeout(() => {
        setPasswordStatus('idle');
        setNewPassword('');
        setConfirmNewPassword('');
        setIsPasswordFormOpen(false);
        setPasswordSuccess(result?.message || 'Senha atualizada com sucesso!');
      }, 450);
    } catch (err) {
      setPasswordStatus('idle');
      setPasswordError(err?.message || 'Não foi possível atualizar a senha agora.');
      triggerProfileShake();
    } finally {
      setChangingPassword(false);
    }
  };

  const toggleSection = (key) => {
    hapticSelection();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpenSection((prev) => (prev === key ? null : key));
  };

  const handleToggleAnonymousInRanking = async (nextVal) => {
    if (savingAnonymousInRanking) return;
    const target = Boolean(nextVal);
    setRankingPrivacyError('');
    setSavingAnonymousInRanking(true);
    try {
      hapticSelection();
      if (typeof onSetAnonymousInRanking === 'function') {
        await onSetAnonymousInRanking(target);
      } else {
        await setAnonymousInRanking(target);
      }
    } catch (err) {
      setRankingPrivacyError(
        err?.message || 'Não foi possível salvar a preferência de privacidade no ranking.'
      );
    } finally {
      setSavingAnonymousInRanking(false);
    }
  };

  const handleExportLogs = async () => {
    const items = await getDiagnosticLogs();
    const report = formatDiagnosticReportText(items);

    if (Platform.OS === 'web') {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(report);
          setDiagFeedback('Relatório anônimo copiado para a área de transferência.');
          return;
        }
        if (typeof document !== 'undefined') {
          const blob = new Blob([report], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'diagnostico-olho-na-via.txt';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          setDiagFeedback('Relatório anônimo baixado em arquivo .txt.');
          return;
        }
      } catch {
        setDiagFeedback('Não foi possível exportar o relatório no navegador.');
        return;
      }
    }

    try {
      await Share.share({
        title: `Diagnóstico ${APP_NAME}`,
        message: report,
      });
      setDiagFeedback('Relatório anônimo preparado para compartilhamento.');
    } catch {
      setDiagFeedback('Não foi possível abrir o compartilhamento.');
    }
  };

  const handleRecordSampleEvent = async () => {
    await recordDiagnosticEvent('DIAGNOSTICO', 'Teste manual de telemetria anônima LGPD');
    await loadLogs();
    setDiagFeedback('Evento anônimo registrado localmente.');
  };

  const handleClearLogs = async () => {
    await clearDiagnosticLogs();
    setLogs([]);
    setDiagFeedback('Histórico de diagnóstico limpo.');
  };

  const deviceCtx = getAnonymousDeviceContext();

  const settingsBody = (
    <View
      style={[
        styles.screenCard,
        {
          backgroundColor: colors.background,
          maxHeight: isWeb ? '88dvh' : Math.round(windowHeight * 0.88),
          paddingTop: topSafePadding,
          paddingBottom: isWeb ? 16 : Math.max(16, insets.bottom),
        },
        cardShadow,
        { borderColor: colors.border, borderWidth },
      ]}
    >
      <View style={[SharedStyles.contentContainer, styles.header]}>
        <View style={styles.headerTitleWrap}>
          <FontAwesome6 name="gear" size={18} color={colors.primary} />
          <Text style={[styles.headerTitle, { color: colors.text }]}>Configurações</Text>
        </View>
        <View style={styles.headerActionsRow}>
          <Pressable
            onPress={toggleDarkMode}
            hitSlop={8}
            accessibilityLabel={
              darkMode ? 'Alternar para modo claro' : 'Alternar para modo escuro'
            }
            style={[
              styles.closeIconBtn,
              {
                backgroundColor: colors.surfaceMuted,
                borderRadius: 20,
              },
            ]}
          >
            <FontAwesome6
              name={darkMode ? 'sun' : 'moon'}
              size={16}
              color={darkMode ? colors.warning : colors.primary}
            />
          </Pressable>

          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityLabel="Fechar configurações"
            style={[
              styles.closeIconBtn,
              {
                backgroundColor: colors.surfaceMuted,
                borderRadius: 20,
              },
            ]}
          >
            <FontAwesome6 name="xmark" size={16} color={colors.text} />
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.webScroll}
        contentContainerStyle={[SharedStyles.contentContainer, styles.scrollContent]}
        showsVerticalScrollIndicator={false}
      >
          <View style={styles.accordionsContainer}>
            {/* Primeiro bloco para admins reais: Toggle Modo Administrador + Acesso ao Painel Admin */}
            {isRealAdmin ? (
              <View
                style={[
                  styles.accordionCard,
                  cardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: adminModeEnabled ? colors.adminCardBorder : colors.border,
                    borderWidth,
                    borderRadius: radiusCard,
                    padding: 14,
                  },
                ]}
              >
                <View style={styles.switchRow}>
                  <View style={styles.switchInfo}>
                    <Text style={[styles.switchTitle, { color: colors.text }]}>
                      Ativar Modo Administrador
                    </Text>
                    <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                      Desative para testar e usar o aplicativo exatamente como um cidadão comum.
                    </Text>
                  </View>
                  <Switch
                    value={adminModeEnabled}
                    onValueChange={(nextVal) => {
                      setAdminModeEnabled(nextVal);
                      if (!nextVal && (openSection === 'diagnostics' || openSection === 'admin')) {
                        setOpenSection(null);
                      }
                    }}
                    trackColor={{ false: colors.border, true: colors.primary }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </View>
            ) : null}

            {effectiveIsAdmin ? (
              <AccordionSection
                title="Área Restrita — Moderação Administrativa"
                icon="gavel"
                variant="danger"
                isOpen={openSection === 'admin'}
                onToggle={() => toggleSection('admin')}
              >
                <View style={styles.subsectionList}>
                  <Text style={[styles.helperText, { color: colors.adminCardTitle }]}>
                    Gerencie usuários, registros e fotos no Storage e trilha de auditoria.
                  </Text>
                  <DangerButton
                    label="Abrir Painel Administrativo"
                    icon="gavel"
                    onPress={() => setShowAdminPanel(true)}
                  />
                </View>
              </AccordionSection>
            ) : null}

            {/* Seção retrátil: Raio de exibição no mapa */}
            <AccordionSection
              title="Raio de exibição no mapa"
              subtitle={`Atual: ${
                resolvedRadiusKm === null || resolvedRadiusKm === 'all'
                  ? 'Tudo'
                  : `${resolvedRadiusKm} km`
              }`}
              icon="bullseye"
              isOpen={openSection === 'radius'}
              onToggle={() => toggleSection('radius')}
            >
              <View style={styles.subsectionList}>
                <View style={styles.radiusSegmentsRow}>
                  {MAP_RADIUS_OPTIONS.map((option) => {
                    const normalizedCurrent =
                      resolvedRadiusKm === null || resolvedRadiusKm === 'all'
                        ? null
                        : Number(resolvedRadiusKm);
                    const isSelected = normalizedCurrent === option.value;
                    return (
                      <Pressable
                        key={option.value === null ? 'all' : String(option.value)}
                        onPress={() => {
                          hapticSelection();
                          if (typeof onSelectRadius === 'function') {
                            onSelectRadius(option.value);
                          } else {
                            setMapRadiusKm(option.value);
                          }
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={`Raio ${option.label}`}
                        android_ripple={{ color: colors.accentSoft }}
                        style={({ pressed, hovered }) => [
                          styles.radiusSegmentBtn,
                          Platform.OS === 'web' ? { cursor: 'pointer' } : null,
                          {
                            backgroundColor: isSelected ? colors.primary : colors.surfaceMuted,
                            borderColor: isSelected ? colors.primary : colors.border,
                            borderRadius: radiusButton,
                            opacity: pressed ? 0.85 : hovered ? 0.94 : 1,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.radiusSegmentText,
                            {
                              color: isSelected ? colors.primaryText : colors.text,
                              fontVariant: typography.fontVariant,
                            },
                          ]}
                        >
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.radiusHelperText, { color: colors.textSecondary }]}>
                  Define a distância máxima dos relatos exibidos ao redor da sua localização
                </Text>
              </View>
            </AccordionSection>

            {/* Conquistas */}
            {!session?.isDemo && typeof onOpenCitizenProfile === 'function' ? (
              <Pressable
                onPress={() => onOpenCitizenProfile()}
                accessibilityRole="button"
                accessibilityLabel="Conquistas — Nível, ofensiva diária e medalhas"
                style={({ pressed, hovered }) => [
                  styles.accordionCard,
                  cardShadow,
                  Platform.OS === 'web' ? { cursor: 'pointer' } : null,
                  {
                    backgroundColor: isWeb && hovered ? colors.surfaceMuted : colors.card,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusCard,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <View style={styles.accordionHeader}>
                  <View style={styles.accordionHeaderLeft}>
                    <View style={[styles.accordionIcon, { backgroundColor: colors.accentSoft }]}>
                      <FontAwesome6 name="award" size={14} color={colors.primary} />
                    </View>
                    <View style={styles.accordionTitleCol}>
                      <Text numberOfLines={1} style={[styles.accordionTitle, { color: colors.text }]}>
                        Conquistas
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.accordionSubtitle, { color: colors.textSecondary }]}
                      >
                        Nível, ofensiva diária e medalhas conquistadas
                      </Text>
                    </View>
                  </View>
                  <FontAwesome6 name="chevron-right" size={13} color={colors.textSecondary} />
                </View>
              </Pressable>
            ) : null}

            {/* Relatos Recentes em ordem cronológica (acessível a todos os usuários) */}
            <Pressable
              onPress={() => onOpenRecentReports?.()}
              accessibilityRole="button"
              accessibilityLabel="Relatos Recentes — Lista em ordem cronológica"
              style={({ pressed, hovered }) => [
                styles.accordionCard,
                cardShadow,
                Platform.OS === 'web' ? { cursor: 'pointer' } : null,
                {
                  backgroundColor: isWeb && hovered ? colors.surfaceMuted : colors.card,
                  borderColor: colors.border,
                  borderWidth,
                  borderRadius: radiusCard,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={styles.accordionHeader}>
                <View style={styles.accordionHeaderLeft}>
                  <View style={[styles.accordionIcon, { backgroundColor: colors.accentSoft }]}>
                    <FontAwesome6 name="clock-rotate-left" size={14} color={colors.primary} />
                  </View>
                  <View style={styles.accordionTitleCol}>
                    <Text numberOfLines={1} style={[styles.accordionTitle, { color: colors.text }]}>
                      Relatos Recentes
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.accordionSubtitle, { color: colors.textSecondary }]}
                    >
                      Lista em ordem cronológica (mais recentes primeiro)
                    </Text>
                  </View>
                </View>
                <FontAwesome6 name="chevron-right" size={13} color={colors.textSecondary} />
              </View>
            </Pressable>

            {/* 0. Perfil e Segurança (Apelido + Senha condicional) */}
            <AccordionSection
              title="Perfil e Segurança"
              icon="user"
              isOpen={openSection === 'profile'}
              onToggle={() => toggleSection('profile')}
            >
              <View style={styles.subsectionList}>
                {session?.isDemo || currentAnonymousValue ? (
                  <View
                    style={[
                      styles.subCard,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        borderWidth: 1,
                        borderRadius: radiusInput,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 10,
                      },
                    ]}
                  >
                    <FontAwesome6
                      name={session?.isDemo ? 'lock' : 'user-secret'}
                      size={14}
                      color={colors.primary}
                    />
                    <Text style={[styles.helperText, { color: colors.textSecondary, flex: 1 }]}>
                      {session?.isDemo
                        ? 'Modo Demonstração (Somente Leitura): edição de apelido e senha disponível apenas para contas autenticadas.'
                        : 'Modo Anônimo ativo: desative o Modo Anônimo para editar seu apelido público ou alterar a senha da conta.'}
                    </Text>
                  </View>
                ) : (
                  <Animated.View style={profileShakeStyle}>
                    <View style={styles.pwdFieldGroup}>
                      <Text style={[styles.pwdLabel, { color: colors.text }]}>Apelido</Text>
                      <View
                        style={[
                          styles.pwdInputWrap,
                          {
                            backgroundColor: colors.inputBackground,
                            borderColor: colors.border,
                            borderWidth,
                            borderRadius: radiusInput,
                          },
                        ]}
                      >
                        <FontAwesome6 name="user" size={14} color={colors.textMuted} />
                        <TextInput
                          value={nicknameInput}
                          onChangeText={(text) => {
                            setNicknameInput(text);
                            if (nicknameError) setNicknameError('');
                            if (nicknameSuccess) setNicknameSuccess('');
                          }}
                          placeholder="Seu apelido público"
                          placeholderTextColor={colors.textMuted}
                          maxLength={40}
                          autoCapitalize="words"
                          style={[styles.pwdInput, { color: colors.text }]}
                        />
                      </View>
                    </View>

                    {nicknameError ? (
                      <View
                        style={[
                          styles.pwdFeedbackBanner,
                          {
                            backgroundColor: colors.dangerSoft,
                            borderColor: colors.danger,
                            borderRadius: radiusInput,
                          },
                        ]}
                      >
                        <FontAwesome6 name="circle-exclamation" size={14} color={colors.danger} />
                        <Text style={[styles.pwdFeedbackText, { color: colors.dangerText }]}>
                          {nicknameError}
                        </Text>
                      </View>
                    ) : null}

                    {nicknameSuccess ? (
                      <View
                        style={[
                          styles.pwdFeedbackBanner,
                          {
                            backgroundColor: colors.successSoft,
                            borderColor: colors.success,
                            borderRadius: radiusInput,
                          },
                        ]}
                      >
                        <FontAwesome6 name="circle-check" size={14} color={colors.success} />
                        <Text style={[styles.pwdFeedbackText, { color: colors.success }]}>
                          {nicknameSuccess}
                        </Text>
                      </View>
                    ) : null}

                    <PrimaryButton
                      compact
                      label="Salvar apelido"
                      icon="check"
                      status={nicknameStatus}
                      successLabel="Apelido salvo!"
                      disabled={savingNickname}
                      onPress={handleSaveNickname}
                    />

                    <View
                      style={[
                        styles.profileSectionDivider,
                        { borderTopColor: colors.dividerColor },
                      ]}
                    />

                    {!isPasswordFormOpen ? (
                      <>
                        {passwordSuccess ? (
                          <View
                            style={[
                              styles.pwdFeedbackBanner,
                              {
                                backgroundColor: colors.successSoft,
                                borderColor: colors.success,
                                borderRadius: radiusInput,
                              },
                            ]}
                          >
                            <FontAwesome6 name="circle-check" size={14} color={colors.success} />
                            <Text style={[styles.pwdFeedbackText, { color: colors.success }]}>
                              {passwordSuccess}
                            </Text>
                          </View>
                        ) : null}

                        <SecondaryButton
                          compact
                          icon="key"
                          label="Alterar senha"
                          onPress={() => {
                            setPasswordError('');
                            setPasswordSuccess('');
                            setIsPasswordFormOpen(true);
                          }}
                        />
                      </>
                    ) : (
                      <View style={styles.subsectionList}>
                        <View style={styles.pwdFieldGroup}>
                          <Text style={[styles.pwdLabel, { color: colors.text }]}>
                            Nova senha (mín. 6 caracteres)
                          </Text>
                          <View
                            style={[
                              styles.pwdInputWrap,
                              {
                                backgroundColor: colors.inputBackground,
                                borderColor: colors.border,
                                borderWidth,
                                borderRadius: radiusInput,
                              },
                            ]}
                          >
                            <FontAwesome6 name="key" size={14} color={colors.textMuted} />
                            <TextInput
                              value={newPassword}
                              onChangeText={setNewPassword}
                              placeholder="Mínimo de 6 caracteres"
                              placeholderTextColor={colors.textMuted}
                              secureTextEntry={!showNewPwd}
                              autoCapitalize="none"
                              style={[styles.pwdInput, { color: colors.text }]}
                            />
                            <Pressable onPress={() => setShowNewPwd((v) => !v)} hitSlop={8}>
                              <FontAwesome6
                                name={showNewPwd ? 'eye-slash' : 'eye'}
                                size={15}
                                color={colors.textMuted}
                              />
                            </Pressable>
                          </View>
                        </View>

                        <View style={styles.pwdFieldGroup}>
                          <Text style={[styles.pwdLabel, { color: colors.text }]}>
                            Confirmar nova senha
                          </Text>
                          <View
                            style={[
                              styles.pwdInputWrap,
                              {
                                backgroundColor: colors.inputBackground,
                                borderColor: colors.border,
                                borderWidth,
                                borderRadius: radiusInput,
                              },
                            ]}
                          >
                            <FontAwesome6 name="check" size={14} color={colors.textMuted} />
                            <TextInput
                              value={confirmNewPassword}
                              onChangeText={setConfirmNewPassword}
                              placeholder="Repita a nova senha"
                              placeholderTextColor={colors.textMuted}
                              secureTextEntry={!showNewPwd}
                              autoCapitalize="none"
                              style={[styles.pwdInput, { color: colors.text }]}
                            />
                          </View>
                        </View>

                        {passwordError ? (
                          <View
                            style={[
                              styles.pwdFeedbackBanner,
                              {
                                backgroundColor: colors.dangerSoft,
                                borderColor: colors.danger,
                                borderRadius: radiusInput,
                              },
                            ]}
                          >
                            <FontAwesome6
                              name="circle-exclamation"
                              size={14}
                              color={colors.danger}
                            />
                            <Text style={[styles.pwdFeedbackText, { color: colors.dangerText }]}>
                              {passwordError}
                            </Text>
                          </View>
                        ) : null}

                        <View style={styles.gridRow}>
                          <PrimaryButton
                            compact
                            label="Atualizar senha"
                            icon="check"
                            status={passwordStatus}
                            successLabel="Atualizada!"
                            disabled={changingPassword}
                            onPress={handleUpdatePassword}
                            style={styles.gridCell}
                          />
                          <SecondaryButton
                            compact
                            label="Cancelar"
                            icon="xmark"
                            disabled={changingPassword}
                            onPress={() => {
                              setIsPasswordFormOpen(false);
                              setNewPassword('');
                              setConfirmNewPassword('');
                              setPasswordError('');
                            }}
                            style={styles.gridCell}
                          />
                        </View>
                      </View>
                    )}
                  </Animated.View>
                )}
              </View>
            </AccordionSection>

            {/* 1. Privacidade e LGPD */}
            <AccordionSection
              title="Privacidade e Postagem (LGPD)"
              icon="user-shield"
              isOpen={openSection === 'privacy'}
              onToggle={() => toggleSection('privacy')}
            >
              <View style={styles.subsectionList}>
                {session?.isDemo ? (
                  <View
                    style={[
                      styles.subCard,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        borderWidth: 1,
                        borderRadius: radiusInput,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 10,
                      },
                    ]}
                  >
                    <FontAwesome6 name="lock" size={14} color={colors.primary} />
                    <Text style={[styles.helperText, { color: colors.textSecondary, flex: 1 }]}>
                      Modo Demonstração (Somente Leitura): a alteração de preferências de postagem
                      está desativada para visitantes. Crie uma conta gratuita para personalizar sua
                      privacidade.
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.switchRow}>
                      <View style={styles.switchInfo}>
                        <Text style={[styles.switchTitle, { color: colors.text }]}>
                          Postar como Anônimo por padrão
                        </Text>
                        <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                          Seu apelido ficará oculto para o público ('Usuário Anônimo'), mas
                          administradores podem visualizar sua identidade para moderação.
                        </Text>
                      </View>
                      <Switch
                        value={currentAnonymousValue}
                        onValueChange={(nextVal) => {
                          setPendingAnonymousTarget(Boolean(nextVal));
                        }}
                        trackColor={{ false: colors.border, true: colors.primary }}
                        thumbColor="#FFFFFF"
                      />
                    </View>

                    {currentAnonymousValue ? (
                      <View
                        style={[
                          styles.infoCallout,
                          {
                            backgroundColor: colors.infoBannerBg,
                            borderColor: colors.infoBannerBorder,
                            borderRadius: radiusInput,
                          },
                        ]}
                      >
                        <FontAwesome6 name="circle-info" size={14} color={colors.primary} />
                        <Text style={[styles.infoCalloutText, { color: colors.infoBannerText }]}>
                          Aviso de transparência: sua identidade continua visível apenas para
                          administradores do sistema para prevenção de abusos e moderação.
                        </Text>
                      </View>
                    ) : null}

                    {anonToastMsg ? (
                      <View style={[styles.toastPill, { backgroundColor: colors.text }]}>
                        <FontAwesome6 name="circle-info" size={12} color={colors.background} />
                        <Text style={[styles.toastPillText, { color: colors.background }]}>
                          {anonToastMsg}
                        </Text>
                      </View>
                    ) : null}

                    <View
                      style={[
                        styles.profileSectionDivider,
                        { borderTopColor: colors.dividerColor },
                      ]}
                    />

                    <View style={styles.switchRow}>
                      <View style={styles.switchInfo}>
                        <Text style={[styles.switchTitle, { color: colors.text }]}>
                          Exibir como Anônimo no Ranking
                        </Text>
                        <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                          Quando ativado, seu apelido será exibido como "Anônimo" no Ranking
                          Semanal para os demais usuários.
                        </Text>
                      </View>
                      <Switch
                        value={currentAnonymousInRankingValue}
                        disabled={savingAnonymousInRanking}
                        onValueChange={handleToggleAnonymousInRanking}
                        trackColor={{ false: colors.border, true: colors.primary }}
                        thumbColor="#FFFFFF"
                      />
                    </View>

                    {rankingPrivacyError ? (
                      <View
                        style={[
                          styles.pwdFeedbackBanner,
                          {
                            backgroundColor: colors.dangerSoft,
                            borderColor: colors.danger,
                            borderRadius: radiusInput,
                          },
                        ]}
                      >
                        <FontAwesome6
                          name="circle-exclamation"
                          size={14}
                          color={colors.danger}
                        />
                        <Text style={[styles.pwdFeedbackText, { color: colors.dangerText }]}>
                          {rankingPrivacyError}
                        </Text>
                      </View>
                    ) : null}
                  </>
                )}

                <View
                  style={[
                    styles.subCard,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      borderWidth: 1,
                      borderRadius: radiusInput,
                    },
                  ]}
                >
                  <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                    Compromisso de Privacidade (LGPD): quando o modo anônimo está ativo, sua
                    identidade não é exibida publicamente no mapa, mantendo vínculo interno restrito
                    à moderação contra abusos.
                  </Text>
                </View>
              </View>
            </AccordionSection>

            {/* 2. Sons do Aplicativo */}
            <AccordionSection
              title="Sons do Aplicativo"
              icon="volume-high"
              isOpen={openSection === 'camera'}
              onToggle={() => toggleSection('camera')}
            >
              <View style={styles.subsectionList}>
                <View style={styles.switchRow}>
                  <View style={styles.switchInfo}>
                    <Text style={[styles.switchTitle, { color: colors.text }]}>
                      Ativar sons do aplicativo
                    </Text>
                    <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                      Reproduzir efeitos sonoros nas ações, ranking, notificações e câmera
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
            </AccordionSection>

            {/* 4. Diagnóstico Anônimo (somente administradores com Modo Admin ativo) */}
            {effectiveIsAdmin ? (
              <AccordionSection
                title="Diagnóstico Anônimo (LGPD)"
                icon="stethoscope"
                isOpen={openSection === 'diagnostics'}
                onToggle={() => toggleSection('diagnostics')}
              >
                <View style={styles.subsectionList}>
                  <View
                    style={[
                      styles.subCard,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        borderWidth: 1,
                        borderRadius: radiusInput,
                      },
                    ]}
                  >
                    <Text style={[styles.subCardTitle, { color: colors.text }]}>
                      1. Ambiente e Versão (Sem PII)
                    </Text>
                    <Text
                      style={[
                        styles.monoText,
                        { color: colors.textSecondary, fontVariant: typography.fontVariant },
                      ]}
                    >
                      {`${deviceCtx.appName} v${deviceCtx.appVersion} (${deviceCtx.buildTag})\n`}
                      {`Sistema: ${deviceCtx.platform} ${deviceCtx.osVersion} • Tela: ${deviceCtx.screenWidth}x${deviceCtx.screenHeight}px`}
                    </Text>
                  </View>

                  <View style={styles.grid2x2}>
                    <View style={styles.gridRow}>
                      <SecondaryButton
                        compact
                        icon="rotate"
                        label="Atualizar Logs"
                        onPress={loadLogs}
                        style={styles.gridCell}
                      />
                      <SecondaryButton
                        compact
                        icon="file-lines"
                        label="Exportar Texto"
                        onPress={handleExportLogs}
                        style={styles.gridCell}
                      />
                    </View>
                    <View style={styles.gridRow}>
                      <SecondaryButton
                        compact
                        icon="wand-magic-sparkles"
                        label="Registrar Teste"
                        onPress={handleRecordSampleEvent}
                        style={styles.gridCell}
                      />
                      <SecondaryButton
                        compact
                        icon="trash-can"
                        label="Limpar Logs"
                        onPress={handleClearLogs}
                        style={styles.gridCell}
                      />
                    </View>
                  </View>

                  {diagFeedback ? (
                    <Text style={[styles.feedbackText, { color: colors.primary }]}>
                      {diagFeedback}
                    </Text>
                  ) : null}

                  <View
                    style={[
                      styles.subCard,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        borderWidth: 1,
                        borderRadius: radiusInput,
                      },
                    ]}
                  >
                    <Text style={[styles.subCardTitle, { color: colors.text }]}>
                      2. Eventos Locais Recentes ({logs.length})
                    </Text>
                    {logs.length === 0 ? (
                      <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                        Nenhum evento registrado até o momento.
                      </Text>
                    ) : (
                      logs.slice(0, 8).map((entry) => (
                        <View
                          key={entry.id}
                          style={[styles.logRow, { borderTopColor: colors.dividerColor }]}
                        >
                          <Text style={[styles.logCategory, { color: colors.primary }]}>
                            [{entry.category}]
                          </Text>
                          <Text style={[styles.logMessage, { color: colors.text }]}>
                            {entry.message}
                          </Text>
                        </View>
                      ))
                    )}
                  </View>
                </View>
              </AccordionSection>
            ) : null}

            {/* 4. Sobre o Aplicativo */}
            <AccordionSection
              title="Sobre o Olho na Via"
              icon="circle-info"
              isOpen={openSection === 'about'}
              onToggle={() => toggleSection('about')}
            >
              <View style={styles.subsectionList}>
                <Text style={[styles.subCardTitle, { color: colors.text }]}>
                  {APP_NAME} — v{APP_VERSION}
                </Text>
                <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                  O Olho na Via é uma plataforma colaborativa gratuita para mapear problemas na via e
                  acompanhar reparos nas ruas da sua cidade em tempo real.
                </Text>
                <View
                  style={[
                    styles.subCard,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      borderWidth: 1,
                      borderRadius: radiusInput,
                    },
                  ]}
                >
                  <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                    • Registros e confirmações funcionam ao vivo pela câmera traseira no aplicativo
                    Android ou no navegador do celular (bloqueado em computadores), apenas com o
                    veículo parado em segurança.{'\n'}
                    • É proibido enviar imagens com rostos, crianças, selfies, placas de veículos,
                    números de casas ou conteúdo impróprio.{'\n'}
                    • Antes do envio, você revisa a foto e pode desenhar tarjas escuras com o dedo
                    sobre qualquer placa ou endereço ao fundo.{'\n'}
                    • Se preferir, ative o modo anônimo para ocultar seu apelido do público geral.
                  </Text>
                </View>
                <PrimaryButton
                  compact
                  label="Ver Tutorial Inicial (Onboarding)"
                  icon="book-open"
                  onPress={() => {
                    if (typeof onOpenOnboarding === 'function') {
                      onOpenOnboarding();
                    } else {
                      setShowQuickGuide(true);
                    }
                  }}
                />

                {typeof onOpenWhatsNew === 'function' ? (
                  <SecondaryButton
                    compact
                    label="Rever novidades da versão"
                    icon="wand-magic-sparkles"
                    onPress={onOpenWhatsNew}
                  />
                ) : null}

                {effectiveIsAdmin ? (
                  <>
                    <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                      Histórico de Alterações (Changelog) • Compilação: {APP_BUILD_TAG}
                    </Text>
                    {APP_CHANGELOG.map((rel) => (
                      <View
                        key={rel.version}
                        style={[
                          styles.subCard,
                          {
                            backgroundColor: colors.surfaceMuted,
                            borderColor: colors.border,
                            borderWidth: 1,
                            borderRadius: radiusInput,
                          },
                        ]}
                      >
                        <Text style={[styles.subCardTitle, { color: colors.text }]}>
                          v{rel.version} ({rel.date}) — {rel.title}
                        </Text>
                        {rel.highlights.map((hl, idx) => (
                          <Text
                            key={idx}
                            style={[styles.helperText, { color: colors.textSecondary }]}
                          >
                            • {hl}
                          </Text>
                        ))}
                      </View>
                    ))}
                  </>
                ) : null}
              </View>
            </AccordionSection>
          </View>

          {typeof onRequestLogout === 'function' ? (
            <View style={styles.footerActions}>
              <Pressable
                onPress={onRequestLogout}
                accessibilityRole="button"
                accessibilityLabel="Sair da Conta"
                android_ripple={{ color: colors.dangerSoft }}
                style={({ pressed, hovered }) => [
                  styles.logoutActionBtn,
                  Platform.OS === 'web' ? { cursor: 'pointer' } : null,
                  {
                    backgroundColor: darkMode ? 'rgba(220, 38, 38, 0.16)' : '#FEF2F2',
                    borderColor: '#DC2626',
                    borderRadius: radiusButton,
                    opacity: pressed ? 0.85 : hovered ? 0.93 : 1,
                  },
                ]}
              >
                <FontAwesome6 name="right-from-bracket" size={16} color="#DC2626" />
                <Text style={styles.logoutActionBtnText}>Sair da Conta</Text>
              </Pressable>
            </View>
          ) : null}
        </ScrollView>
      </View>
  );

  const anonConfirmCopy = getAnonymousModeConfirmationCopy(Boolean(pendingAnonymousTarget));

  const handleConfirmAnonymousSwitch = async () => {
    if (pendingAnonymousTarget === null) return;
    const nextVal = Boolean(pendingAnonymousTarget);
    setPendingAnonymousTarget(null);
    if (nextVal) {
      triggerAnonToast();
    } else {
      setAnonToastMsg('');
    }
    if (typeof onSetAnonymousMode === 'function') {
      await onSetAnonymousMode(nextVal);
    } else {
      await setDefaultAnonymous(nextVal);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType={isWeb ? 'fade' : 'slide'}
      onRequestClose={() => {
        if (pendingAnonymousTarget !== null) {
          setPendingAnonymousTarget(null);
        } else if (showAdminPanel) {
          setShowAdminPanel(false);
        } else if (showQuickGuide) {
          setShowQuickGuide(false);
        } else {
          onClose();
        }
      }}
    >
      {showQuickGuide ? (
        <OnboardingScreen
          visible={showQuickGuide}
          isReplay
          onComplete={() => setShowQuickGuide(false)}
        />
      ) : showAdminPanel && effectiveIsAdmin ? (
        <View
          style={[
            styles.webBackdrop,
            {
              paddingTop: backdropTopPadding,
              justifyContent: isCompactWidth ? 'flex-end' : 'center',
            },
          ]}
        >
          <AdminPanelModal
            inline
            session={session}
            onClose={() => setShowAdminPanel(false)}
            onModerationChange={onModerationChange}
          />
        </View>
      ) : (
        <View
          style={[
            styles.webBackdrop,
            {
              paddingTop: backdropTopPadding,
              justifyContent: isCompactWidth ? 'flex-end' : 'center',
            },
          ]}
        >
          {settingsBody}
        </View>
      )}
      <ConfirmModal
        inline
        visible={pendingAnonymousTarget !== null}
        title={anonConfirmCopy.title}
        message={anonConfirmCopy.message}
        icon={anonConfirmCopy.icon}
        confirmLabel={anonConfirmCopy.confirmLabel}
        cancelLabel={anonConfirmCopy.cancelLabel}
        onConfirm={handleConfirmAnonymousSwitch}
        onCancel={() => setPendingAnonymousTarget(null)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  fullScreenWrap: {
    flex: 1,
  },
  webBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    paddingHorizontal: 16,
    paddingVertical: 16,
    alignItems: 'center',
  },
  screenCard: {
    width: '100%',
    maxWidth: 520,
    borderRadius: 24,
    paddingHorizontal: 16,
    overflow: 'hidden',
  },
  webScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  screen: {
    flex: 1,
    paddingHorizontal: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  closeIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noShadowCard: {
    elevation: 0,
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowRadius: 0,
  },
  infoCallout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 10,
    borderWidth: 1,
    gap: 8,
  },
  infoCalloutText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    gap: 8,
  },
  toastPillText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  scrollContent: {
    paddingBottom: 24,
  },
  accordionsContainer: {
    gap: 14,
  },
  radiusSectionCard: {
    padding: 14,
    gap: 10,
  },
  radiusSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  radiusSegmentsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  radiusSegmentBtn: {
    flex: 1,
    minHeight: 40,
    borderWidth: 1,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radiusSegmentText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  radiusHelperText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  accordionCard: {
    overflow: 'hidden',
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  accordionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  accordionTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  accordionIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accordionTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  accordionSubtitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  profileSectionDivider: {
    borderTopWidth: 1,
    marginVertical: 4,
  },
  accordionBody: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  subsectionList: {
    gap: 12,
  },
  subCard: {
    padding: 12,
    gap: 8,
  },
  subCardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  helperText: {
    fontSize: 15,
    lineHeight: 22,
  },
  monoText: {
    fontSize: 13,
    lineHeight: 20,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchInfo: {
    flex: 1,
    gap: 2,
  },
  switchTitle: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 22,
  },
  grid2x2: {
    gap: 10,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 10,
  },
  gridCell: {
    flex: 1,
    minHeight: 48,
  },
  feedbackText: {
    fontSize: 13,
    fontWeight: '600',
  },
  logRow: {
    borderTopWidth: 1,
    paddingTop: 6,
    gap: 2,
  },
  logCategory: {
    fontSize: 12,
    fontWeight: '700',
  },
  logMessage: {
    fontSize: 13,
    lineHeight: 19,
  },
  footerActions: {
    marginTop: 18,
    gap: 12,
  },
  logoutActionBtn: {
    width: '100%',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  logoutActionBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#DC2626',
  },
  adminEntryCard: {
    marginTop: 14,
    padding: 14,
    gap: 10,
    backgroundColor: '#FCE8E6',
    borderWidth: 1,
    borderColor: '#F5C2C0',
    borderRadius: 20,
    elevation: 0,
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowRadius: 0,
  },
  adminEntryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  adminEntryTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#8C1D18',
  },
  pwdFieldGroup: {
    gap: 5,
  },
  pwdLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  pwdInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    minHeight: 46,
    gap: 9,
  },
  pwdInput: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 9,
  },
  pwdFeedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderWidth: 1,
    gap: 8,
  },
  pwdFeedbackText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
});

export default SettingsModal;
