import { FontAwesome6 } from '@expo/vector-icons';
import * as Location from 'expo-location';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  KeyboardAvoidingView,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  UIManager,
  View,
} from 'react-native';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SharedStyles } from '../../components/StyleSheet/Styles';
import { SaveButton, SecondaryButton } from '../../components/common/Buttons';
import { useAppSettings } from '../context/AppSettingsContext';
import { reverseGeocodeCoordinate } from '../services/geocodingService';
import {
  PROBLEM_TYPE_OPTIONS,
  SEVERITY_OPTIONS,
  recordLocalDailyActivity,
} from '../services/gamificationService';
import { deletePotholePhotos } from '../services/potholeMediaService';
import { potholeRepository } from '../services/potholeRepository';
import { hapticSelection, hapticSuccess } from '../utils/haptics';
import { useShakeAnimation } from '../utils/motion';

export function NewReportModal({
  visible,
  capturedMedia,
  session,
  initialAnonymous,
  fallbackCoords,
  onClose,
  onRetakePhoto,
  onBackToReview,
  onReportPublished,
}) {
  const insets = useSafeAreaInsets();
  const {
    colors,
    radiusCard,
    radiusInput,
    borderWidth,
    cardShadow,
    typography,
    notifyDataRestored,
  } = useAppSettings();

  const [coords, setCoords] = useState(capturedMedia?.capturedCoords || fallbackCoords || null);
  const [gpsLockedAtShutter, setGpsLockedAtShutter] = useState(
    Boolean(
      capturedMedia?.capturedCoords &&
        Number.isFinite(capturedMedia.capturedCoords.latitude) &&
        Number.isFinite(capturedMedia.capturedCoords.longitude)
    )
  );
  const [gpsLoading, setGpsLoading] = useState(false);
  const [streetAddress, setStreetAddress] = useState('');
  const [problemType, setProblemType] = useState('pothole');
  const [severity, setSeverity] = useState('medium');
  const [comment, setComment] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(Boolean(initialAnonymous));
  const [anonToastMsg, setAnonToastMsg] = useState('');
  const [privacyConfirmed, setPrivacyConfirmed] = useState(Boolean(capturedMedia?.privacyConfirmed));
  const [saving, setSaving] = useState(false);
  const [publishStatus, setPublishStatus] = useState('idle');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const anonToastTimerRef = useRef(null);
  const successTimerRef = useRef(null);
  const { shakeStyle, triggerShake } = useShakeAnimation();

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
      if (successTimerRef.current) {
        clearTimeout(successTimerRef.current);
      }
    };
  }, []);

  const topSafePadding =
    Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 12) + 8;

  useEffect(() => {
    if (!visible) return;

    let active = true;
    setComment('');
    setProblemType('pothole');
    setSeverity('medium');
    setErrorMsg('');
    setAnonToastMsg('');
    setPublishStatus('idle');
    setUploadProgress(0);
    setIsAnonymous(Boolean(initialAnonymous));
    setPrivacyConfirmed(Boolean(capturedMedia?.privacyConfirmed));
    setStreetAddress('');

    const shutterCoords =
      capturedMedia?.capturedCoords &&
      Number.isFinite(capturedMedia.capturedCoords.latitude) &&
      Number.isFinite(capturedMedia.capturedCoords.longitude)
        ? capturedMedia.capturedCoords
        : null;

    async function capturePreciseGpsAndStreet() {
      setGpsLoading(true);

      // Se o GPS já foi capturado no momento exato do clique na foto, trava essas coordenadas
      if (shutterCoords) {
        setCoords(shutterCoords);
        setGpsLockedAtShutter(true);
        const addr = await reverseGeocodeCoordinate(
          shutterCoords.latitude,
          shutterCoords.longitude
        );
        if (active) {
          setStreetAddress(addr.formattedAddress || '');
          setGpsLoading(false);
        }
        return;
      }

      setGpsLockedAtShutter(false);
      setCoords(fallbackCoords || null);
      let resolvedCoords = fallbackCoords || null;

      try {
        const highPos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        if (highPos?.coords) {
          resolvedCoords = {
            latitude: highPos.coords.latitude,
            longitude: highPos.coords.longitude,
          };
        }
      } catch {
        try {
          const balancedPos = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          if (balancedPos?.coords) {
            resolvedCoords = {
              latitude: balancedPos.coords.latitude,
              longitude: balancedPos.coords.longitude,
            };
          }
        } catch {
          // Mantém fallbackCoords
        }
      }

      if (!active) return;
      setCoords(resolvedCoords);

      if (resolvedCoords) {
        const addr = await reverseGeocodeCoordinate(
          resolvedCoords.latitude,
          resolvedCoords.longitude
        );
        if (active) {
          setStreetAddress(addr.formattedAddress || '');
        }
      }

      if (active) {
        setGpsLoading(false);
      }
    }

    capturePreciseGpsAndStreet();
    return () => {
      active = false;
    };
  }, [visible, initialAnonymous, fallbackCoords, capturedMedia]);

  const handleDismiss = async () => {
    if (saving) return;
    if (capturedMedia) {
      await deletePotholePhotos(capturedMedia.thumbUri, capturedMedia.fullUri);
    }
    onClose();
  };

  const previewUri = capturedMedia?.fullUri || capturedMedia?.thumbUri;
  const hasValidCoords = Boolean(
    coords && Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)
  );
  const publishDisabledReason = !previewUri
    ? 'Capture uma foto do problema antes de publicar.'
    : gpsLoading || !hasValidCoords
      ? 'Aguardando confirmação da localização GPS...'
      : !privacyConfirmed
        ? 'Marque a confirmação de privacidade acima para liberar a publicação.'
        : '';

  const handlePublish = async () => {
    if (saving || publishStatus === 'success') return;
    setErrorMsg('');

    const trimmedComment = comment.trim();

    if (!previewUri) {
      setErrorMsg('Capture uma foto do problema na via antes de publicar.');
      triggerShake();
      return;
    }

    if (!hasValidCoords) {
      setErrorMsg('Aguarde a confirmação do GPS ou tente novamente.');
      triggerShake();
      return;
    }

    if (!privacyConfirmed) {
      setErrorMsg('Confirme que a foto respeita as diretrizes de privacidade antes de publicar.');
      triggerShake();
      return;
    }

    setSaving(true);
    setPublishStatus('loading');
    setUploadProgress(5);
    try {
      const created = await potholeRepository.createReport({
        latitude: coords.latitude,
        longitude: coords.longitude,
        streetAddress: streetAddress.trim() || 'Via localizada por GPS',
        problemType,
        severity,
        comment: trimmedComment,
        isAnonymous,
        authorNickname: session?.nickname || 'Cidadão',
        authorUserId: session?.userId || null,
        isDemoSession: Boolean(session?.isDemo),
        thumbUri: capturedMedia?.thumbUri,
        fullUri: capturedMedia?.fullUri,
        thumbBase64: capturedMedia?.thumbBase64,
        fullBase64: capturedMedia?.fullBase64,
        onUploadProgress: (pct) => setUploadProgress(pct),
      });

      setUploadProgress(100);
      setPublishStatus('success');
      hapticSuccess();
      recordLocalDailyActivity(session?.userId);
      notifyDataRestored();
      successTimerRef.current = setTimeout(() => {
        successTimerRef.current = null;
        setPublishStatus('idle');
        onReportPublished(created);
      }, 280);
    } catch (err) {
      setPublishStatus('idle');
      setUploadProgress(0);
      setErrorMsg(err?.message || 'Não foi possível publicar o relato.');
      triggerShake();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleDismiss}>
      <KeyboardAvoidingView
        style={[
          styles.root,
          {
            backgroundColor: colors.background,
            paddingTop: topSafePadding,
            paddingBottom: Math.max(12, insets.bottom),
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[SharedStyles.contentContainer, styles.header]}>
          <View style={styles.headerLeft}>
            <FontAwesome6 name="road-circle-exclamation" size={18} color={colors.primary} />
            <Text style={[styles.headerTitle, { color: colors.text }]}>
              Novo Relato de Problema na Via
            </Text>
          </View>
          <Pressable
            onPress={handleDismiss}
            disabled={saving}
            hitSlop={10}
            style={[styles.closeBtn, { backgroundColor: colors.surfaceMuted }]}
          >
            <FontAwesome6 name="xmark" size={16} color={colors.text} />
          </Pressable>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[SharedStyles.contentContainer, styles.scrollBody]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Prévia compacta da foto capturada */}
          {previewUri ? (
            <View
              style={[
                styles.photoCard,
                cardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  borderWidth,
                  borderRadius: radiusCard,
                },
              ]}
            >
              <View style={styles.photoCompactRow}>
                <Image
                  source={{ uri: previewUri }}
                  style={[styles.photoThumbCompact, { borderRadius: radiusInput }]}
                  resizeMode="cover"
                />
                <View style={styles.photoCompactInfo}>
                  <View style={[styles.badgePill, { backgroundColor: colors.successSoft }]}>
                    <FontAwesome6 name="circle-check" size={12} color={colors.success} />
                    <Text style={[styles.badgeText, { color: colors.success }]}>
                      Foto pronta
                    </Text>
                  </View>
                  <SecondaryButton
                    compact
                    label="Tirar Outra"
                    icon="camera"
                    onPress={onRetakePhoto}
                    disabled={saving}
                  />
                </View>
              </View>
            </View>
          ) : null}

          {/* Localização GPS e Rua editável */}
          <View
            style={[
              styles.sectionCard,
              cardShadow,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderWidth,
                borderRadius: radiusCard,
              },
            ]}
          >
            <View style={styles.gpsStatusRow}>
              {gpsLoading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <FontAwesome6
                  name={gpsLockedAtShutter ? 'lock' : 'location-crosshairs'}
                  size={14}
                  color={colors.success}
                />
              )}
              <Text style={[styles.gpsStatusText, { color: colors.text }]}>
                {gpsLoading
                  ? gpsLockedAtShutter
                    ? 'Localização GPS travada na foto — buscando endereço...'
                    : 'Capturando GPS exato...'
                  : gpsLockedAtShutter
                    ? 'Localização GPS travada no momento da foto'
                    : 'Localização GPS confirmada'}
              </Text>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Rua ou Ponto de Referência
              </Text>
              <View
                style={[
                  styles.inputBox,
                  {
                    backgroundColor: colors.inputBackground,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusInput,
                  },
                ]}
              >
                <FontAwesome6 name="location-dot" size={14} color={colors.textMuted} />
                <TextInput
                  value={streetAddress}
                  onChangeText={setStreetAddress}
                  placeholder="Ex.: Av. Paulista, próximo ao nº 1000"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.singleLineInput, { color: colors.text }]}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Tipo de Problema
              </Text>
              <View style={styles.chipGrid}>
                {PROBLEM_TYPE_OPTIONS.map((opt) => {
                  const active = problemType === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => {
                        hapticSelection();
                        setProblemType(opt.id);
                      }}
                      style={[
                        styles.selectChip,
                        {
                          backgroundColor: active ? colors.accentSoft : colors.inputBackground,
                          borderColor: active ? colors.primary : colors.border,
                          borderWidth,
                          borderRadius: radiusInput,
                        },
                      ]}
                    >
                      <FontAwesome6
                        name={opt.icon}
                        size={13}
                        color={active ? colors.primary : colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.selectChipText,
                          { color: active ? colors.primary : colors.text },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Gravidade na Via
              </Text>
              <View style={styles.severityRow}>
                {SEVERITY_OPTIONS.map((opt) => {
                  const active = severity === opt.id;
                  const tone = colors[opt.colorKey] || colors.primary;
                  const toneSoft =
                    opt.colorKey === 'success'
                      ? colors.successSoft
                      : opt.colorKey === 'danger'
                        ? colors.dangerSoft
                        : colors.accentSoft;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => {
                        hapticSelection();
                        setSeverity(opt.id);
                      }}
                      style={[
                        styles.severityChip,
                        {
                          backgroundColor: active ? toneSoft : colors.inputBackground,
                          borderColor: active ? tone : colors.border,
                          borderWidth,
                          borderRadius: radiusInput,
                        },
                      ]}
                    >
                      <FontAwesome6
                        name={opt.icon}
                        size={13}
                        color={active ? tone : colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.selectChipText,
                          { color: active ? tone : colors.text },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Comentário sobre o problema na via (opcional)
                </Text>
                <Text
                  style={[
                    styles.charCount,
                    { color: colors.textMuted, fontVariant: typography.fontVariant },
                  ]}
                >
                  {comment.length}/280
                </Text>
              </View>
              <TextInput
                value={comment}
                onChangeText={setComment}
                placeholder="Opcional: descreva tamanho, faixa ou ponto de atenção na via"
                placeholderTextColor={colors.textMuted}
                multiline
                maxLength={280}
                textAlignVertical="top"
                style={[
                  styles.multiLineInput,
                  {
                    backgroundColor: colors.inputBackground,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusInput,
                    color: colors.text,
                  },
                ]}
              />
            </View>
          </View>

          {/* Switch de publicação anônima (LGPD) */}
          <View
            style={[
              styles.sectionCard,
              cardShadow,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderWidth,
                borderRadius: radiusCard,
              },
            ]}
          >
            <View style={styles.switchRow}>
              <View style={[styles.switchIconWrap, { backgroundColor: colors.accentSoft }]}>
                <FontAwesome6 name="user-secret" size={16} color={colors.primary} />
              </View>
              <View style={styles.switchInfo}>
                <Text style={[styles.switchTitle, { color: colors.text }]}>
                  Publicar de forma anônima
                </Text>
                <Text style={[styles.switchSubtitle, { color: colors.textSecondary }]}>
                  Oculta seu apelido para o público ('Usuário Anônimo').
                </Text>
              </View>
              <Switch
                value={isAnonymous}
                onValueChange={(nextVal) => {
                  LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                  if (nextVal && !isAnonymous) {
                    triggerAnonToast();
                  } else if (!nextVal) {
                    setAnonToastMsg('');
                  }
                  setIsAnonymous(nextVal);
                }}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>

            {isAnonymous ? (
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
                  Aviso de transparência: sua identidade continua visível apenas para administradores
                  do sistema para prevenção de abusos e moderação.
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
          </View>

          {/* Confirmação de privacidade (exibida apenas se não confirmada na revisão da foto) */}
          {!capturedMedia?.privacyConfirmed ? (
            <Pressable
              onPress={() => {
                hapticSelection();
                setPrivacyConfirmed((v) => !v);
              }}
              style={[
                styles.privacyCheckCard,
                {
                  backgroundColor: privacyConfirmed ? colors.successSoft : colors.surfaceMuted,
                  borderColor: privacyConfirmed ? colors.success : colors.border,
                  borderWidth: 1,
                  borderRadius: radiusInput,
                },
              ]}
            >
              <FontAwesome6
                name={privacyConfirmed ? 'square-check' : 'square'}
                size={18}
                color={privacyConfirmed ? colors.success : colors.textSecondary}
              />
              <Text style={[styles.privacyCheckText, { color: colors.text }]}>
                Confirmo que a foto mostra apenas o problema na via e não contém rostos, crianças,
                placas de veículos, números de casas ou conteúdo impróprio.
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>

        <View
          style={[
            SharedStyles.contentContainer,
            styles.pinnedFooter,
            {
              backgroundColor: colors.background,
              borderTopColor: colors.border,
            },
          ]}
        >
          {errorMsg ? (
            <Animated.View
              style={[
                styles.errorBanner,
                shakeStyle,
                {
                  backgroundColor: colors.dangerSoft,
                  borderColor: colors.danger,
                  borderWidth: 1,
                  borderRadius: radiusInput,
                },
              ]}
            >
              <FontAwesome6 name="circle-exclamation" size={15} color={colors.danger} />
              <Text style={[styles.errorText, { color: colors.dangerText }]}>{errorMsg}</Text>
            </Animated.View>
          ) : null}

          {saving ? (
            <View
              style={[
                styles.uploadProgressBox,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderRadius: radiusInput,
                },
              ]}
            >
              <View style={styles.uploadProgressHeader}>
                <Text style={[styles.uploadProgressLabel, { color: colors.text }]}>
                  Enviando foto do relato...
                </Text>
                <Text
                  style={[
                    styles.uploadProgressPct,
                    { color: colors.primary, fontVariant: typography.fontVariant },
                  ]}
                >
                  {uploadProgress}%
                </Text>
              </View>
              <View style={[styles.uploadProgressTrack, { backgroundColor: colors.border }]}>
                <View
                  style={[
                    styles.uploadProgressFill,
                    {
                      width: `${Math.max(4, Math.min(100, uploadProgress))}%`,
                      backgroundColor: colors.primary,
                    },
                  ]}
                />
              </View>
            </View>
          ) : publishDisabledReason ? (
            <View
              style={[
                styles.disabledHintBox,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderRadius: radiusInput,
                },
              ]}
            >
              <FontAwesome6 name="circle-info" size={13} color={colors.textSecondary} />
              <Text style={[styles.disabledHintText, { color: colors.textSecondary }]}>
                {publishDisabledReason}
              </Text>
            </View>
          ) : null}

          <View style={styles.footerButtons}>
            <SecondaryButton
              label="Voltar"
              icon="arrow-left"
              onPress={onBackToReview || onRetakePhoto}
              disabled={saving}
              style={styles.footerBtn}
            />
            <SaveButton
              label="Publicar Relato"
              icon="check"
              onPress={handlePublish}
              status={publishStatus}
              successLabel="Publicado!"
              disabled={Boolean(publishDisabledReason) || saving}
              style={styles.footerBtn}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '700',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: {
    flex: 1,
  },
  scrollBody: {
    gap: 12,
    paddingBottom: 16,
  },
  photoCard: {
    padding: 10,
  },
  photoCompactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  photoThumbCompact: {
    width: 64,
    height: 64,
  },
  photoCompactInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    gap: 6,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  privacyCheckCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 12,
    gap: 10,
  },
  privacyCheckText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
  },
  sectionCard: {
    padding: 14,
    gap: 12,
  },
  gpsStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  gpsStatusText: {
    fontSize: 13,
    fontWeight: '600',
  },
  fieldGroup: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  charCount: {
    fontSize: 11,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    minHeight: 46,
    gap: 9,
  },
  singleLineInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 8,
  },
  multiLineInput: {
    minHeight: 84,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    lineHeight: 20,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  switchIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchInfo: {
    flex: 1,
    gap: 2,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  switchSubtitle: {
    fontSize: 12,
    lineHeight: 17,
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
    fontSize: 12,
    lineHeight: 17,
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
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 9,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  uploadProgressBox: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 7,
  },
  uploadProgressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  uploadProgressLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  uploadProgressPct: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  uploadProgressTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  uploadProgressFill: {
    height: '100%',
    borderRadius: 999,
  },
  disabledHintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
    gap: 8,
  },
  disabledHintText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  pinnedFooter: {
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 8,
  },
  footerButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  footerBtn: {
    flex: 1,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  selectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    minHeight: 44,
  },
  severityRow: {
    flexDirection: 'row',
    gap: 8,
  },
  severityChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 8,
  },
  selectChipText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});

export default NewReportModal;
