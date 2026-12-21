import { FontAwesome6 } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { PrimaryButton, SecondaryButton } from '../../components/common/Buttons';
import { useAppSettings } from '../context/AppSettingsContext';
import { fetchUserWeeklyRecapVideoData } from '../services/gamificationService';
import { hapticSelection, hapticSuccess } from '../utils/haptics';
import { buildWeeklyRecapVideoHtml } from '../utils/weeklyRecapVideoTemplate';

function base64ToUint8Array(base64) {
  const binary = typeof atob === 'function' ? atob(base64) : '';
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function WeeklyRecapVideoModal({
  visible,
  userId,
  initialPeriod = 'previous',
  fallbackRecap = null,
  displayName = 'Cidadão',
  cityName = null,
  onClose,
}) {
  const isWeb = Platform.OS === 'web';
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors, radiusCard, radiusButton, borderWidth, cardShadow } = useAppSettings();

  const [period, setPeriod] = useState(initialPeriod);
  const autoSwitchedRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [videoData, setVideoData] = useState(null);
  const [exportProgress, setExportProgress] = useState(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [trackName, setTrackName] = useState('Energia Urbana');

  const iframeRef = useRef(null);
  const webViewRef = useRef(null);

  useEffect(() => {
    if (visible) {
      autoSwitchedRef.current = false;
      setPeriod(initialPeriod);
      setExportProgress(null);
      setStatusMessage('');
      setErrorMessage('');
    }
  }, [visible, initialPeriod]);

  useEffect(() => {
    if (!visible) return undefined;
    let cancelled = false;
    setLoading(true);
    setErrorMessage('');
    fetchUserWeeklyRecapVideoData({
      userId,
      period,
      fallbackRecap: period === initialPeriod ? fallbackRecap : null,
      displayName,
      cityName,
    })
      .then(async (res) => {
        if (cancelled) return;
        const isEmpty = !res || (res.totalPoints === 0 && (!res.spots || res.spots.length === 0));
        if (isEmpty && period === 'previous' && !autoSwitchedRef.current) {
          autoSwitchedRef.current = true;
          const currentRes = await fetchUserWeeklyRecapVideoData({
            userId,
            period: 'current',
            fallbackRecap: null,
            displayName,
            cityName,
          }).catch(() => null);
          if (
            !cancelled &&
            currentRes &&
            (currentRes.totalPoints > 0 || (currentRes.spots && currentRes.spots.length > 0))
          ) {
            setPeriod('current');
            setVideoData(currentRes);
            setLoading(false);
            return;
          }
        }
        setVideoData(res);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMessage('Não foi possível carregar seus dados da semana.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [visible, userId, period, initialPeriod, fallbackRecap, displayName, cityName]);

  const videoHtml = useMemo(() => {
    if (!videoData) return '';
    return buildWeeklyRecapVideoHtml(videoData);
  }, [videoData]);

  const handleExportResult = useCallback(
    async (payload) => {
      if (!payload || typeof payload !== 'object') return;
      if (payload.type === 'TRACK_CHANGED') {
        if (payload.trackName) setTrackName(String(payload.trackName));
        return;
      }
      if (payload.type === 'EXPORT_PROGRESS') {
        setExportProgress(Number(payload.progress) || 0);
        return;
      }
      if (payload.type === 'EXPORT_ERROR') {
        setExportProgress(null);
        setErrorMessage(payload.message || 'Falha ao gerar o arquivo de vídeo.');
        return;
      }
      if (payload.type === 'EXPORT_COMPLETE') {
        setExportProgress(100);
        const ext = payload.extension === 'mp4' ? 'mp4' : 'webm';
        const mimeType = payload.mimeType || (ext === 'mp4' ? 'video/mp4' : 'video/webm');
        const fileName = `olho-na-via-semana-${videoData?.weekKey || 'resumo'}.${ext}`;

        try {
          if (isWeb && typeof document !== 'undefined') {
            const bytes = base64ToUint8Array(payload.base64 || '');
            const blob = new Blob([bytes], { type: mimeType });
            const file =
              typeof File === 'function' ? new File([blob], fileName, { type: mimeType }) : null;

            if (
              file &&
              typeof navigator !== 'undefined' &&
              typeof navigator.share === 'function' &&
              (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] }))
            ) {
              try {
                await navigator.share({
                  files: [file],
                  title: 'Meu Resumo Semanal — Olho na Via',
                });
                hapticSuccess();
                setStatusMessage('Vídeo compartilhado com sucesso!');
                setExportProgress(null);
                return;
              } catch (err) {
                if (err?.name === 'AbortError') {
                  setExportProgress(null);
                  return;
                }
              }
            }

            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 4000);
            hapticSuccess();
            setStatusMessage('Vídeo salvo no dispositivo!');
          } else {
            const targetUri = `${FileSystem.cacheDirectory}${fileName}`;
            await FileSystem.writeAsStringAsync(targetUri, payload.base64 || '', {
              encoding: FileSystem.EncodingType.Base64,
            });
            const canShare = await Sharing.isAvailableAsync();
            if (canShare) {
              await Sharing.shareAsync(targetUri, {
                mimeType,
                dialogTitle: 'Compartilhar vídeo da semana',
              });
            }
            hapticSuccess();
            setStatusMessage('Vídeo pronto para compartilhar!');
          }
        } catch {
          setErrorMessage('Não foi possível salvar ou compartilhar o vídeo.');
        } finally {
          setExportProgress(null);
        }
      }
    },
    [isWeb, videoData?.weekKey]
  );

  useEffect(() => {
    if (!visible || !isWeb || typeof window === 'undefined') return undefined;
    const onMsg = (ev) => {
      if (ev?.data && typeof ev.data === 'object' && ev.data.type) {
        handleExportResult(ev.data);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [visible, isWeb, handleExportResult]);

  const handleTriggerExport = () => {
    if (exportProgress !== null || loading || !videoData) return;
    hapticSelection();
    setStatusMessage('');
    setErrorMessage('');
    setExportProgress(1);

    if (isWeb) {
      iframeRef.current?.contentWindow?.postMessage({ type: 'EXPORT_VIDEO' }, '*');
    } else {
      webViewRef.current?.injectJavaScript('window.startVideoExport && window.startVideoExport(); true;');
    }
  };

  const handleCycleTrack = () => {
    if (exportProgress !== null || loading || !videoData) return;
    hapticSelection();
    if (isWeb) {
      iframeRef.current?.contentWindow?.postMessage({ type: 'CYCLE_TRACK' }, '*');
    } else {
      webViewRef.current?.injectJavaScript('window.cycleMusicTrack && window.cycleMusicTrack(); true;');
    }
  };

  const previewHeight = Math.min(440, Math.max(280, Math.round(windowHeight * 0.48)));
  const previewWidth = Math.min(
    Math.round(windowWidth - 64),
    Math.round((previewHeight * 9) / 16)
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.backdrop,
          {
            paddingTop: Math.max(16, insets.top + 8),
            paddingBottom: Math.max(16, insets.bottom + 8),
          },
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Fechar vídeo semanal"
        />

        <View
          style={[
            styles.card,
            cardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusCard,
              maxHeight: isWeb ? '92dvh' : Math.round(windowHeight * 0.92),
            },
          ]}
        >
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <FontAwesome6 name="film" size={16} color={colors.primary} />
              <Text style={[styles.title, { color: colors.text }]}>Vídeo da Semana (9:16)</Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Fechar vídeo"
              style={[styles.closeBtn, { backgroundColor: colors.surfaceMuted }]}
            >
              <FontAwesome6 name="xmark" size={15} color={colors.text} />
            </Pressable>
          </View>

          <View style={styles.periodRow}>
            {[
              { id: 'current', label: 'Esta Semana' },
              { id: 'previous', label: 'Semana Anterior' },
            ].map((opt) => {
              const active = period === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => {
                    hapticSelection();
                    setPeriod(opt.id);
                  }}
                  disabled={exportProgress !== null}
                  style={[
                    styles.periodPill,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceMuted,
                      borderRadius: radiusButton,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.periodText,
                      { color: active ? '#FFFFFF' : colors.textSecondary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {videoData && (videoData.totalPoints > 0 || (videoData.spots && videoData.spots.length > 0)) ? (
            <View
              style={[
                styles.musicRow,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderWidth,
                  borderRadius: radiusButton,
                },
              ]}
            >
              <View style={styles.musicInfo}>
                <FontAwesome6 name="music" size={12} color={colors.primary} />
                <Text numberOfLines={1} style={[styles.musicLabel, { color: colors.text }]}>
                  {trackName}
                </Text>
              </View>
              <Pressable
                onPress={handleCycleTrack}
                disabled={exportProgress !== null || loading}
                accessibilityRole="button"
                accessibilityLabel="Trocar música de fundo"
                style={[
                  styles.musicSwitchBtn,
                  {
                    backgroundColor: colors.accentSoft,
                    borderRadius: radiusButton,
                    opacity: exportProgress !== null || loading ? 0.5 : 1,
                  },
                ]}
              >
                <FontAwesome6 name="shuffle" size={11} color={colors.primary} />
                <Text style={[styles.musicSwitchText, { color: colors.primary }]}>Trocar música</Text>
              </Pressable>
            </View>
          ) : null}

          <View
            style={[
              styles.previewStage,
              {
                width: previewWidth,
                height: previewHeight,
                borderRadius: radiusCard,
                backgroundColor: '#0b1220',
                borderColor: colors.border,
                borderWidth,
              },
            ]}
          >
            {loading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={styles.loadingText}>Montando prévia com mapa e fotos...</Text>
              </View>
            ) : !videoData || (videoData.totalPoints === 0 && videoData.spots.length === 0) ? (
              <View style={styles.centerBox}>
                <FontAwesome6 name="map-location-dot" size={28} color="#94A3B8" />
                <Text style={styles.emptyTitle}>Sem atividades neste período</Text>
                <Text style={styles.emptyBody}>
                  Registre ou verifique ocorrências na via para gerar seu vídeo de retrospectiva.
                </Text>
              </View>
            ) : isWeb ? (
              <iframe
                ref={iframeRef}
                title="Prévia do Vídeo Semanal"
                srcDoc={videoHtml}
                style={{ width: '100%', height: '100%', border: 'none', borderRadius: 14 }}
              />
            ) : (
              <WebView
                ref={webViewRef}
                source={{ html: videoHtml, baseUrl: 'https://ernanemoraes.github.io/' }}
                javaScriptEnabled
                domStorageEnabled
                allowFileAccess
                mixedContentMode="always"
                mediaPlaybackRequiresUserAction={false}
                allowsInlineMediaPlayback
                androidLayerType="hardware"
                scalesPageToFit={false}
                originWhitelist={['*']}
                onError={() => setErrorMessage('Não foi possível carregar a prévia do vídeo no dispositivo.')}
                onMessage={(ev) => {
                  try {
                    const parsed = JSON.parse(ev.nativeEvent.data);
                    handleExportResult(parsed);
                  } catch {
                    // Ignora mensagens inválidas
                  }
                }}
                containerStyle={{
                  flex: 0,
                  width: previewWidth,
                  height: previewHeight,
                  backgroundColor: '#0b1220',
                }}
                style={{
                  width: previewWidth,
                  height: previewHeight,
                  backgroundColor: '#0b1220',
                }}
              />
            )}
          </View>

          {exportProgress !== null ? (
            <View style={styles.progressBox}>
              <Text style={[styles.progressText, { color: colors.primary }]}>
                Renderizando vídeo sob demanda: {exportProgress}%
              </Text>
              <View style={[styles.progressTrack, { backgroundColor: colors.surfaceMuted }]}>
                <View
                  style={[
                    styles.progressFill,
                    { backgroundColor: colors.primary, width: `${exportProgress}%` },
                  ]}
                />
              </View>
            </View>
          ) : null}

          {statusMessage ? (
            <Text style={[styles.feedbackText, { color: colors.success }]}>{statusMessage}</Text>
          ) : null}

          {errorMessage ? (
            <Text style={[styles.feedbackText, { color: colors.danger }]}>{errorMessage}</Text>
          ) : null}

          <View style={styles.footer}>
            <PrimaryButton
              label={
                exportProgress !== null ? `Gerando (${exportProgress}%)` : 'Baixar / Compartilhar Vídeo'
              }
              icon="download"
              loading={exportProgress !== null}
              disabled={
                loading ||
                exportProgress !== null ||
                !videoData ||
                (videoData.totalPoints === 0 && videoData.spots.length === 0)
              }
              onPress={handleTriggerExport}
            />
            <SecondaryButton label="Fechar" icon="xmark" onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    padding: 14,
    gap: 10,
    alignItems: 'center',
  },
  header: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
  },
  periodPill: {
    flex: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  periodText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  musicRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 8,
  },
  musicInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  musicLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  musicSwitchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 30,
  },
  musicSwitchText: {
    fontSize: 12,
    fontWeight: '700',
  },
  previewStage: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  webview: {
    width: '100%',
    height: '100%',
    backgroundColor: '#0b1220',
  },
  centerBox: {
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    color: '#CBD5E1',
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptyTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyBody: {
    color: '#94A3B8',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  progressBox: {
    width: '100%',
    gap: 5,
  },
  progressText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  feedbackText: {
    fontSize: 12.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  footer: {
    width: '100%',
    gap: 8,
  },
});
