import { FontAwesome6 } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SharedStyles } from '../../components/StyleSheet/Styles';
import { SaveButton, SecondaryButton } from '../../components/common/Buttons';
import { useAppSettings } from '../context/AppSettingsContext';
import { adminPromoteUpdateToPothole } from '../services/adminService';
import { reverseGeocodeCoordinate } from '../services/geocodingService';
import { formatDateTimePtBr } from '../services/potholeSeedService';

const NativeWebView =
  Platform.OS === 'web' ? null : require('react-native-webview').WebView;

function buildAdminPickerHtml(centerLat, centerLng, parentInfo, referencePins) {
  const safeParentJson = JSON.stringify(parentInfo || null);
  const safeRefsJson = JSON.stringify(referencePins || []);

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    html, body, #picker-map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: #E2E8F0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .pin-parent {
      background: #1A73E8;
      color: #FFFFFF;
      border: 2.5px solid #FFFFFF;
      border-radius: 999px;
      width: 34px;
      height: 34px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 800;
      box-shadow: 0 3px 8px rgba(0, 0, 0, 0.35);
    }
    .pin-ref {
      background: #475569;
      border: 2px solid #FFFFFF;
      border-radius: 50%;
      width: 14px;
      height: 14px;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
      opacity: 0.85;
    }
    .pin-new {
      color: #FFFFFF;
      border: 3px solid #FFFFFF;
      border-radius: 999px;
      width: 42px;
      height: 42px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 800;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
      cursor: grab;
    }
    .leaflet-div-icon {
      background: transparent;
      border: none;
    }
  </style>
</head>
<body>
  <div id="picker-map"></div>
  <script>
    (function () {
      var CENTER_LAT = ${Number(centerLat).toFixed(7)};
      var CENTER_LNG = ${Number(centerLng).toFixed(7)};
      var PARENT = ${safeParentJson};
      var REFS = ${safeRefsJson};

      var map = null;
      var newMarker = null;
      var currentStatus = 'open';

      function postBack(payload) {
        try {
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            window.ReactNativeWebView.postMessage(JSON.stringify(payload));
          } else if (window.parent && window.parent !== window) {
            window.parent.postMessage(JSON.stringify(Object.assign({ __olhoAdminPicker: true }, payload)), '*');
          }
        } catch (e) {}
      }

      function buildNewPinIcon(statusVal) {
        var bg = statusVal === 'fixed' ? '#16A34A' : '#DC2626';
        return window.L.divIcon({
          className: '',
          html: '<div class="pin-new" style="background:' + bg + ';">Novo</div>',
          iconSize: [42, 42],
          iconAnchor: [21, 21],
        });
      }

      function placeOrMoveNewMarker(lat, lng) {
        if (!map || !window.L) return;
        if (!newMarker) {
          newMarker = window.L.marker([lat, lng], {
            icon: buildNewPinIcon(currentStatus),
            draggable: true,
            zIndexOffset: 900,
          }).addTo(map);
          newMarker.on('dragend', function (evt) {
            var pos = evt.target.getLatLng();
            postBack({ type: 'PICK_COORDS', latitude: pos.lat, longitude: pos.lng });
          });
        } else {
          newMarker.setLatLng([lat, lng]);
        }
        postBack({ type: 'PICK_COORDS', latitude: lat, longitude: lng });
      }

      function initMap() {
        if (!window.L || map) return;

        var googleHybrid = window.L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
          maxZoom: 21,
          attribution: 'Google',
        });
        var osmLayer = window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: 'OSM',
        });
        var esriSat = window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
          maxZoom: 20,
          attribution: 'Esri',
        });

        map = window.L.map('picker-map', {
          center: [CENTER_LAT, CENTER_LNG],
          zoom: 18,
          layers: [googleHybrid],
        });

        window.L.control.layers(
          {
            'Satélite + Ruas': googleHybrid,
            'Mapa (OSM)': osmLayer,
            'Satélite (Esri)': esriSat,
          },
          null,
          { position: 'topright' }
        ).addTo(map);

        for (var i = 0; i < REFS.length; i++) {
          var r = REFS[i];
          if (!Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) continue;
          var refIcon = window.L.divIcon({
            className: '',
            html: '<div class="pin-ref"></div>',
            iconSize: [14, 14],
            iconAnchor: [7, 7],
          });
          window.L.marker([r.latitude, r.longitude], { icon: refIcon })
            .addTo(map)
            .bindTooltip(r.street_address || 'Registro existente', { direction: 'top' });
        }

        if (PARENT && Number.isFinite(PARENT.latitude) && Number.isFinite(PARENT.longitude)) {
          var pIcon = window.L.divIcon({
            className: '',
            html: '<div class="pin-parent">Pai</div>',
            iconSize: [34, 34],
            iconAnchor: [17, 17],
          });
          window.L.marker([PARENT.latitude, PARENT.longitude], { icon: pIcon, zIndexOffset: 500 })
            .addTo(map)
            .bindTooltip('Relato pai: ' + (PARENT.street_address || ''), { direction: 'top' });
        }

        map.on('click', function (e) {
          placeOrMoveNewMarker(e.latlng.lat, e.latlng.lng);
        });
      }

      function handleCommand(raw) {
        try {
          var cmd = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (!cmd || !cmd.type) return;
          if (cmd.type === 'SET_STATUS') {
            currentStatus = cmd.status === 'fixed' ? 'fixed' : 'open';
            if (newMarker) {
              newMarker.setIcon(buildNewPinIcon(currentStatus));
            }
          }
        } catch (e) {}
      }

      window.addEventListener('message', function (event) {
        handleCommand(event.data);
      });

      var script = document.createElement('script');
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.onload = initMap;
      document.head.appendChild(script);
    })();
  </script>
</body>
</html>`;
}

export function AdminPromoteUpdateModal({
  update,
  parentPothole,
  referencePotholes = [],
  onClose,
  onZoomPhoto,
  onPromoted,
}) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const isDesktopWeb = isWeb && windowWidth >= 768;

  const {
    colors,
    radiusCard,
    radiusButton,
    radiusInput,
    borderWidth,
    cardShadow,
    typography,
  } = useAppSettings();

  const iframeRef = useRef(null);
  const webViewRef = useRef(null);

  const [pickedCoords, setPickedCoords] = useState(null);
  const [streetAddress, setStreetAddress] = useState(parentPothole?.street_address || '');
  const [geocoding, setGeocoding] = useState(false);
  const [status, setStatus] = useState('open');
  const [comment, setComment] = useState(update?.note || '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const centerLat = Number.isFinite(Number(parentPothole?.latitude))
    ? Number(parentPothole.latitude)
    : -19.4698;
  const centerLng = Number.isFinite(Number(parentPothole?.longitude))
    ? Number(parentPothole.longitude)
    : -42.5302;

  const htmlSource = useMemo(() => {
    const parentInfo = Number.isFinite(Number(parentPothole?.latitude))
      ? {
          latitude: Number(parentPothole.latitude),
          longitude: Number(parentPothole.longitude),
          street_address: parentPothole.street_address || '',
        }
      : null;

    const nearbyRefs = (referencePotholes || [])
      .filter(
        (p) =>
          p?.id !== parentPothole?.id &&
          Number.isFinite(Number(p?.latitude)) &&
          Number.isFinite(Number(p?.longitude))
      )
      .slice(0, 40)
      .map((p) => ({
        latitude: Number(p.latitude),
        longitude: Number(p.longitude),
        street_address: p.street_address || '',
      }));

    return buildAdminPickerHtml(centerLat, centerLng, parentInfo, nearbyRefs);
  }, [centerLat, centerLng, parentPothole?.id, parentPothole?.latitude, parentPothole?.longitude, parentPothole?.street_address, referencePotholes]);

  const sendStatusToMap = useCallback((nextStatus) => {
    const payload = JSON.stringify({ type: 'SET_STATUS', status: nextStatus });
    if (Platform.OS === 'web') {
      iframeRef.current?.contentWindow?.postMessage(payload, '*');
    } else {
      webViewRef.current?.postMessage(payload);
    }
  }, []);

  useEffect(() => {
    sendStatusToMap(status);
  }, [status, sendStatusToMap]);

  const handleCoordsPicked = useCallback(
    async (lat, lng) => {
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const roundedLat = Number(lat.toFixed(7));
      const roundedLng = Number(lng.toFixed(7));
      setPickedCoords({ latitude: roundedLat, longitude: roundedLng });
      setErrorMsg('');
      setGeocoding(true);
      try {
        const addr = await reverseGeocodeCoordinate(roundedLat, roundedLng);
        if (addr?.formattedAddress && !addr.isFallback) {
          setStreetAddress(addr.formattedAddress);
        } else if (!streetAddress) {
          setStreetAddress(parentPothole?.street_address || 'Via localizada por GPS');
        }
      } catch {
        if (!streetAddress) {
          setStreetAddress(parentPothole?.street_address || 'Via localizada por GPS');
        }
      } finally {
        setGeocoding(false);
      }
    },
    [parentPothole?.street_address, streetAddress]
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    const onMessage = (event) => {
      try {
        const parsed = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (parsed && parsed.__olhoAdminPicker && parsed.type === 'PICK_COORDS') {
          handleCoordsPicked(Number(parsed.latitude), Number(parsed.longitude));
        }
      } catch {
        // Ignora mensagens externas
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [handleCoordsPicked]);

  const handleNativeMessage = useCallback(
    (event) => {
      try {
        const parsed = JSON.parse(event.nativeEvent.data);
        if (parsed && parsed.type === 'PICK_COORDS') {
          handleCoordsPicked(Number(parsed.latitude), Number(parsed.longitude));
        }
      } catch {
        // Ignora payload malformado
      }
    },
    [handleCoordsPicked]
  );

  const handleConfirmPromote = async () => {
    if (!pickedCoords || saving) return;
    setErrorMsg('');
    setSaving(true);
    try {
      const result = await adminPromoteUpdateToPothole({
        updateId: update.id,
        latitude: pickedCoords.latitude,
        longitude: pickedCoords.longitude,
        streetAddress: streetAddress.trim() || parentPothole?.street_address || 'Via localizada por GPS',
        status,
        comment,
      });
      onPromoted?.({
        newPotholeId: result.newPotholeId,
        updateId: update.id,
        parentPotholeId: parentPothole?.id || null,
      });
    } catch (err) {
      setErrorMsg(err?.message || 'Não foi possível promover esta atualização.');
    } finally {
      setSaving(false);
    }
  };

  const thumbUri = update?.thumb_url || update?.full_url || null;
  const fullUri = update?.full_url || update?.thumb_url || null;
  const authorName = update?.is_anonymous
    ? 'Usuário Anônimo'
    : update?.author_nickname || 'Cidadão';

  return (
    <View
      style={[
        styles.overlayRoot,
        {
          backgroundColor: colors.overlay,
          paddingTop: isWeb ? 16 : Math.max(16, insets.top + 8),
          paddingBottom: isWeb ? 16 : Math.max(16, insets.bottom + 8),
        },
      ]}
    >
      <View
        style={[
          SharedStyles.contentContainer,
          styles.dialogCard,
          isDesktopWeb ? styles.dialogCardWide : null,
          cardShadow,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            borderWidth,
            borderRadius: radiusCard,
            maxHeight: isWeb ? '92dvh' : '94%',
          },
        ]}
      >
        <View style={[styles.header, { borderBottomColor: colors.dividerColor }]}>
          <View style={styles.headerTitleWrap}>
            <FontAwesome6 name="location-dot" size={16} color={colors.primary} />
            <Text style={[styles.headerTitle, { color: colors.text }]}>
              Promover para Novo Relato
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            disabled={saving}
            hitSlop={8}
            accessibilityLabel="Fechar seletor de mapa"
            style={[
              styles.closeBtn,
              { backgroundColor: colors.surfaceMuted },
              isWeb ? styles.webPointer : null,
            ]}
          >
            <FontAwesome6 name="xmark" size={15} color={colors.text} />
          </Pressable>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollBody}
        >
          {/* Resumo da atualização que será promovida */}
          <View
            style={[
              styles.summaryCard,
              {
                backgroundColor: colors.surfaceMuted,
                borderColor: colors.border,
                borderRadius: radiusInput,
              },
            ]}
          >
            {thumbUri ? (
              <Pressable
                onPress={() => onZoomPhoto?.({ thumbUri, fullUri })}
                style={[
                  styles.thumbWrap,
                  { borderColor: colors.border, borderRadius: radiusInput },
                  isWeb ? styles.webPointer : null,
                ]}
              >
                <Image source={{ uri: thumbUri }} style={styles.thumbImg} resizeMode="cover" />
              </Pressable>
            ) : null}

            <View style={styles.summaryMeta}>
              <Text numberOfLines={1} style={[styles.summaryTitle, { color: colors.text }]}>
                {authorName}
              </Text>
              <Text
                style={[
                  styles.summarySub,
                  { color: colors.textSecondary, fontVariant: typography.fontVariant },
                ]}
              >
                {formatDateTimePtBr(update?.created_at)}
              </Text>
              <Text numberOfLines={1} style={[styles.summarySub, { color: colors.textMuted }]}>
                Pai: {parentPothole?.street_address || 'Localização por GPS'}
              </Text>
            </View>
          </View>

          {/* Instrução + coordenadas */}
          <View
            style={[
              styles.instructionPill,
              {
                backgroundColor: pickedCoords ? colors.successSoft : colors.accentSoft,
                borderColor: pickedCoords ? colors.success : colors.primary,
                borderRadius: radiusInput,
              },
            ]}
          >
            <FontAwesome6
              name={pickedCoords ? 'circle-check' : 'hand-pointer'}
              size={13}
              color={pickedCoords ? colors.success : colors.primary}
            />
            <Text
              style={[
                styles.instructionText,
                {
                  color: pickedCoords ? colors.success : colors.primary,
                  fontVariant: typography.fontVariant,
                },
              ]}
            >
              {pickedCoords
                ? `Ponto marcado: ${pickedCoords.latitude.toFixed(6)}, ${pickedCoords.longitude.toFixed(6)} (arraste para ajustar)`
                : 'Toque no mapa abaixo para marcar o local exato deste problema na via.'}
            </Text>
          </View>

          {/* Mapa interativo Leaflet */}
          <View
            style={[
              styles.mapWrap,
              {
                height: isDesktopWeb ? 320 : 250,
                borderColor: colors.border,
                borderWidth,
                borderRadius: radiusCard,
              },
            ]}
          >
            {isWeb ? (
              React.createElement('iframe', {
                ref: iframeRef,
                srcDoc: htmlSource,
                title: 'Selecionar localização do novo relato',
                style: {
                  width: '100%',
                  height: '100%',
                  border: 'none',
                  display: 'block',
                },
              })
            ) : (
              <NativeWebView
                ref={webViewRef}
                originWhitelist={['*']}
                source={{ html: htmlSource, baseUrl: 'https://olhonavia.app/' }}
                style={styles.nativeWebView}
                javaScriptEnabled
                domStorageEnabled
                nestedScrollEnabled
                onMessage={handleNativeMessage}
              />
            )}
          </View>

          {/* Status inicial do novo relato */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Status do Novo Relato
            </Text>
            <View style={styles.statusRow}>
              <Pressable
                onPress={() => setStatus('open')}
                style={[
                  styles.statusBtn,
                  {
                    backgroundColor: status === 'open' ? colors.dangerSoft : colors.surfaceMuted,
                    borderColor: status === 'open' ? colors.danger : colors.border,
                    borderWidth,
                    borderRadius: radiusButton,
                  },
                  isWeb ? styles.webPointer : null,
                ]}
              >
                <FontAwesome6
                  name="triangle-exclamation"
                  size={12}
                  color={status === 'open' ? colors.danger : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.statusBtnText,
                    { color: status === 'open' ? colors.danger : colors.textSecondary },
                  ]}
                >
                  Problema na Via
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setStatus('fixed')}
                style={[
                  styles.statusBtn,
                  {
                    backgroundColor: status === 'fixed' ? colors.successSoft : colors.surfaceMuted,
                    borderColor: status === 'fixed' ? colors.success : colors.border,
                    borderWidth,
                    borderRadius: radiusButton,
                  },
                  isWeb ? styles.webPointer : null,
                ]}
              >
                <FontAwesome6
                  name="circle-check"
                  size={12}
                  color={status === 'fixed' ? colors.success : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.statusBtnText,
                    { color: status === 'fixed' ? colors.success : colors.textSecondary },
                  ]}
                >
                  Já foi Resolvido
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Endereço preenchido via Nominatim */}
          <View style={styles.fieldGroup}>
            <View style={styles.labelWithSpinner}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Endereço (Rua — Bairro — Cidade)
              </Text>
              {geocoding ? <ActivityIndicator size="small" color={colors.primary} /> : null}
            </View>
            <TextInput
              value={streetAddress}
              onChangeText={setStreetAddress}
              placeholder="Toque no mapa ou digite a rua..."
              placeholderTextColor={colors.textMuted}
              editable={!saving}
              style={[
                styles.textInput,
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

          {/* Comentário opcional */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Comentário (opcional)
            </Text>
            <TextInput
              value={comment}
              onChangeText={setComment}
              placeholder="Observação do novo relato..."
              placeholderTextColor={colors.textMuted}
              maxLength={280}
              editable={!saving}
              style={[
                styles.textInput,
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

          {errorMsg ? (
            <Text style={[styles.errorText, { color: colors.danger }]}>{errorMsg}</Text>
          ) : null}

          <View style={styles.footerRow}>
            <SecondaryButton
              compact
              label="Cancelar"
              disabled={saving}
              onPress={onClose}
              style={styles.flexOne}
            />
            <SaveButton
              compact
              label={saving ? 'Criando...' : 'Criar Novo Relato'}
              icon="check"
              loading={saving}
              disabled={!pickedCoords || saving}
              onPress={handleConfirmPromote}
              style={styles.flexOne}
            />
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 55,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dialogCard: {
    width: '100%',
    overflow: 'hidden',
  },
  dialogCardWide: {
    maxWidth: 720,
  },
  webPointer: Platform.select({
    web: { cursor: 'pointer' },
    default: {},
  }),
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    padding: 16,
    gap: 12,
  },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderWidth: 1,
  },
  thumbWrap: {
    width: 52,
    height: 52,
    borderWidth: 1,
    overflow: 'hidden',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  summaryMeta: {
    flex: 1,
    gap: 2,
  },
  summaryTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  summarySub: {
    fontSize: 11.5,
  },
  instructionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
  },
  instructionText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  mapWrap: {
    width: '100%',
    overflow: 'hidden',
  },
  nativeWebView: {
    flex: 1,
  },
  fieldGroup: {
    gap: 5,
  },
  labelWithSpinner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  statusRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statusBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 9,
    paddingHorizontal: 10,
  },
  statusBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  textInput: {
    minHeight: 42,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13.5,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  flexOne: {
    flex: 1,
  },
});

export default AdminPromoteUpdateModal;
