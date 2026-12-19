import { Dimensions, Platform } from 'react-native';
import { APP_VERSION } from '../constants/appVersion';
import { isSupabaseConfigured, supabase } from './supabaseClient';

const PII_KEY_PATTERN = /(email|e-mail|password|senha|token|session|secret|cpf|ip)/i;

export function maskEmailForLog(email) {
  const clean = String(email || '').trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return null;
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (!domain) return null;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

export function detectClientPlatform() {
  if (Platform.OS === 'android') return 'android_apk';
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'web') {
    const width = Dimensions.get('window')?.width || 0;
    return width >= 900 ? 'web_desktop' : 'web_mobile';
  }
  return String(Platform.OS || 'unknown');
}

function sanitizeTelemetryMeta(meta) {
  if (!meta || typeof meta !== 'object') return {};
  const safe = {};
  for (const [k, v] of Object.entries(meta)) {
    if (PII_KEY_PATTERN.test(k)) continue;
    if (typeof v === 'string') {
      safe[k] = v.slice(0, 140);
    } else if (typeof v === 'number' || typeof v === 'boolean') {
      safe[k] = v;
    }
  }
  return safe;
}

/**
 * Envia evento de telemetria LGPD-safe para `app_telemetry_logs` sem bloquear a UI.
 */
export async function logRemoteTelemetry({
  category = 'app_err',
  severity = 'info',
  eventCode = 'EVENT',
  message = '',
  userId = null,
  email = null,
  metadata = {},
} = {}) {
  if (!isSupabaseConfigured() || !supabase) return false;
  try {
    const { error } = await supabase.rpc('log_app_telemetry', {
      p_category: String(category || 'app_err').slice(0, 32),
      p_severity: String(severity || 'info').slice(0, 16),
      p_event_code: String(eventCode || 'EVENT').slice(0, 64),
      p_message: String(message || '').slice(0, 240),
      p_user_id: userId || null,
      p_masked_email: maskEmailForLog(email),
      p_platform: detectClientPlatform(),
      p_app_version: `v${APP_VERSION}`,
      p_metadata: sanitizeTelemetryMeta(metadata),
    });
    return !error;
  } catch {
    return false;
  }
}
