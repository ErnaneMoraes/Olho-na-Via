import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { checkIsAdmin } from './adminService';
import { recordDiagnosticEvent } from './diagnosticLogService';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import { logRemoteTelemetry } from './telemetryService';

const AUTH_USERS_KEY = '@olhonavia:auth_users';
const AUTH_SESSION_KEY = '@olhonavia:auth_session';
const REMEMBER_ME_KEY = '@olhonavia:remember_me';
const SAVED_EMAIL_KEY = '@olhonavia:saved_email';
const HASH_DOMAIN_TAG = 'OlhoNaVia::LGPD::v1';

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function generateRandomSaltHex() {
  const bytes = await Crypto.getRandomBytesAsync(16);
  return bytesToHex(bytes);
}

async function hashPasswordWithSalt(password, saltHex) {
  const payload = `${HASH_DOMAIN_TAG}:${saltHex}:${password}`;
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, payload);
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export async function getRememberMePreferences() {
  try {
    const [rememberFlag, savedEmail] = await Promise.all([
      AsyncStorage.getItem(REMEMBER_ME_KEY),
      AsyncStorage.getItem(SAVED_EMAIL_KEY),
    ]);
    const rememberMe = rememberFlag !== 'false';
    return {
      rememberMe,
      savedEmail: rememberMe && savedEmail ? savedEmail : '',
    };
  } catch {
    return { rememberMe: true, savedEmail: '' };
  }
}

export async function saveRememberMePreferences({ rememberMe = true, email = '' } = {}) {
  const shouldRemember = Boolean(rememberMe);
  const cleanEmail = normalizeEmail(email);
  try {
    await AsyncStorage.setItem(REMEMBER_ME_KEY, shouldRemember ? 'true' : 'false');
    if (shouldRemember && cleanEmail) {
      await AsyncStorage.setItem(SAVED_EMAIL_KEY, cleanEmail);
    } else {
      await AsyncStorage.removeItem(SAVED_EMAIL_KEY);
    }
  } catch {
    // Preferência local não crítica
  }
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function createAuthError(message, code = null) {
  const err = new Error(message);
  err.isAuthError = true;
  if (code) err.code = code;
  return err;
}

function translateSupabaseAuthError(error) {
  const msg = String(error?.message || '').toLowerCase();
  if (msg.includes('invalid login credentials')) {
    return 'E-mail ou senha inválidos.';
  }
  if (msg.includes('user already registered') || msg.includes('already been registered')) {
    return 'Já existe uma conta cadastrada com este e-mail.';
  }
  if (msg.includes('password should be at least')) {
    return 'A senha deve ter pelo menos 6 caracteres.';
  }
  if (msg.includes('rate limit') || msg.includes('too many requests')) {
    return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
  }
  if (msg.includes('network') || msg.includes('fetch')) {
    return 'Sem conexão com a nuvem no momento. Verifique sua internet ou use o Modo Demonstração.';
  }
  return error?.message || 'Não foi possível autenticar na nuvem.';
}

async function fetchSupabaseProfilePreferences(userId) {
  if (!userId || !supabase) return null;
  const res = await supabase
    .from('profiles')
    .select('nickname, anonymous_in_ranking, onboarding_completed, whats_new_seen_version')
    .eq('id', userId)
    .maybeSingle();

  if (!res.error) {
    return res.data || null;
  }

  const errMsg = String(res.error.message || '');
  if (
    res.error.code === '42703' ||
    errMsg.includes('anonymous_in_ranking') ||
    errMsg.includes('onboarding_completed') ||
    errMsg.includes('whats_new_seen_version')
  ) {
    const fallback = await supabase
      .from('profiles')
      .select('nickname, anonymous_in_ranking')
      .eq('id', userId)
      .maybeSingle();
    if (!fallback.error) {
      return fallback.data || null;
    }
    const minFallback = await supabase
      .from('profiles')
      .select('nickname')
      .eq('id', userId)
      .maybeSingle();
    return minFallback.data ? { ...minFallback.data, anonymous_in_ranking: false } : null;
  }

  return null;
}

async function updateSupabaseProfileFlags(userId, { onboardingCompleted, whatsNewSeenVersion } = {}) {
  if (!userId || !supabase) return;
  const payload = {};
  if (typeof onboardingCompleted === 'boolean') {
    payload.onboarding_completed = onboardingCompleted;
  }
  if (typeof whatsNewSeenVersion === 'string') {
    payload.whats_new_seen_version = whatsNewSeenVersion;
  }
  if (Object.keys(payload).length === 0) return;

  try {
    const { error } = await supabase.from('profiles').update(payload).eq('id', userId);
    if (error && error.code !== '42703') {
      await recordDiagnosticEvent('AUTH', 'Aviso ao sincronizar preferências de tela no perfil');
    }
  } catch {
    // Falha silenciosa em modo offline; AsyncStorage mantém estado local
  }
}

/**
 * Adaptador local em conformidade com a LGPD usando AsyncStorage + expo-crypto.
 * Mantido para Modo Demonstração e fallback quando o .env não estiver configurado.
 */
export const LocalAsyncStorageAuthAdapter = {
  async getStoredUsers() {
    const raw = await AsyncStorage.getItem(AUTH_USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  },

  async saveStoredUsers(users) {
    await AsyncStorage.setItem(AUTH_USERS_KEY, JSON.stringify(users));
  },

  async register({ nickname, email, password }) {
    const cleanNickname = String(nickname || '').trim();
    const cleanEmail = normalizeEmail(email);
    const rawPassword = String(password || '');

    if (cleanNickname.length < 2) {
      throw createAuthError('Informe um Apelido com pelo menos 2 caracteres.');
    }
    if (!isValidEmail(cleanEmail)) {
      throw createAuthError('Informe um endereço de e-mail válido.');
    }
    if (rawPassword.length < 6) {
      throw createAuthError('A senha deve ter pelo menos 6 caracteres.');
    }

    const users = await this.getStoredUsers();
    const existingUser = users.find((u) => u.email === cleanEmail);
    if (existingUser) {
      const candidateHash = await hashPasswordWithSalt(rawPassword, existingUser.salt);
      if (candidateHash === existingUser.passwordHash) {
        const session = {
          userId: existingUser.id,
          nickname: existingUser.nickname,
          isDemo: false,
          isAdmin: false,
          provider: 'local_lgpd',
          loggedInAt: new Date().toISOString(),
        };
        await AsyncStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
        await recordDiagnosticEvent('AUTH', 'E-mail já cadastrado: login automático local');
        return session;
      }
      throw createAuthError(
        'Este e-mail já possui cadastro. Alteramos para a aba Entrar — digite sua senha ou use outro e-mail.',
        'EMAIL_ALREADY_REGISTERED'
      );
    }

    const salt = await generateRandomSaltHex();
    const passwordHash = await hashPasswordWithSalt(rawPassword, salt);
    const nowIso = new Date().toISOString();

    const newUser = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      nickname: cleanNickname,
      email: cleanEmail,
      salt,
      passwordHash,
      createdAt: nowIso,
    };

    await this.saveStoredUsers([...users, newUser]);

    const session = {
      userId: newUser.id,
      nickname: newUser.nickname,
      isDemo: false,
      isAdmin: false,
      provider: 'local_lgpd',
      loggedInAt: nowIso,
    };
    await AsyncStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    await saveRememberMePreferences({ rememberMe: true, email: cleanEmail });
    await recordDiagnosticEvent('AUTH', 'Cadastro local concluído com hash SHA-256 + salt');
    return session;
  },

  async login({ email, password, rememberMe = true }) {
    const cleanEmail = normalizeEmail(email);
    const rawPassword = String(password || '');

    if (!isValidEmail(cleanEmail)) {
      throw createAuthError('Informe um endereço de e-mail válido.');
    }
    if (!rawPassword) {
      throw createAuthError('Informe sua senha para entrar.');
    }

    const users = await this.getStoredUsers();
    const user = users.find((u) => u.email === cleanEmail);
    if (!user) {
      throw createAuthError('E-mail ou senha inválidos.');
    }

    const candidateHash = await hashPasswordWithSalt(rawPassword, user.salt);
    if (candidateHash !== user.passwordHash) {
      await recordDiagnosticEvent('AUTH', 'Tentativa de login com credenciais inválidas');
      throw createAuthError('E-mail ou senha inválidos.');
    }

    const session = {
      userId: user.id,
      nickname: user.nickname,
      isDemo: false,
      isAdmin: false,
      provider: 'local_lgpd',
      loggedInAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    await saveRememberMePreferences({ rememberMe, email: cleanEmail });
    await recordDiagnosticEvent('AUTH', 'Login local autenticado com sucesso');
    return session;
  },

  async loginDemo() {
    const session = {
      userId: 'demo_olhonavia',
      nickname: 'Cidadão Demo',
      isDemo: true,
      isAdmin: false,
      provider: 'demo_local',
      loggedInAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    await recordDiagnosticEvent('AUTH', 'Sessão iniciada em Modo Demonstração');
    return session;
  },

  async getCurrentSession() {
    try {
      const rememberFlag = await AsyncStorage.getItem(REMEMBER_ME_KEY);
      if (rememberFlag === 'false') {
        await AsyncStorage.removeItem(AUTH_SESSION_KEY);
        return null;
      }
      const raw = await AsyncStorage.getItem(AUTH_SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.userId ? parsed : null;
    } catch {
      return null;
    }
  },

  async updateSession(patch) {
    const current = await this.getCurrentSession();
    if (!current) return null;
    const updated = { ...current, ...patch };
    await AsyncStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(updated));
    return updated;
  },

  async logout() {
    await AsyncStorage.removeItem(AUTH_SESSION_KEY);
    await recordDiagnosticEvent('AUTH', 'Sessão encerrada pelo usuário');
  },

  async updateOwnPassword(newPassword) {
    const rawNext = String(newPassword || '');
    const rawSession = await AsyncStorage.getItem(AUTH_SESSION_KEY);
    const parsedSession = rawSession ? JSON.parse(rawSession) : null;
    if (!parsedSession?.userId || parsedSession?.isDemo) {
      throw createAuthError('Modo Demonstração não permite alteração de senha.');
    }
    if (rawNext.length < 6) {
      throw createAuthError('A nova senha deve ter pelo menos 6 caracteres.');
    }

    const users = await this.getStoredUsers();
    const userIndex = users.findIndex((u) => u.id === parsedSession.userId);
    if (userIndex < 0) {
      throw createAuthError('Conta local não encontrada.');
    }

    const nextSalt = await generateRandomSaltHex();
    const nextHash = await hashPasswordWithSalt(rawNext, nextSalt);
    users[userIndex] = {
      ...users[userIndex],
      salt: nextSalt,
      passwordHash: nextHash,
      updatedAt: new Date().toISOString(),
    };
    await this.saveStoredUsers(users);
    await recordDiagnosticEvent('AUTH', 'Senha local atualizada pelo usuário');
    return { success: true, message: 'Senha atualizada com sucesso!' };
  },

  async completeForcedPasswordChange(newPassword) {
    const res = await this.updateOwnPassword(newPassword);
    await this.updateSession({ forcePasswordChange: false });
    return res;
  },

  async checkLiveForcePasswordChange() {
    const current = await this.getCurrentSession();
    return Boolean(current?.forcePasswordChange);
  },
};

/**
 * Adaptador Supabase Auth (nuvem) com fallback seguro ao Modo Demonstração.
 */
export const SupabaseAuthAdapter = {
  async register({ nickname, email, password }) {
    const cleanNickname = String(nickname || '').trim();
    const cleanEmail = normalizeEmail(email);
    const rawPassword = String(password || '');

    if (cleanNickname.length < 2) {
      throw createAuthError('Informe um Apelido com pelo menos 2 caracteres.');
    }
    if (!isValidEmail(cleanEmail)) {
      throw createAuthError('Informe um endereço de e-mail válido.');
    }
    if (rawPassword.length < 6) {
      throw createAuthError('A senha deve ter pelo menos 6 caracteres.');
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: rawPassword,
      options: {
        data: { nickname: cleanNickname },
      },
    });

    const errMsgLower = String(error?.message || '').toLowerCase();
    const isDuplicateEmail =
      errMsgLower.includes('already registered') ||
      errMsgLower.includes('already exists') ||
      errMsgLower.includes('already been registered') ||
      (!error &&
        Array.isArray(data?.user?.identities) &&
        data.user.identities.length === 0);

    if (isDuplicateEmail) {
      const autoSignIn = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: rawPassword,
      });

      if (autoSignIn.data?.user && autoSignIn.data?.session) {
        let resolvedNickname =
          autoSignIn.data.user.user_metadata?.nickname || cleanNickname || 'Cidadão';
        let resolvedAnonymousInRanking = false;
        try {
          const profile = await fetchSupabaseProfilePreferences(autoSignIn.data.user.id);
          if (profile?.nickname) {
            resolvedNickname = profile.nickname;
          }
          if (typeof profile?.anonymous_in_ranking === 'boolean') {
            resolvedAnonymousInRanking = profile.anonymous_in_ranking;
          }
        } catch {
          // Mantém apelido disponível
        }

        const isAdmin = await checkIsAdmin(autoSignIn.data.user.id);
        const session = {
          userId: autoSignIn.data.user.id,
          nickname: resolvedNickname,
          anonymousInRanking: resolvedAnonymousInRanking,
          isDemo: false,
          isAdmin: Boolean(isAdmin),
          forcePasswordChange: Boolean(
            autoSignIn.data.user.user_metadata?.force_password_change
          ),
          provider: 'supabase',
          loggedInAt: new Date().toISOString(),
        };
        await AsyncStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
        await recordDiagnosticEvent('AUTH', 'E-mail já cadastrado: login automático Supabase');
        return session;
      }

      await recordDiagnosticEvent('AUTH', 'E-mail duplicado direcionado para aba Entrar');
      throw createAuthError(
        'Este e-mail já possui cadastro. Alteramos para a aba Entrar — digite sua senha ou use outro e-mail.',
        'EMAIL_ALREADY_REGISTERED'
      );
    }

    if (error) {
      await recordDiagnosticEvent('AUTH', 'Falha no cadastro Supabase');
      logRemoteTelemetry({
        category: 'signup_err',
        severity: 'error',
        eventCode: String(error?.code || 'SIGNUP_FAILED'),
        message: translateSupabaseAuthError(error),
        email: cleanEmail,
        metadata: { rawCode: error?.code || null },
      });
      throw createAuthError(translateSupabaseAuthError(error));
    }

    let activeUser = data?.user || null;
    let activeSession = data?.session || null;

    if (!activeSession) {
      const signInRes = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: rawPassword,
      });
      if (signInRes.error || !signInRes.data?.session) {
        await recordDiagnosticEvent('AUTH', 'Cadastro criado, mas falha ao iniciar sessão imediata');
        throw createAuthError(
          translateSupabaseAuthError(signInRes.error) ||
            'Conta criada! Não foi possível iniciar sessão automática agora. Tente entrar novamente.'
        );
      }
      activeSession = signInRes.data.session;
      activeUser = signInRes.data.user || activeUser;
    }

    if (activeUser?.id) {
      try {
        const { error: profileError } = await supabase
          .from('profiles')
          .upsert({ id: activeUser.id, nickname: cleanNickname }, { onConflict: 'id' });
        if (profileError) {
          await recordDiagnosticEvent('AUTH', 'Aviso ao salvar perfil após cadastro');
        }
      } catch {
        // Não bloqueia a entrada se a gravação auxiliar de perfil falhar pontualmente
      }
    }

    const isAdmin = activeUser?.id ? await checkIsAdmin(activeUser.id) : false;
    const session = {
      userId: activeUser?.id || `usr_${Date.now()}`,
      nickname: cleanNickname,
      anonymousInRanking: false,
      onboardingCompleted: false,
      whatsNewSeenVersion: null,
      isDemo: false,
      isAdmin: Boolean(isAdmin),
      provider: 'supabase',
      loggedInAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    await saveRememberMePreferences({ rememberMe: true, email: cleanEmail });
    await recordDiagnosticEvent('AUTH', 'Cadastro em nuvem Supabase concluído com login imediato');
    logRemoteTelemetry({
      category: 'auth_ok',
      severity: 'info',
      eventCode: 'SIGNUP_SUCCESS',
      message: 'Novo usuário cadastrado com sucesso',
      userId: activeUser?.id || null,
      email: cleanEmail,
    });
    return session;
  },

  async login({ email, password, rememberMe = true }) {
    const cleanEmail = normalizeEmail(email);
    const rawPassword = String(password || '');

    if (!isValidEmail(cleanEmail)) {
      throw createAuthError('Informe um endereço de e-mail válido.');
    }
    if (!rawPassword) {
      throw createAuthError('Informe sua senha para entrar.');
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password: rawPassword,
    });

    if (error || !data?.user) {
      await recordDiagnosticEvent('AUTH', 'Falha no login Supabase');
      logRemoteTelemetry({
        category: 'auth_fail',
        severity: 'warning',
        eventCode: String(error?.code || 'LOGIN_FAILED'),
        message: translateSupabaseAuthError(error),
        email: cleanEmail,
        metadata: { rawMessage: String(error?.message || '').slice(0, 80) },
      });
      throw createAuthError(translateSupabaseAuthError(error));
    }

    let resolvedNickname = data.user.user_metadata?.nickname || 'Cidadão';
    let resolvedAnonymousInRanking = false;
    let resolvedOnboardingCompleted = false;
    let resolvedWhatsNewSeenVersion = null;
    try {
      const profile = await fetchSupabaseProfilePreferences(data.user.id);
      if (profile?.nickname) {
        resolvedNickname = profile.nickname;
      } else {
        await supabase
          .from('profiles')
          .upsert({ id: data.user.id, nickname: resolvedNickname }, { onConflict: 'id' });
      }
      if (typeof profile?.anonymous_in_ranking === 'boolean') {
        resolvedAnonymousInRanking = profile.anonymous_in_ranking;
      }
      if (typeof profile?.onboarding_completed === 'boolean') {
        resolvedOnboardingCompleted = profile.onboarding_completed;
      }
      if (typeof profile?.whats_new_seen_version === 'string') {
        resolvedWhatsNewSeenVersion = profile.whats_new_seen_version;
      }
    } catch {
      // Usa apelido dos metadados se a leitura de perfil falhar pontualmente
    }

    const isAdmin = await checkIsAdmin(data.user.id);
    const session = {
      userId: data.user.id,
      nickname: resolvedNickname,
      anonymousInRanking: resolvedAnonymousInRanking,
      onboardingCompleted: resolvedOnboardingCompleted,
      whatsNewSeenVersion: resolvedWhatsNewSeenVersion,
      isDemo: false,
      isAdmin: Boolean(isAdmin),
      forcePasswordChange: Boolean(data.user.user_metadata?.force_password_change),
      provider: 'supabase',
      loggedInAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    await saveRememberMePreferences({ rememberMe, email: cleanEmail });
    await recordDiagnosticEvent('AUTH', 'Login Supabase autenticado');
    logRemoteTelemetry({
      category: 'auth_ok',
      severity: 'info',
      eventCode: 'LOGIN_SUCCESS',
      message: isAdmin ? 'Login administrativo realizado' : 'Login realizado com sucesso',
      userId: data.user.id,
      email: cleanEmail,
      metadata: { isAdmin: Boolean(isAdmin) },
    });
    return session;
  },

  async loginDemo() {
    return LocalAsyncStorageAuthAdapter.loginDemo();
  },

  async getCurrentSession() {
    try {
      const rememberFlag = await AsyncStorage.getItem(REMEMBER_ME_KEY);
      if (rememberFlag === 'false') {
        if (supabase) {
          try {
            await supabase.auth.signOut();
          } catch {
            // Garante limpeza local mesmo offline
          }
        }
        await AsyncStorage.removeItem(AUTH_SESSION_KEY);
        return null;
      }
    } catch {
      // Segue para leitura normal da sessão
    }

    const cached = await LocalAsyncStorageAuthAdapter.getCurrentSession();
    if (cached?.isDemo) {
      return cached;
    }

    try {
      const { data } = await supabase.auth.getSession();
      let activeUser = data?.session?.user;
      if (!activeUser) {
        if (cached && !cached.isDemo) {
          await AsyncStorage.removeItem(AUTH_SESSION_KEY);
        }
        return null;
      }

      try {
        const { data: liveData } = await supabase.auth.getUser();
        if (liveData?.user?.id === activeUser.id) {
          activeUser = liveData.user;
        }
      } catch {
        // Mantém fallback da sessão em cache se estiver offline
      }

      let resolvedNickname =
        cached?.nickname || activeUser.user_metadata?.nickname || 'Cidadão';
      let resolvedAnonymousInRanking = Boolean(cached?.anonymousInRanking);
      let resolvedOnboardingCompleted = Boolean(cached?.onboardingCompleted);
      let resolvedWhatsNewSeenVersion = cached?.whatsNewSeenVersion || null;
      try {
        const profile = await fetchSupabaseProfilePreferences(activeUser.id);
        if (profile?.nickname) {
          resolvedNickname = profile.nickname;
        }
        if (typeof profile?.anonymous_in_ranking === 'boolean') {
          resolvedAnonymousInRanking = profile.anonymous_in_ranking;
        }
        if (typeof profile?.onboarding_completed === 'boolean') {
          resolvedOnboardingCompleted = profile.onboarding_completed;
        }
        if (typeof profile?.whats_new_seen_version === 'string') {
          resolvedWhatsNewSeenVersion = profile.whats_new_seen_version;
        }
      } catch {
        // Mantém fallback em cache
      }

      const isAdmin = await checkIsAdmin(activeUser.id);
      const hydrated = {
        ...(cached || {}),
        userId: activeUser.id,
        nickname: resolvedNickname,
        anonymousInRanking: resolvedAnonymousInRanking,
        onboardingCompleted: resolvedOnboardingCompleted,
        whatsNewSeenVersion: resolvedWhatsNewSeenVersion,
        isDemo: false,
        isAdmin: Boolean(isAdmin),
        forcePasswordChange: Boolean(activeUser.user_metadata?.force_password_change),
        provider: 'supabase',
        loggedInAt: cached?.loggedInAt || new Date().toISOString(),
      };
      await AsyncStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(hydrated));
      return hydrated;
    } catch {
      return cached ? { ...cached, isAdmin: false } : null;
    }
  },

  async updateSession(patch) {
    return LocalAsyncStorageAuthAdapter.updateSession(patch);
  },

  async updateUserScreenPreferences({ onboardingCompleted, whatsNewSeenVersion } = {}) {
    const patch = {};
    if (typeof onboardingCompleted === 'boolean') {
      patch.onboardingCompleted = onboardingCompleted;
    }
    if (typeof whatsNewSeenVersion === 'string') {
      patch.whatsNewSeenVersion = whatsNewSeenVersion;
    }
    const updated = await LocalAsyncStorageAuthAdapter.updateSession(patch);
    if (updated?.userId && !updated?.isDemo) {
      await updateSupabaseProfileFlags(updated.userId, {
        onboardingCompleted,
        whatsNewSeenVersion,
      });
    }
    return updated;
  },

  async logout() {
    const cached = await LocalAsyncStorageAuthAdapter.getCurrentSession();
    if (!cached?.isDemo && supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Garante limpeza local mesmo offline
      }
    }
    await LocalAsyncStorageAuthAdapter.logout();
  },

  async updateOwnPassword(newPassword) {
    const rawNext = String(newPassword || '');
    const rawSession = await AsyncStorage.getItem(AUTH_SESSION_KEY);
    const parsedSession = rawSession ? JSON.parse(rawSession) : null;
    if (!parsedSession?.userId || parsedSession?.isDemo) {
      throw createAuthError('Modo Demonstração não permite alteração de senha.');
    }
    if (!isSupabaseConfigured() || !supabase) {
      return LocalAsyncStorageAuthAdapter.updateOwnPassword(rawNext);
    }
    if (rawNext.length < 6) {
      throw createAuthError('A nova senha deve ter pelo menos 6 caracteres.');
    }

    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr || !userData?.user?.id) {
      throw createAuthError('Sessão expirada. Faça login novamente para atualizar sua senha.');
    }

    const { error: updateErr } = await supabase.auth.updateUser({
      password: rawNext,
      data: { force_password_change: false },
    });
    if (updateErr) {
      throw createAuthError(translateSupabaseAuthError(updateErr));
    }

    await this.updateSession({ forcePasswordChange: false });
    await recordDiagnosticEvent('AUTH', 'Senha da conta atualizada pelo usuário');
    return { success: true, message: 'Senha atualizada com sucesso!' };
  },

  async completeForcedPasswordChange(newPassword) {
    const res = await this.updateOwnPassword(newPassword);
    await recordDiagnosticEvent('AUTH', 'Troca obrigatória de senha concluída pelo usuário');
    return res;
  },

  async checkLiveForcePasswordChange() {
    if (!isSupabaseConfigured() || !supabase) {
      return LocalAsyncStorageAuthAdapter.checkLiveForcePasswordChange();
    }
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data?.user) return false;
      const required = Boolean(data.user.user_metadata?.force_password_change);
      await this.updateSession({ forcePasswordChange: required });
      return required;
    } catch {
      return false;
    }
  },
};

/**
 * Fábrica desacoplada selecionando Supabase Auth quando configurado ou fallback local LGPD.
 */
export function createAuthService(adapter) {
  return {
    register: (payload) => adapter.register(payload),
    login: (payload) => adapter.login(payload),
    loginDemo: () => adapter.loginDemo(),
    getCurrentSession: () => adapter.getCurrentSession(),
    updateSession: (patch) => adapter.updateSession(patch),
    updateUserScreenPreferences: (prefs) =>
      typeof adapter.updateUserScreenPreferences === 'function'
        ? adapter.updateUserScreenPreferences(prefs)
        : adapter.updateSession({
            ...(typeof prefs?.onboardingCompleted === 'boolean'
              ? { onboardingCompleted: prefs.onboardingCompleted }
              : {}),
            ...(typeof prefs?.whatsNewSeenVersion === 'string'
              ? { whatsNewSeenVersion: prefs.whatsNewSeenVersion }
              : {}),
          }),
    logout: () => adapter.logout(),
    updateOwnPassword: (newPassword) => adapter.updateOwnPassword(newPassword),
    completeForcedPasswordChange: (newPassword) =>
      adapter.completeForcedPasswordChange(newPassword),
    checkLiveForcePasswordChange: () => adapter.checkLiveForcePasswordChange(),
    getRememberMePreferences,
    saveRememberMePreferences,
  };
}

export const authService = createAuthService(
  isSupabaseConfigured() ? SupabaseAuthAdapter : LocalAsyncStorageAuthAdapter
);
