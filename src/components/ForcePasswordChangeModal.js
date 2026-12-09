import { FontAwesome6 } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PrimaryButton, SecondaryButton } from '../../components/common/Buttons';
import { useAppSettings } from '../context/AppSettingsContext';
import { authService } from '../services/authService';
import { hapticSuccess } from '../utils/haptics';
import { useModalScaleIn, useShakeAnimation } from '../utils/motion';

export function ForcePasswordChangeModal({
  visible,
  onCompleted,
  onLogout,
}) {
  const isWeb = Platform.OS === 'web';
  const { colors, isDark, radiusCard, radiusInput, borderWidth, cardShadow } = useAppSettings();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitStatus, setSubmitStatus] = useState('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const completeTimerRef = useRef(null);
  const { animatedCardStyle } = useModalScaleIn(visible);
  const { shakeStyle, triggerShake } = useShakeAnimation();

  useEffect(() => {
    if (!visible) {
      if (completeTimerRef.current) {
        clearTimeout(completeTimerRef.current);
        completeTimerRef.current = null;
      }
      setNewPassword('');
      setConfirmPassword('');
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setBusy(false);
      setSubmitStatus('idle');
      setErrorMsg('');
    }
    return () => {
      if (completeTimerRef.current) {
        clearTimeout(completeTimerRef.current);
        completeTimerRef.current = null;
      }
    };
  }, [visible]);

  const amberBg = isDark ? 'rgba(217, 119, 6, 0.22)' : '#FEF3C7';
  const amberBorder = isDark ? 'rgba(251, 191, 36, 0.5)' : '#F59E0B';
  const amberAccent = isDark ? '#FBBF24' : '#B45309';

  const handleSubmit = async () => {
    if (busy) return;
    setErrorMsg('');

    const rawNext = String(newPassword || '');
    const rawConfirm = String(confirmPassword || '');

    if (rawNext.length < 6) {
      setErrorMsg('A nova senha deve ter pelo menos 6 caracteres.');
      triggerShake();
      return;
    }
    if (rawNext !== rawConfirm) {
      setErrorMsg('As senhas digitadas não coincidem.');
      triggerShake();
      return;
    }

    setBusy(true);
    setSubmitStatus('loading');
    try {
      await authService.completeForcedPasswordChange(rawNext);
      hapticSuccess();
      setSubmitStatus('success');
      completeTimerRef.current = setTimeout(() => {
        completeTimerRef.current = null;
        setSubmitStatus('idle');
        onCompleted?.();
      }, 280);
    } catch (err) {
      setSubmitStatus('idle');
      setErrorMsg(err?.message || 'Não foi possível atualizar sua senha. Tente novamente.');
      triggerShake();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {}}
    >
      <View style={styles.backdrop}>
        <Animated.View
          style={[
            styles.card,
            cardShadow,
            animatedCardStyle,
            shakeStyle,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusCard,
              maxHeight: isWeb ? '88dvh' : '86%',
            },
          ]}
        >
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: amberBg, borderColor: amberBorder },
            ]}
          >
            <FontAwesome6 name="shield-halved" size={26} color={amberAccent} />
          </View>

          <Text style={[styles.title, { color: colors.text }]}>
            Atualização de Senha Obrigatória
          </Text>

          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Um administrador solicitou que você defina uma nova senha pessoal antes de continuar
              acessando o mapa do Olho na Via.
            </Text>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Nova senha (mín. 6 caracteres)
              </Text>
              <View
                style={[
                  styles.inputWrap,
                  {
                    backgroundColor: colors.inputBackground,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusInput,
                  },
                ]}
              >
                <FontAwesome6 name="lock" size={14} color={colors.textMuted} />
                <TextInput
                  value={newPassword}
                  onChangeText={setNewPassword}
                  placeholder="Digite sua nova senha"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry={!showNewPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!busy}
                  style={[styles.input, { color: colors.text }]}
                />
                <Pressable
                  onPress={() => setShowNewPassword((v) => !v)}
                  hitSlop={8}
                  accessibilityLabel="Mostrar ou ocultar nova senha"
                >
                  <FontAwesome6
                    name={showNewPassword ? 'eye-slash' : 'eye'}
                    size={15}
                    color={colors.textMuted}
                  />
                </Pressable>
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Confirmar nova senha
              </Text>
              <View
                style={[
                  styles.inputWrap,
                  {
                    backgroundColor: colors.inputBackground,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusInput,
                  },
                ]}
              >
                <FontAwesome6 name="lock" size={14} color={colors.textMuted} />
                <TextInput
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Repita sua nova senha"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry={!showConfirmPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!busy}
                  onSubmitEditing={handleSubmit}
                  style={[styles.input, { color: colors.text }]}
                />
                <Pressable
                  onPress={() => setShowConfirmPassword((v) => !v)}
                  hitSlop={8}
                  accessibilityLabel="Mostrar ou ocultar confirmação de senha"
                >
                  <FontAwesome6
                    name={showConfirmPassword ? 'eye-slash' : 'eye'}
                    size={15}
                    color={colors.textMuted}
                  />
                </Pressable>
              </View>
            </View>

            {errorMsg ? (
              <View
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: colors.dangerSoft,
                    borderColor: colors.danger,
                    borderRadius: radiusInput,
                  },
                ]}
              >
                <FontAwesome6 name="triangle-exclamation" size={13} color={colors.danger} />
                <Text style={[styles.errorText, { color: colors.danger }]}>{errorMsg}</Text>
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.actionsColumn}>
            <PrimaryButton
              label="Salvar Nova Senha e Continuar"
              icon="check"
              status={submitStatus}
              successLabel="Senha atualizada!"
              disabled={busy}
              onPress={handleSubmit}
            />
            {typeof onLogout === 'function' ? (
              <SecondaryButton
                compact
                label="Sair da conta"
                icon="right-from-bracket"
                disabled={busy}
                onPress={onLogout}
              />
            ) : null}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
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
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  scrollArea: {
    width: '100%',
    flexShrink: 1,
  },
  scrollContent: {
    gap: 12,
    paddingVertical: 2,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 19.5,
    textAlign: 'center',
  },
  fieldGroup: {
    width: '100%',
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    minHeight: 48,
    gap: 10,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 10,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 17,
  },
  actionsColumn: {
    width: '100%',
    gap: 10,
    marginTop: 4,
  },
});

export default ForcePasswordChangeModal;
