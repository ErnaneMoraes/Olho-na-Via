import { Platform } from 'react-native';

let Haptics = null;
if (Platform.OS !== 'web') {
  try {
    // Carregamento condicional para evitar erro no bundle Web
    // eslint-disable-next-line global-require
    Haptics = require('expo-haptics');
  } catch {
    Haptics = null;
  }
}

export function hapticSelection() {
  if (Platform.OS === 'web' || !Haptics?.selectionAsync) return;
  try {
    Haptics.selectionAsync().catch(() => {});
  } catch {}
}

export function hapticLight() {
  if (Platform.OS === 'web' || !Haptics?.impactAsync) return;
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  } catch {}
}

export function hapticSuccess() {
  if (Platform.OS === 'web' || !Haptics?.notificationAsync) return;
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  } catch {}
}

export function hapticWarning() {
  if (Platform.OS === 'web' || !Haptics?.notificationAsync) return;
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  } catch {}
}

export function hapticError() {
  if (Platform.OS === 'web' || !Haptics?.notificationAsync) return;
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  } catch {}
}
