import { FontAwesome6, MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { NativeShareCardBridge } from './src/components/NativeShareCardBridge';
import { NativeSoundBridge } from './src/components/NativeSoundBridge';
import { WHATS_NEW_V1_9_11_KEY, WHATS_NEW_VERSION } from './src/components/WhatsNewModal';
import { AppSettingsProvider, useAppSettings } from './src/context/AppSettingsContext';
import { AuthScreen } from './src/screens/AuthScreen';
import { MapHomeScreen } from './src/screens/MapHomeScreen';
import { ONBOARDING_STORAGE_KEY, OnboardingScreen } from './src/screens/OnboardingScreen';
import { authService } from './src/services/authService';
import { potholeRepository } from './src/services/potholeRepository';

function AppRootContent() {
  const {
    colors,
    isDark,
    isSettingsReady,
    defaultAnonymous,
    setDefaultAnonymous,
    setAnonymousInRanking,
  } = useAppSettings();
  const [session, setSession] = useState(null);
  const [authInitialMode, setAuthInitialMode] = useState('login');
  const [demoOnboardingDone, setDemoOnboardingDone] = useState(false);
  const [bootReady, setBootReady] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    if (document.body) {
      document.body.style.backgroundColor = isDark ? '#121417' : '#F1F3F4';
    }
  }, [isDark]);

  useEffect(() => {
    let active = true;
    async function hydrateAppState() {
      try {
        const [currentSession, onboardingFlag] = await Promise.all([
          authService.getCurrentSession(),
          AsyncStorage.getItem(ONBOARDING_STORAGE_KEY),
        ]);
        if (active) {
          setSession(currentSession);
          setDemoOnboardingDone(onboardingFlag === 'true');
        }
      } finally {
        if (active) setBootReady(true);
      }
    }
    hydrateAppState();
    return () => {
      active = false;
    };
  }, []);

  const handleSetAnonymousMode = useCallback(
    async (nextValue) => {
      const target = Boolean(nextValue);
      await setDefaultAnonymous(target);
      if (!session || session.isDemo) return;
      const updated = await authService.updateSession({ isAnonymousMode: target });
      if (updated) {
        setSession(updated);
      }
    },
    [session, setDefaultAnonymous]
  );

  const handleSetAnonymousInRanking = useCallback(
    async (nextValue) => {
      const target = Boolean(nextValue);
      if (!session || session.isDemo) return;
      await potholeRepository.updateAnonymousInRanking(target, {
        nickname: session.nickname,
        isDemoSession: Boolean(session.isDemo),
      });
      await setAnonymousInRanking(target);
      const updated = await authService.updateSession({ anonymousInRanking: target });
      if (updated) {
        setSession(updated);
      } else {
        setSession((prev) => (prev ? { ...prev, anonymousInRanking: target } : prev));
      }
    },
    [session, setAnonymousInRanking]
  );

  const handleToggleAnonymousMode = useCallback(async () => {
    if (!session || session.isDemo) return;
    const currentMode =
      typeof session.isAnonymousMode === 'boolean' ? session.isAnonymousMode : defaultAnonymous;
    await handleSetAnonymousMode(!currentMode);
  }, [session, defaultAnonymous, handleSetAnonymousMode]);

  const handleLogout = useCallback(async () => {
    await authService.logout();
    setAuthInitialMode('login');
    setSession(null);
  }, []);

  const handleRequestCreateAccount = useCallback(async () => {
    await authService.logout();
    setAuthInitialMode('register');
    setSession(null);
  }, []);

  const handleUpdateNickname = useCallback(async (nextNickname) => {
    const clean = String(nextNickname || '').trim();
    if (!clean) return;
    await authService.updateSession({ nickname: clean });
    setSession((prev) => (prev ? { ...prev, nickname: clean } : prev));
  }, []);

  const handleCompleteOnboarding = useCallback(async () => {
    AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, 'true').catch(() => {});
    AsyncStorage.setItem(WHATS_NEW_V1_9_11_KEY, 'true').catch(() => {});
    if (session?.isDemo) {
      setDemoOnboardingDone(true);
      return;
    }
    const updated = await authService.updateUserScreenPreferences({
      onboardingCompleted: true,
      whatsNewSeenVersion: WHATS_NEW_VERSION,
    });
    if (updated) {
      setSession(updated);
    } else {
      setSession((prev) =>
        prev
          ? {
              ...prev,
              onboardingCompleted: true,
              whatsNewSeenVersion: WHATS_NEW_VERSION,
            }
          : prev
      );
    }
  }, [session?.isDemo]);

  const handleWhatsNewSeen = useCallback(
    async (version = WHATS_NEW_VERSION) => {
      AsyncStorage.setItem(WHATS_NEW_V1_9_11_KEY, 'true').catch(() => {});
      if (!session || session.isDemo) return;
      const updated = await authService.updateUserScreenPreferences({
        whatsNewSeenVersion: version,
      });
      if (updated) {
        setSession(updated);
      } else {
        setSession((prev) => (prev ? { ...prev, whatsNewSeenVersion: version } : prev));
      }
    },
    [session]
  );

  const isOnboardingCompleted = session
    ? session.isDemo
      ? demoOnboardingDone
      : Boolean(session.onboardingCompleted)
    : true;

  const handleForcePasswordChangeResolved = useCallback(() => {
    setSession((prev) => (prev ? { ...prev, forcePasswordChange: false } : prev));
  }, []);

  if (!isSettingsReady || !bootReady) {
    return (
      <View style={[styles.loadingRoot, { backgroundColor: colors.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
          Carregando Olho na Via...
        </Text>
      </View>
    );
  }

  return (
    <>
      <NativeSoundBridge />
      <NativeShareCardBridge />
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {!session ? (
        <AuthScreen
          initialMode={authInitialMode}
          onAuthenticated={(nextSession) => {
            setAuthInitialMode('login');
            setSession(nextSession);
          }}
        />
      ) : !isOnboardingCompleted ? (
        <View style={[styles.loadingRoot, { backgroundColor: colors.background }]}>
          <OnboardingScreen visible onComplete={handleCompleteOnboarding} />
        </View>
      ) : (
        <MapHomeScreen
          session={session}
          onToggleAnonymousMode={handleToggleAnonymousMode}
          onSetAnonymousMode={handleSetAnonymousMode}
          onSetAnonymousInRanking={handleSetAnonymousInRanking}
          onNicknameUpdated={handleUpdateNickname}
          onForcePasswordChangeResolved={handleForcePasswordChangeResolved}
          onWhatsNewSeen={handleWhatsNewSeen}
          onLogout={handleLogout}
          onRequestCreateAccount={handleRequestCreateAccount}
        />
      )}
    </>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    ...FontAwesome6.font,
    ...MaterialCommunityIcons.font,
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    const ensureMeta = (name, content) => {
      let tag = document.querySelector(`meta[name="${name}"]`);
      if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute('name', name);
        document.head.appendChild(tag);
      }
      tag.setAttribute('content', content);
    };

    ensureMeta(
      'viewport',
      'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover'
    );
    ensureMeta('mobile-web-app-capable', 'yes');
    ensureMeta('color-scheme', 'light dark');

    const ensureSystemThemeColor = (mediaQuery, content) => {
      let tag = document.querySelector(`meta[name="theme-color"][media="${mediaQuery}"]`);
      if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute('name', 'theme-color');
        tag.setAttribute('media', mediaQuery);
        document.head.appendChild(tag);
      }
      tag.setAttribute('content', content);
    };

    document
      .querySelectorAll('meta[name="theme-color"]:not([media])')
      .forEach((el) => el.parentNode?.removeChild(el));
    ensureSystemThemeColor('(prefers-color-scheme: light)', '#FFFFFF');
    ensureSystemThemeColor('(prefers-color-scheme: dark)', '#121417');

    const styleId = 'olhonavia-fa6-fonts';
    if (document.getElementById(styleId)) return;

    const rules = Object.entries({
      ...(FontAwesome6.font || {}),
      ...(MaterialCommunityIcons.font || {}),
    })
      .map(([family, asset]) => {
        const uri = typeof asset === 'string' ? asset : asset?.uri;
        if (!uri) return '';
        return `@font-face { font-family: '${family}'; src: url('${uri}') format('truetype'); font-display: swap; }`;
      })
      .filter(Boolean)
      .join('\n');

    if (!rules) return;
    const styleEl = document.createElement('style');
    styleEl.id = styleId;
    styleEl.type = 'text/css';
    styleEl.appendChild(document.createTextNode(rules));
    document.head.appendChild(styleEl);
  }, []);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <AppSettingsProvider>
          <AppRootContent />
        </AppSettingsProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
