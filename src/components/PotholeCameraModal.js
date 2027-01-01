import { FontAwesome6 } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SharedStyles } from '../../components/StyleSheet/Styles';
import {
  CancelButton,
  PrimaryButton,
} from '../../components/common/Buttons';
import { useAppSettings } from '../context/AppSettingsContext';
import { recordAppErrorLog } from '../services/diagnosticLogService';
import { verifyCapturedPhotoSafety } from '../services/photoSafetyService';
import { deleteTempPhoto } from '../services/potholeMediaService';
import { playCameraShutterSound } from '../services/soundEffectsService';
import { canCapturePotholePhotos } from '../utils/devicePlatform';
import { hapticSelection } from '../utils/haptics';
import { USE_NATIVE_DRIVER, useReducedMotion } from '../utils/motion';
import { PhotoReviewModal } from './PhotoReviewModal';

const SHUTTER_GPS_TIMEOUT_MS = 4500;
const PRIVACY_NOTICE_DAILY_KEY = '@olho_na_via_privacy_notice_day';

function getLocalDayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
const FOCUS_RING_SIZE = 72;
const FOCUS_PULSE_DURATION_MS = 850;
const FOCUS_INDICATOR_VISIBLE_MS = 950;
const WEB_ACCESS_URL = 'https://ernanemoraes.github.io/Olho-na-Via/';
const WEB_ACCESS_QR_ROWS = [
  '11111110010001001111101111111',
  '10000010110111111010101000001',
  '10111010011100011001101011101',
  '10111010110101100100001011101',
  '10111010001010000001101011101',
  '10000010101000011000001000001',
  '11111110101010101010101111111',
  '00000000000010101011100000000',
  '11111011111011000101010101010',
  '11110101010001001111011110001',
  '01111110010110110010101110000',
  '11100001111100110011011011010',
  '11101011010100100100100001100',
  '00010100001010101001111110001',
  '00000110011001110000100001100',
  '11111000100010011000100100010',
  '10010111111011100100000001100',
  '10111000110001001011111110101',
  '10001011001110011110101000100',
  '10100001001100101010000010010',
  '10000010010101100110111110111',
  '00000000100010011110100011111',
  '11111110111000011101101011100',
  '10000010001010101011100010001',
  '10111010111011000100111110111',
  '10111010100001000110100101111',
  '10111010100111111010011111110',
  '10000010101100101001101111010',
  '11111110110110000101001110100',
];

function normalizeFallbackCoords(fallbackCoords) {
  if (
    fallbackCoords &&
    Number.isFinite(fallbackCoords.latitude) &&
    Number.isFinite(fallbackCoords.longitude)
  ) {
    return {
      latitude: fallbackCoords.latitude,
      longitude: fallbackCoords.longitude,
      accuracy: Number.isFinite(fallbackCoords.accuracy) ? fallbackCoords.accuracy : null,
      capturedAt: new Date().toISOString(),
      isFallback: true,
    };
  }
  return null;
}

async function captureFreshShutterCoords(fallbackCoords) {
  const capturedAt = new Date().toISOString();

  if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      try {
        const pos = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (res) => resolve(res),
            (err) => reject(err),
            {
              enableHighAccuracy: true,
              maximumAge: 0,
              timeout: SHUTTER_GPS_TIMEOUT_MS,
            }
          );
        });
        if (
          pos?.coords &&
          Number.isFinite(pos.coords.latitude) &&
          Number.isFinite(pos.coords.longitude)
        ) {
          return {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
            capturedAt,
            isFallback: false,
          };
        }
      } catch {
        // Retorna fallback se Web Geolocation falhar ou exceder tempo limite
      }
    }
    return normalizeFallbackCoords(fallbackCoords);
  }

  try {
    let permissionStatus = (await Location.getForegroundPermissionsAsync())?.status;
    if (permissionStatus !== 'granted') {
      permissionStatus = (await Location.requestForegroundPermissionsAsync())?.status;
    }
    if (permissionStatus === 'granted') {
      const freshPos = await Promise.race([
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('SHUTTER_GPS_TIMEOUT')), SHUTTER_GPS_TIMEOUT_MS)
        ),
      ]);

      if (
        freshPos?.coords &&
        Number.isFinite(freshPos.coords.latitude) &&
        Number.isFinite(freshPos.coords.longitude)
      ) {
        return {
          latitude: freshPos.coords.latitude,
          longitude: freshPos.coords.longitude,
          accuracy: Number.isFinite(freshPos.coords.accuracy) ? freshPos.coords.accuracy : null,
          capturedAt,
          isFallback: false,
        };
      }
    }
  } catch {
    // Usa última coordenada conhecida como fallback caso o GPS demore no clique
  }

  return normalizeFallbackCoords(fallbackCoords);
}

function getActiveWebVideoTrack() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  const videos = document.querySelectorAll('video');
  for (const video of videos) {
    const stream = video?.srcObject;
    if (stream && typeof stream.getVideoTracks === 'function') {
      const tracks = stream.getVideoTracks();
      const liveTrack = tracks.find((t) => t && t.readyState === 'live');
      if (liveTrack) return liveTrack;
    }
  }
  return null;
}

export function PotholeCameraModal({
  visible,
  onClose,
  onPhotoConfirmed,
  fallbackCoords = null,
  initialReviewPhoto = null,
  guideText = 'Enquadre o problema na via',
  previewTitle = 'Revisar Foto do Problema',
}) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const {
    colors,
    isDark,
    radiusCard,
    radiusButton,
    radiusInput,
    borderWidth,
    cardShadow,
    appSoundsEnabled,
  } = useAppSettings();

  const cameraRef = useRef(null);
  const hasRequestedPermissionRef = useRef(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [facing] = useState('back');
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [noticeAccepted, setNoticeAccepted] = useState(false);
  const [checkingDailyNotice, setCheckingDailyNotice] = useState(true);
  const [flashEnabled, setFlashEnabled] = useState(false);
  const [webTorchSupported, setWebTorchSupported] = useState(false);
  const [cameraSoundOn, setCameraSoundOn] = useState(Boolean(appSoundsEnabled));
  const [isCapturingPhoto, setIsCapturingPhoto] = useState(false);
  const [checkingSafety, setCheckingSafety] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const isWeb = Platform.OS === 'web';
  const idleAutofocusMode = isWeb ? 'on' : 'off';
  const activeAutofocusMode = isWeb ? 'singleShot' : 'on';
  const reducedMotion = useReducedMotion();

  const [autofocusMode, setAutofocusMode] = useState(idleAutofocusMode);
  const [focusIndicator, setFocusIndicator] = useState(null);
  const [isFocusing, setIsFocusing] = useState(false);

  const cameraLayoutRef = useRef({ width: 0, height: 0 });
  const focusResetTimerRef = useRef(null);
  const focusRetriggerTimerRef = useRef(null);
  const focusHideTimerRef = useRef(null);
  const focusAnimRef = useRef(null);
  const focusRingScale = useRef(new Animated.Value(1)).current;
  const focusRingOpacity = useRef(new Animated.Value(0)).current;

  const isDesktopBlocked = !canCapturePotholePhotos();
  const topSafeOffset =
    Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 12) + 8;

  const clearFocusState = useCallback(() => {
    if (focusResetTimerRef.current) {
      clearTimeout(focusResetTimerRef.current);
      focusResetTimerRef.current = null;
    }
    if (focusRetriggerTimerRef.current) {
      clearTimeout(focusRetriggerTimerRef.current);
      focusRetriggerTimerRef.current = null;
    }
    if (focusHideTimerRef.current) {
      clearTimeout(focusHideTimerRef.current);
      focusHideTimerRef.current = null;
    }
    if (focusAnimRef.current) {
      focusAnimRef.current.stop();
      focusAnimRef.current = null;
    }
    focusRingOpacity.setValue(0);
    focusRingScale.setValue(1);
    setFocusIndicator(null);
    setIsFocusing(false);
    setAutofocusMode(idleAutofocusMode);
  }, [focusRingOpacity, focusRingScale, idleAutofocusMode]);

  useEffect(() => clearFocusState, [clearFocusState]);

  const handleCameraLayout = useCallback((event) => {
    const { width, height } = event?.nativeEvent?.layout || {};
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      cameraLayoutRef.current = { width, height };
    }
  }, []);

  const handleTapToFocus = useCallback(
    (event) => {
      if (!isCameraReady || isCapturingPhoto || checkingSafety) return;

      const containerWidth = cameraLayoutRef.current.width || windowWidth;
      const containerHeight = cameraLayoutRef.current.height || windowHeight;
      const ne = event?.nativeEvent || {};

      let tapX = typeof ne.locationX === 'number' ? ne.locationX : undefined;
      let tapY = typeof ne.locationY === 'number' ? ne.locationY : undefined;

      if (tapX === undefined || tapY === undefined) {
        if (typeof ne.offsetX === 'number' && typeof ne.offsetY === 'number') {
          tapX = ne.offsetX;
          tapY = ne.offsetY;
        } else if (typeof ne.pageX === 'number' && typeof ne.pageY === 'number') {
          tapX = ne.pageX;
          tapY = ne.pageY;
        } else if (typeof ne.clientX === 'number' && typeof ne.clientY === 'number') {
          tapX = ne.clientX;
          tapY = ne.clientY;
        }
      }

      const margin = FOCUS_RING_SIZE / 2 + 8;
      const clampedX = Math.max(
        margin,
        Math.min(containerWidth - margin, Number.isFinite(tapX) ? tapX : containerWidth / 2)
      );
      const clampedY = Math.max(
        margin,
        Math.min(containerHeight - margin, Number.isFinite(tapY) ? tapY : containerHeight / 2)
      );

      hapticSelection();

      if (focusResetTimerRef.current) {
        clearTimeout(focusResetTimerRef.current);
        focusResetTimerRef.current = null;
      }
      if (focusRetriggerTimerRef.current) {
        clearTimeout(focusRetriggerTimerRef.current);
        focusRetriggerTimerRef.current = null;
      }
      if (focusHideTimerRef.current) {
        clearTimeout(focusHideTimerRef.current);
        focusHideTimerRef.current = null;
      }
      if (focusAnimRef.current) {
        focusAnimRef.current.stop();
        focusAnimRef.current = null;
      }

      setIsFocusing(true);
      setFocusIndicator({ x: clampedX, y: clampedY, key: Date.now() });

      setAutofocusMode((current) => {
        if (current === activeAutofocusMode) {
          focusRetriggerTimerRef.current = setTimeout(() => {
            focusRetriggerTimerRef.current = null;
            setAutofocusMode(activeAutofocusMode);
          }, 40);
          return idleAutofocusMode;
        }
        return activeAutofocusMode;
      });

      focusResetTimerRef.current = setTimeout(() => {
        focusResetTimerRef.current = null;
        setAutofocusMode(idleAutofocusMode);
        setIsFocusing(false);
      }, FOCUS_PULSE_DURATION_MS);

      if (reducedMotion) {
        focusRingScale.setValue(1);
        focusRingOpacity.setValue(1);
        focusHideTimerRef.current = setTimeout(() => {
          focusHideTimerRef.current = null;
          focusRingOpacity.setValue(0);
          setFocusIndicator(null);
        }, FOCUS_INDICATOR_VISIBLE_MS);
        return;
      }

      focusRingScale.setValue(1.38);
      focusRingOpacity.setValue(0);

      const anim = Animated.sequence([
        Animated.parallel([
          Animated.timing(focusRingScale, {
            toValue: 1,
            duration: 180,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(focusRingOpacity, {
            toValue: 1,
            duration: 150,
            easing: Easing.out(Easing.quad),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
        Animated.timing(focusRingScale, {
          toValue: 0.94,
          duration: 110,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(focusRingScale, {
          toValue: 1,
          duration: 110,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.delay(450),
        Animated.timing(focusRingOpacity, {
          toValue: 0,
          duration: 220,
          easing: Easing.in(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]);

      focusAnimRef.current = anim;
      anim.start(({ finished }) => {
        if (focusAnimRef.current === anim) {
          focusAnimRef.current = null;
        }
        if (finished) {
          setFocusIndicator(null);
        }
      });
    },
    [
      activeAutofocusMode,
      checkingSafety,
      focusRingOpacity,
      focusRingScale,
      idleAutofocusMode,
      isCameraReady,
      isCapturingPhoto,
      reducedMotion,
      windowHeight,
      windowWidth,
    ]
  );

  useEffect(() => {
    if (!visible) {
      hasRequestedPermissionRef.current = false;
      clearFocusState();
      setCapturedPhoto(null);
      setIsCameraReady(false);
      setNoticeAccepted(false);
      setCheckingDailyNotice(true);
      setFlashEnabled(false);
      setWebTorchSupported(false);
      setCameraSoundOn(Boolean(appSoundsEnabled));
      setIsCapturingPhoto(false);
      setCheckingSafety(false);
      setErrorMsg('');
      return;
    }

    setCameraSoundOn(Boolean(appSoundsEnabled));

    if (initialReviewPhoto?.uri) {
      setCapturedPhoto(initialReviewPhoto);
      setNoticeAccepted(true);
      setCheckingDailyNotice(false);
      setErrorMsg('');
      return;
    }

    let isMounted = true;
    const todayKey = getLocalDayKey();
    AsyncStorage.getItem(PRIVACY_NOTICE_DAILY_KEY)
      .then((savedDay) => {
        if (!isMounted) return;
        setNoticeAccepted(savedDay === todayKey);
      })
      .catch(() => {
        if (!isMounted) return;
        setNoticeAccepted(false);
      })
      .finally(() => {
        if (isMounted) {
          setCheckingDailyNotice(false);
        }
      });

    if (
      !isWeb &&
      !isDesktopBlocked &&
      !hasRequestedPermissionRef.current &&
      permission &&
      !permission.granted &&
      permission.canAskAgain
    ) {
      hasRequestedPermissionRef.current = true;
      requestPermission().catch(() => {});
    }

    return () => {
      isMounted = false;
    };
  }, [
    visible,
    initialReviewPhoto,
    isWeb,
    isDesktopBlocked,
    permission,
    requestPermission,
    clearFocusState,
  ]);

  useEffect(() => {
    if (!visible || !isWeb || !isCameraReady) {
      setWebTorchSupported(false);
      return undefined;
    }
    let cancelled = false;
    const detectTorch = () => {
      if (cancelled) return;
      const track = getActiveWebVideoTrack();
      const caps = typeof track?.getCapabilities === 'function' ? track.getCapabilities() : null;
      if (caps && caps.torch) {
        setWebTorchSupported(true);
      }
    };
    detectTorch();
    const t1 = setTimeout(detectTorch, 350);
    const t2 = setTimeout(detectTorch, 1000);
    return () => {
      cancelled = true;
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [visible, isWeb, isCameraReady]);

  useEffect(() => {
    if (!isWeb || !webTorchSupported) return undefined;
    const track = getActiveWebVideoTrack();
    if (track && typeof track.applyConstraints === 'function') {
      track.applyConstraints({ advanced: [{ torch: Boolean(visible && flashEnabled) }] }).catch(() => {});
    }
    return undefined;
  }, [visible, isWeb, webTorchSupported, flashEnabled]);

  const handleCancel = async () => {
    if (isCapturingPhoto || checkingSafety) return;
    clearFocusState();
    if (capturedPhoto?.uri) {
      await deleteTempPhoto(capturedPhoto.uri);
    }
    setCapturedPhoto(null);
    setIsCameraReady(false);
    setNoticeAccepted(false);
    setFlashEnabled(false);
    setErrorMsg('');
    onClose();
  };

  const handleCapture = async () => {
    if (isDesktopBlocked || !cameraRef.current || isCapturingPhoto || checkingSafety) return;
    if (focusHideTimerRef.current) {
      clearTimeout(focusHideTimerRef.current);
      focusHideTimerRef.current = null;
    }
    if (focusAnimRef.current) {
      focusAnimRef.current.stop();
      focusAnimRef.current = null;
    }
    focusRingOpacity.setValue(0);
    setFocusIndicator(null);
    setErrorMsg('');
    setIsCapturingPhoto(true);
    if (cameraSoundOn) {
      playCameraShutterSound({ bypassGlobalMute: true });
    }
    try {
      const [photo, freshCoords] = await Promise.all([
        cameraRef.current.takePictureAsync({
          quality: 0.85,
          ...(isWeb ? {} : { shutterSound: false }),
        }),
        captureFreshShutterCoords(fallbackCoords),
      ]);
      if (!photo?.uri) {
        setErrorMsg('Não foi possível capturar a foto. Tente novamente.');
        return;
      }

      setCheckingSafety(true);
      const safety = await verifyCapturedPhotoSafety(photo.uri);
      if (safety?.blocked) {
        await deleteTempPhoto(photo.uri);
        const reason =
          safety.reason ||
          'Rosto detectado na imagem. Tire uma nova foto focando apenas no problema na via.';
        setErrorMsg(reason);
        Alert.alert('Foto bloqueada por privacidade', reason);
        return;
      }

      setIsCameraReady(false);
      setCapturedPhoto({
        ...photo,
        capturedCoords: freshCoords || normalizeFallbackCoords(fallbackCoords),
      });
    } catch (err) {
      await recordAppErrorLog('PotholeCameraModal.capture', err);
      setErrorMsg('Erro ao acionar a câmera. Tente novamente.');
    } finally {
      clearFocusState();
      setCheckingSafety(false);
      setIsCapturingPhoto(false);
    }
  };

  const handleRetake = async () => {
    if (checkingSafety) return;
    clearFocusState();
    if (capturedPhoto?.uri) {
      await deleteTempPhoto(capturedPhoto.uri);
    }
    setIsCameraReady(false);
    setCapturedPhoto(null);
    setErrorMsg('');
  };

  const renderDesktopBlockedState = () => (
    <View
      style={[
        styles.gateRoot,
        {
          backgroundColor: colors.background,
          paddingTop: topSafeOffset,
          paddingBottom: Math.max(20, insets.bottom + 12),
        },
      ]}
    >
      <View
        style={[
          SharedStyles.contentContainer,
          styles.gateCard,
          cardShadow,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            borderWidth,
            borderRadius: radiusCard,
          },
        ]}
      >
        <View style={[styles.gateIconCircle, { backgroundColor: colors.accentSoft }]}>
          <FontAwesome6 name="mobile-screen-button" size={26} color={colors.primary} />
        </View>
        <Text style={[styles.gateTitle, { color: colors.text }]}>
          Registro exclusivo pelo celular
        </Text>
        <Text style={[styles.gateBody, { color: colors.textSecondary }]}>
          Relatos e fotos de problemas na via não podem ser enviados a partir de um computador ou
          notebook. Para registrar com a câmera traseira no local, acesse o Olho na Via pelo
          navegador do seu smartphone apontando a câmera para o QR Code ou pelo link abaixo:
        </Text>

        <View
          style={[
            styles.qrWrapper,
            { borderColor: colors.border, borderRadius: radiusInput },
          ]}
          accessibilityLabel="QR Code para acessar o Olho na Via no celular"
        >
          <View style={styles.qrGrid}>
            {WEB_ACCESS_QR_ROWS.map((row, rowIndex) => (
              <View key={rowIndex} style={styles.qrRow}>
                {row.split('').map((cell, colIndex) => (
                  <View
                    key={colIndex}
                    style={[
                      styles.qrCell,
                      { backgroundColor: cell === '1' ? '#111827' : '#FFFFFF' },
                    ]}
                  />
                ))}
              </View>
            ))}
          </View>
        </View>

        <Pressable
          onPress={() => Linking.openURL(WEB_ACCESS_URL).catch(() => {})}
          accessibilityRole="link"
          accessibilityLabel="Abrir link do Olho na Via"
          style={({ pressed }) => [
            styles.webLinkPill,
            {
              backgroundColor: colors.accentSoft,
              borderColor: colors.primary,
              borderRadius: radiusInput,
              opacity: pressed ? 0.8 : 1,
            },
            Platform.OS === 'web' ? { cursor: 'pointer' } : null,
          ]}
        >
          <FontAwesome6 name="link" size={12} color={colors.primary} />
          <Text style={[styles.webLinkText, { color: colors.primary }]} selectable>
            {WEB_ACCESS_URL}
          </Text>
        </Pressable>
        <View style={styles.gateActions}>
          <PrimaryButton label="Entendi" icon="check" onPress={handleCancel} />
        </View>
      </View>
    </View>
  );

  const renderPermissionState = () => {
    if (!permission) {
      return (
        <View style={[styles.gateRoot, { backgroundColor: colors.background }]}>
          <View
            style={[
              SharedStyles.contentContainer,
              styles.gateCard,
              cardShadow,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderWidth,
                borderRadius: radiusCard,
              },
            ]}
          >
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.gateTitle, { color: colors.text }]}>
              Verificando permissão da câmera...
            </Text>
          </View>
        </View>
      );
    }

    return (
      <View
        style={[
          styles.gateRoot,
          {
            backgroundColor: colors.background,
            paddingTop: topSafeOffset,
            paddingBottom: Math.max(20, insets.bottom + 12),
          },
        ]}
      >
        <View
          style={[
            SharedStyles.contentContainer,
            styles.gateCard,
            cardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusCard,
            },
          ]}
        >
          <View style={[styles.gateIconCircle, { backgroundColor: colors.accentSoft }]}>
            <FontAwesome6 name="camera" size={26} color={colors.primary} />
          </View>
          <Text style={[styles.gateTitle, { color: colors.text }]}>
            Acesso à câmera necessário
          </Text>
          <Text style={[styles.gateBody, { color: colors.textSecondary }]}>
            Para registrar um problema na via no Olho na Via, precisamos usar a câmera traseira do
            seu celular e anexar uma foto atual da via.
          </Text>

          <View style={styles.gateActions}>
            {permission?.canAskAgain ? (
              <PrimaryButton label="Permitir Câmera" icon="camera" onPress={requestPermission} />
            ) : (
              <PrimaryButton
                label="Abrir Configurações"
                icon="sliders"
                onPress={() => Linking.openSettings()}
              />
            )}
            <CancelButton label="Cancelar" onPress={handleCancel} />
          </View>
        </View>
      </View>
    );
  };

  const renderPreCaptureNotice = () => (
    <View
      style={[
        styles.gateRoot,
        {
          backgroundColor: colors.background,
          paddingTop: topSafeOffset,
          paddingBottom: Math.max(20, insets.bottom + 12),
        },
      ]}
    >
      <ScrollView
        style={styles.noticeScrollView}
        contentContainerStyle={[SharedStyles.contentContainer, styles.noticeScroll]}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.gateCard,
            cardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusCard,
            },
          ]}
        >
          <View style={[styles.gateIconCircle, { backgroundColor: colors.warningSoft }]}>
            <FontAwesome6 name="shield-halved" size={26} color={colors.warning} />
          </View>
          <Text style={[styles.gateTitle, { color: colors.text }]}>
            Aviso de Responsabilidade e Privacidade
          </Text>
          <Text style={[styles.gateBody, { color: colors.textSecondary }]}>
            Fotografe apenas com o veículo parado e em local seguro. Para proteger a privacidade de
            todos, é estritamente proibido publicar:
          </Text>

          <View
            style={[
              styles.rulesBox,
              {
                backgroundColor: colors.surfaceMuted,
                borderColor: colors.border,
                borderWidth: 1,
                borderRadius: radiusInput,
              },
            ]}
          >
            <Text style={[styles.ruleItem, { color: colors.text }]}>
              • Rostos, crianças, pedestres ou selfies;
            </Text>
            <Text style={[styles.ruleItem, { color: colors.text }]}>
              • Placas de veículos visíveis;
            </Text>
            <Text style={[styles.ruleItem, { color: colors.text }]}>
              • Números de casas, fachadas ou bens identificáveis;
            </Text>
            <Text style={[styles.ruleItem, { color: colors.text }]}>
              • Conteúdo impróprio, ofensivo ou obsceno.
            </Text>
          </View>

          <View style={styles.gateActions}>
            <PrimaryButton
              label="Li e concordo — Fotografar apenas o problema na via"
              icon="check"
              onPress={() => {
                setNoticeAccepted(true);
                AsyncStorage.setItem(PRIVACY_NOTICE_DAILY_KEY, getLocalDayKey()).catch(() => {});
              }}
            />
            <CancelButton label="Cancelar" onPress={handleCancel} />
          </View>
        </View>
      </ScrollView>
    </View>
  );

  const renderLiveCamera = () => (
    <View style={styles.cameraContainer} onLayout={handleCameraLayout}>
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing="back"
        autofocus={autofocusMode}
        flash={isWeb ? 'off' : flashEnabled ? 'on' : 'off'}
        enableTorch={!isWeb && isCameraReady && flashEnabled && facing === 'back'}
        onCameraReady={() => setIsCameraReady(true)}
      />

      <Pressable
        onPress={handleTapToFocus}
        disabled={!isCameraReady || isCapturingPhoto || checkingSafety}
        accessibilityRole="button"
        accessibilityLabel="Toque na tela para ajustar o foco automático da câmera"
        style={StyleSheet.absoluteFill}
      />

      {focusIndicator ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.focusRing,
            {
              left: focusIndicator.x - FOCUS_RING_SIZE / 2,
              top: focusIndicator.y - FOCUS_RING_SIZE / 2,
              borderColor: colors.warning,
              opacity: focusRingOpacity,
              transform: [{ scale: focusRingScale }],
            },
          ]}
        >
          <View style={[styles.focusRingDot, { backgroundColor: colors.warning }]} />
        </Animated.View>
      ) : null}

      <View
        pointerEvents="box-none"
        style={[
          StyleSheet.absoluteFill,
          styles.overlayRoot,
          {
            paddingTop: topSafeOffset,
            paddingBottom: Math.max(24, insets.bottom + 16),
          },
        ]}
      >
        <View style={styles.topHudStack}>
          <View style={styles.topOverlayBar}>
            <Pressable
              onPress={handleCancel}
              disabled={isCapturingPhoto || checkingSafety}
              accessibilityLabel="Fechar câmera"
              style={[
                styles.hudIconBtn,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  borderWidth,
                  borderRadius: radiusButton,
                  opacity: isCapturingPhoto || checkingSafety ? 0.5 : 1,
                },
              ]}
            >
              <FontAwesome6 name="xmark" size={18} color={colors.text} />
            </Pressable>

            <View
              style={[
                styles.guidePill,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  borderWidth,
                  borderRadius: radiusButton,
                },
              ]}
            >
              <FontAwesome6 name="road-circle-exclamation" size={13} color={colors.primary} />
              <Text numberOfLines={1} style={[styles.guideText, { color: colors.text }]}>
                {guideText}
              </Text>
            </View>

            <View style={styles.hudRightActions}>
              <Pressable
                onPress={() => setCameraSoundOn((v) => !v)}
                disabled={isCapturingPhoto || checkingSafety}
                accessibilityLabel={
                  cameraSoundOn ? 'Desativar som da câmera' : 'Ativar som da câmera'
                }
                style={[
                  styles.hudIconBtn,
                  {
                    backgroundColor: cameraSoundOn ? colors.accentSoft : colors.card,
                    borderColor: cameraSoundOn ? colors.primary : colors.border,
                    borderWidth,
                    borderRadius: 22,
                    opacity: isCapturingPhoto || checkingSafety ? 0.5 : 1,
                  },
                ]}
              >
                <FontAwesome6
                  name={cameraSoundOn ? 'volume-high' : 'volume-xmark'}
                  size={16}
                  color={cameraSoundOn ? colors.primary : colors.textSecondary}
                />
              </Pressable>

              {(!isWeb || webTorchSupported) && facing === 'back' ? (
                <Pressable
                  onPress={() => setFlashEnabled((v) => !v)}
                  disabled={isCapturingPhoto || checkingSafety}
                  accessibilityLabel="Alternar flash"
                  style={[
                    styles.hudIconBtn,
                    {
                      backgroundColor: flashEnabled ? colors.warningSoft : colors.card,
                      borderColor: flashEnabled ? colors.warning : colors.border,
                      borderWidth,
                      borderRadius: 22,
                      opacity: isCapturingPhoto || checkingSafety ? 0.5 : 1,
                    },
                  ]}
                >
                  <FontAwesome6
                    name="bolt"
                    size={16}
                    color={flashEnabled ? colors.warning : colors.textSecondary}
                  />
                </Pressable>
              ) : null}
            </View>
          </View>

          <View style={[styles.privacyReminderPill, { backgroundColor: colors.overlay }]}>
            <FontAwesome6 name="shield-halved" size={11} color="#FFFFFF" />
            <Text numberOfLines={1} style={styles.privacyReminderText}>
              Fotografe apenas o problema na via • Sem rostos, placas ou números
            </Text>
          </View>
        </View>

        {/* Guia de enquadramento central */}
        <View pointerEvents="none" style={styles.reticleArea}>
          <View style={styles.reticleBox}>
            <View style={[styles.corner, styles.cornerTL, { borderColor: colors.card }]} />
            <View style={[styles.corner, styles.cornerTR, { borderColor: colors.card }]} />
            <View style={[styles.corner, styles.cornerBL, { borderColor: colors.card }]} />
            <View style={[styles.corner, styles.cornerBR, { borderColor: colors.card }]} />
          </View>
          <View style={[styles.reticleHintPill, { backgroundColor: colors.overlay }]}>
            {isFocusing ? (
              <FontAwesome6 name="crosshairs" size={12} color={colors.warning} />
            ) : null}
            <Text style={[styles.reticleHintText, { color: '#FFFFFF' }]}>
              {isFocusing
                ? 'Ajustando foco...'
                : 'Centralize o problema • Toque na tela para focar'}
            </Text>
          </View>
        </View>

        <View style={styles.captureFooter}>
          {errorMsg ? (
            <View
              style={[
                styles.errorBanner,
                {
                  backgroundColor: colors.dangerSoft,
                  borderColor: colors.danger,
                  borderWidth: 1,
                  borderRadius: radiusCard,
                },
              ]}
            >
              <FontAwesome6 name="circle-exclamation" size={14} color={colors.danger} />
              <Text style={[styles.errorText, { color: colors.dangerText }]}>{errorMsg}</Text>
            </View>
          ) : null}

          <View style={styles.captureButtonsRow}>
            <Pressable
              onPress={handleCapture}
              disabled={isCapturingPhoto || checkingSafety}
              accessibilityLabel="Capturar foto do problema na via"
              style={({ pressed }) => [
                styles.shutterOuter,
                {
                  borderColor: colors.card,
                  backgroundColor: colors.overlay,
                  opacity: isCapturingPhoto || checkingSafety ? 0.55 : pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={[styles.shutterInner, { backgroundColor: colors.primary }]}>
                {isCapturingPhoto || checkingSafety ? (
                  <ActivityIndicator size="small" color={colors.primaryText} />
                ) : (
                  <FontAwesome6 name="camera" size={24} color={colors.primaryText} />
                )}
              </View>
            </Pressable>
          </View>
        </View>
      </View>

      {isCapturingPhoto || checkingSafety ? (
        <View collapsable={false} style={[styles.capturingOverlay, { width: windowWidth, height: windowHeight }]}>
          <View
            style={[
              styles.capturingCard,
              cardShadow,
              {
                backgroundColor: isDark ? 'rgba(30, 34, 40, 0.94)' : 'rgba(15, 23, 42, 0.88)',
                borderColor: 'rgba(255, 255, 255, 0.16)',
                borderRadius: radiusCard,
              },
            ]}
          >
            <ActivityIndicator size="large" color="#FFFFFF" />
            <Text style={styles.capturingText}>Carregando, aguarde um momento...</Text>
          </View>
        </View>
      ) : null}
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleCancel}>
      {isDesktopBlocked ? (
        renderDesktopBlockedState()
      ) : capturedPhoto ? (
        <PhotoReviewModal
          inline
          photo={capturedPhoto}
          title={previewTitle}
          onRetake={handleRetake}
          onCancel={handleCancel}
          onPhotoApproved={(approvedMedia) => {
            setCapturedPhoto(null);
            onPhotoConfirmed?.(approvedMedia);
          }}
        />
      ) : !permission?.granted ? (
        renderPermissionState()
      ) : checkingDailyNotice ? (
        <View style={[styles.gateRoot, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : !noticeAccepted ? (
        renderPreCaptureNotice()
      ) : (
        renderLiveCamera()
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  cameraContainer: {
    flex: 1,
    position: 'relative',
  },
  overlayRoot: {
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  topHudStack: {
    gap: 8,
    alignItems: 'center',
  },
  topOverlayBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  privacyReminderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    gap: 6,
  },
  privacyReminderText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  noticeScrollView: {
    width: '100%',
  },
  noticeScroll: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  rulesBox: {
    width: '100%',
    padding: 12,
    gap: 6,
  },
  ruleItem: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  hudIconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  hudSpacer: {
    width: 44,
    height: 44,
  },
  guidePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 7,
    minWidth: 0,
  },
  guideText: {
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  hudRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  flashBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 44,
    gap: 6,
  },
  flashText: {
    fontSize: 12,
    fontWeight: '700',
  },
  reticleArea: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  reticleBox: {
    width: 240,
    height: 240,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: 34,
    height: 34,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 14,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 14,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 14,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 14,
  },
  reticleHintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    gap: 6,
  },
  focusRing: {
    position: 'absolute',
    width: FOCUS_RING_SIZE,
    height: FOCUS_RING_SIZE,
    borderRadius: FOCUS_RING_SIZE / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.45,
    shadowRadius: 4,
    elevation: 4,
  },
  focusRingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  reticleHintText: {
    fontSize: 12,
    fontWeight: '600',
  },
  captureFooter: {
    alignItems: 'center',
    gap: 12,
  },
  captureButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capturingOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    zIndex: 40,
    elevation: 20,
  },
  capturingCard: {
    paddingHorizontal: 24,
    paddingVertical: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    minWidth: 230,
  },
  capturingText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  previewBottomWrap: {
    gap: 10,
  },
  previewActionCard: {
    flexDirection: 'row',
    padding: 12,
    gap: 10,
  },
  previewBtn: {
    flex: 1,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 11,
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  gateRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  gateCard: {
    width: '100%',
    maxWidth: 520,
    padding: 24,
    alignItems: 'center',
    gap: 14,
  },
  gateIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gateTitle: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  gateBody: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  qrWrapper: {
    backgroundColor: '#FFFFFF',
    padding: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrGrid: {
    flexDirection: 'column',
  },
  qrRow: {
    flexDirection: 'row',
  },
  qrCell: {
    width: 4,
    height: 4,
  },
  webLinkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    gap: 7,
    maxWidth: '100%',
  },
  webLinkText: {
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
    flexShrink: 1,
  },
  gateActions: {
    width: '100%',
    gap: 10,
    marginTop: 4,
  },
});

export default PotholeCameraModal;
