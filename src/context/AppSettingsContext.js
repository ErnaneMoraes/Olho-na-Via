import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { setAppSoundsEnabled as syncSoundEffectsEnabled } from '../services/soundEffectsService';
import { MATERIAL_YOU_DARK_THEME, MATERIAL_YOU_THEME, THEME_IDS } from '../theme/themes';

const SETTINGS_STORAGE_KEY = '@olhonavia:settings';

export function getAnonymousModeConfirmationCopy(nextAnonymous) {
  if (nextAnonymous) {
    return {
      title: 'Modo Anônimo',
      message:
        "No modo anônimo, seu apelido ficará oculto para o público ('Usuário Anônimo'), mas os administradores do sistema ainda poderão visualizar sua identidade para moderação e prevenção de abusos.",
      icon: 'user-secret',
      confirmLabel: 'OK',
      cancelLabel: 'Cancelar',
    };
  }
  return {
    title: 'Modo Identificado',
    message:
      'Ao desativar o modo anônimo, outros usuários poderão ver seu apelido nas próximas ocorrências e verificações que você publicar.',
    icon: 'user-check',
    confirmLabel: 'OK',
    cancelLabel: 'Cancelar',
  };
}

function normalizeMapRadiusKm(value) {
  if (value === null || value === 'all') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
}

const DEFAULT_SETTINGS = {
  defaultAnonymous: false,
  anonymousInRanking: false,
  appSoundsEnabled: true,
  cameraShutterSound: true,
  darkMode: false,
  adminModeEnabled: true,
  mapRadiusKm: 5,
};

const AppSettingsContext = createContext(null);

export function AppSettingsProvider({ children }) {
  const [defaultAnonymous, setDefaultAnonymousState] = useState(false);
  const [anonymousInRanking, setAnonymousInRankingState] = useState(false);
  const [appSoundsEnabled, setAppSoundsEnabledState] = useState(true);
  const [darkMode, setDarkModeState] = useState(false);
  const [adminModeEnabled, setAdminModeEnabledState] = useState(true);
  const [mapRadiusKm, setMapRadiusKmState] = useState(5);
  const [dataVersion, setDataVersion] = useState(0);
  const [isSettingsReady, setIsSettingsReady] = useState(false);
  const settingsRef = useRef({ ...DEFAULT_SETTINGS });

  useEffect(() => {
    let active = true;
    async function hydrate() {
      try {
        const rawSettings = await AsyncStorage.getItem(SETTINGS_STORAGE_KEY);
        if (!active) return;

        if (rawSettings) {
          const parsed = JSON.parse(rawSettings);
          const nextDefaultAnonymous = Boolean(parsed.defaultAnonymous);
          const nextAnonymousInRanking = Boolean(parsed.anonymousInRanking);
          const nextAppSoundsEnabled =
            parsed.appSoundsEnabled === undefined ? true : Boolean(parsed.appSoundsEnabled);
          const nextDarkMode = Boolean(parsed.darkMode);
          const nextAdminMode =
            parsed.adminModeEnabled === undefined ? true : Boolean(parsed.adminModeEnabled);
          const nextMapRadiusKm =
            parsed.mapRadiusKm === undefined ? 5 : normalizeMapRadiusKm(parsed.mapRadiusKm);
          settingsRef.current = {
            defaultAnonymous: nextDefaultAnonymous,
            anonymousInRanking: nextAnonymousInRanking,
            appSoundsEnabled: nextAppSoundsEnabled,
            cameraShutterSound: nextAppSoundsEnabled,
            darkMode: nextDarkMode,
            adminModeEnabled: nextAdminMode,
            mapRadiusKm: nextMapRadiusKm,
          };
          setDefaultAnonymousState(nextDefaultAnonymous);
          setAnonymousInRankingState(nextAnonymousInRanking);
          setAppSoundsEnabledState(nextAppSoundsEnabled);
          setDarkModeState(nextDarkMode);
          setAdminModeEnabledState(nextAdminMode);
          setMapRadiusKmState(nextMapRadiusKm);
        }
      } catch {
        // Fallback silencioso para padrões seguros
      } finally {
        if (active) setIsSettingsReady(true);
      }
    }

    hydrate();
    return () => {
      active = false;
    };
  }, []);

  const persistSettings = useCallback(async (patch) => {
    const merged = {
      ...DEFAULT_SETTINGS,
      ...settingsRef.current,
      ...patch,
    };
    merged.mapRadiusKm =
      merged.mapRadiusKm === undefined ? 5 : normalizeMapRadiusKm(merged.mapRadiusKm);
    const nextSounds =
      merged.appSoundsEnabled === undefined
        ? Boolean(merged.cameraShutterSound)
        : Boolean(merged.appSoundsEnabled);
    merged.appSoundsEnabled = nextSounds;
    merged.cameraShutterSound = nextSounds;
    settingsRef.current = merged;
    setDefaultAnonymousState(Boolean(merged.defaultAnonymous));
    setAnonymousInRankingState(Boolean(merged.anonymousInRanking));
    setAppSoundsEnabledState(nextSounds);
    setDarkModeState(Boolean(merged.darkMode));
    setAdminModeEnabledState(
      merged.adminModeEnabled === undefined ? true : Boolean(merged.adminModeEnabled)
    );
    setMapRadiusKmState(merged.mapRadiusKm);
    try {
      await AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Ignora erro de escrita pontual
    }
  }, []);

  const setDefaultAnonymous = useCallback(
    (value) => persistSettings({ defaultAnonymous: Boolean(value) }),
    [persistSettings]
  );

  const setAnonymousInRanking = useCallback(
    (value) => persistSettings({ anonymousInRanking: Boolean(value) }),
    [persistSettings]
  );

  const setAppSoundsEnabled = useCallback(
    (value) => {
      const next = Boolean(value);
      return persistSettings({ appSoundsEnabled: next, cameraShutterSound: next });
    },
    [persistSettings]
  );

  const setCameraShutterSound = setAppSoundsEnabled;

  useEffect(() => {
    syncSoundEffectsEnabled(appSoundsEnabled);
  }, [appSoundsEnabled]);

  const setDarkMode = useCallback(
    (value) => persistSettings({ darkMode: Boolean(value) }),
    [persistSettings]
  );

  const toggleDarkMode = useCallback(
    () => persistSettings({ darkMode: !settingsRef.current.darkMode }),
    [persistSettings]
  );

  const setAdminModeEnabled = useCallback(
    (value) => persistSettings({ adminModeEnabled: Boolean(value) }),
    [persistSettings]
  );

  const setMapRadiusKm = useCallback(
    (value) => persistSettings({ mapRadiusKm: normalizeMapRadiusKm(value) }),
    [persistSettings]
  );

  const toggleAdminMode = useCallback(
    () => persistSettings({ adminModeEnabled: !settingsRef.current.adminModeEnabled }),
    [persistSettings]
  );

  const getAdminFlags = useCallback(
    (session) => {
      const isRealAdmin = Boolean(session?.isAdmin && !session?.isDemo);
      const effectiveIsAdmin = Boolean(isRealAdmin && adminModeEnabled);
      return { isRealAdmin, effectiveIsAdmin };
    },
    [adminModeEnabled]
  );

  const notifyDataRestored = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  const activeTheme = darkMode ? MATERIAL_YOU_DARK_THEME : MATERIAL_YOU_THEME;

  const value = useMemo(
    () => ({
      themeId: THEME_IDS.MATERIAL_YOU,
      theme: activeTheme,
      colors: activeTheme.colors,
      isDark: darkMode,
      darkMode,
      setDarkMode,
      toggleDarkMode,
      shape: activeTheme.shape,
      radiusCard: activeTheme.shape.radiusCard,
      radiusButton: activeTheme.shape.radiusButton,
      radiusInput: activeTheme.shape.radiusInput,
      borderWidth: activeTheme.shape.borderWidth,
      cardShadow: activeTheme.cardShadow,
      typography: activeTheme.typography,
      isMaterialYouTheme: true,
      isGoogleMapsTheme: true,
      settings: {
        defaultAnonymous,
        anonymousInRanking,
        appSoundsEnabled,
        cameraShutterSound: appSoundsEnabled,
        darkMode,
        adminModeEnabled,
        mapRadiusKm,
      },
      defaultAnonymous,
      setDefaultAnonymous,
      anonymousInRanking,
      setAnonymousInRanking,
      postAnonymously: defaultAnonymous,
      setPostAnonymously: setDefaultAnonymous,
      appSoundsEnabled,
      setAppSoundsEnabled,
      cameraShutterSound: appSoundsEnabled,
      setCameraShutterSound,
      adminModeEnabled,
      setAdminModeEnabled,
      toggleAdminMode,
      mapRadiusKm,
      setMapRadiusKm,
      getAdminFlags,
      dataVersion,
      notifyDataRestored,
      isSettingsReady,
    }),
    [
      activeTheme,
      darkMode,
      setDarkMode,
      toggleDarkMode,
      defaultAnonymous,
      setDefaultAnonymous,
      anonymousInRanking,
      setAnonymousInRanking,
      appSoundsEnabled,
      setAppSoundsEnabled,
      setCameraShutterSound,
      adminModeEnabled,
      setAdminModeEnabled,
      toggleAdminMode,
      mapRadiusKm,
      setMapRadiusKm,
      getAdminFlags,
      dataVersion,
      notifyDataRestored,
      isSettingsReady,
    ]
  );

  return <AppSettingsContext.Provider value={value}>{children}</AppSettingsContext.Provider>;
}

export function useAppSettings() {
  const ctx = useContext(AppSettingsContext);
  if (!ctx) {
    throw new Error('useAppSettings deve ser usado dentro de AppSettingsProvider');
  }
  return ctx;
}
