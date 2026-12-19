import AsyncStorage from '@react-native-async-storage/async-storage';
import { canCapturePotholePhotos } from '../utils/devicePlatform';
import { recordDiagnosticEvent } from './diagnosticLogService';
import {
  fetchPendingReviewsSummaryByPotholeIds,
  hasUserPendingReviewForPothole,
  notifyRepairSubmitted,
} from './notificationService';
import {
  cacheRemoteThumbnail,
  deletePotholePhotos,
  potholeMediaStorage,
} from './potholeMediaService';
import { formatDateTimePtBr } from './potholeSeedService';
import { isSupabaseConfigured, supabase } from './supabaseClient';

const REPORTS_STORAGE_KEY = '@olhonavia:reports';
const SEED_UPDATES_STORAGE_KEY = '@olhonavia:seed_updates';
const COMMENTS_STORAGE_KEY = '@olhonavia:comments';
const VISITOR_DEVICE_ID_KEY = '@olhonavia:visitor_device_id';

const EARTH_RADIUS_KM = 6371;

export function calculateDistanceKm(lat1, lng1, lat2, lng2) {
  const aLat = Number(lat1);
  const aLng = Number(lng1);
  const bLat = Number(lat2);
  const bLng = Number(lng2);
  if (
    !Number.isFinite(aLat) ||
    !Number.isFinite(aLng) ||
    !Number.isFinite(bLat) ||
    !Number.isFinite(bLng)
  ) {
    return Infinity;
  }

  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const radLat1 = toRad(aLat);
  const radLat2 = toRad(bLat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(radLat1) * Math.cos(radLat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return EARTH_RADIUS_KM * c;
}

export function getBoundingBoxForRadius(latitude, longitude, radiusKm) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  const r = Number(radiusKm);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(r) || r <= 0) {
    return null;
  }

  const latDelta = r / 111.32;
  const cosLat = Math.max(0.01, Math.cos((lat * Math.PI) / 180));
  const lngDelta = r / (111.32 * cosLat);

  return {
    minLat: lat - latDelta,
    maxLat: lat + latDelta,
    minLng: lng - lngDelta,
    maxLng: lng + lngDelta,
  };
}

let cachedVisitorDeviceId = null;

function generateRandomVisitorUuid() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // Fallback para ambientes sem crypto.randomUUID
  }
  const part = () => Math.random().toString(36).slice(2, 10);
  return `v_${Date.now().toString(36)}_${part()}_${part()}`;
}

export async function getOrCreateVisitorDeviceId() {
  if (cachedVisitorDeviceId) {
    return cachedVisitorDeviceId;
  }

  try {
    const existing = await AsyncStorage.getItem(VISITOR_DEVICE_ID_KEY);
    if (existing && existing.trim()) {
      cachedVisitorDeviceId = existing.trim();
      return cachedVisitorDeviceId;
    }
  } catch {
    // Segue para gerar identificador em memória/storage
  }

  const created = generateRandomVisitorUuid();
  cachedVisitorDeviceId = created;
  try {
    await AsyncStorage.setItem(VISITOR_DEVICE_ID_KEY, created);
  } catch {
    // Ignora falha pontual de escrita
  }
  return created;
}

export async function recordUniquePotholeView(potholeId) {
  const idStr = String(potholeId || '').trim();
  if (
    !idStr ||
    !isSupabaseConfigured() ||
    idStr.startsWith('seed-') ||
    idStr.startsWith('rep_')
  ) {
    return null;
  }

  try {
    const visitorId = await getOrCreateVisitorDeviceId();
    const { data, error } = await supabase.rpc('record_pothole_view', {
      p_pothole_id: idStr,
      p_visitor_id: visitorId,
    });

    if (error || data === null || data === undefined) {
      return null;
    }

    const parsed = Number(data);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function createRepositoryError(message) {
  const err = new Error(message);
  err.isRepositoryError = true;
  return err;
}

function assertNotDemoSession(isDemoSession) {
  if (isDemoSession) {
    throw createRepositoryError(
      'Modo Demonstração é somente leitura. Crie uma conta gratuita ou faça login para registrar ou atualizar ocorrências.'
    );
  }
}

function assertMobilePlatform() {
  if (!canCapturePotholePhotos()) {
    throw createRepositoryError(
      'Registro exclusivo pelo celular. Abra o Olho na Via no navegador do seu smartphone ou no aplicativo Android.'
    );
  }
}

async function readSeedOverrides() {
  try {
    const raw = await AsyncStorage.getItem(SEED_UPDATES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function cleanupReportAllPhotos(report) {
  if (!report) return;
  const tasks = [deletePotholePhotos(report.thumbUri, report.fullUri)];
  if (Array.isArray(report.verifications)) {
    for (const entry of report.verifications) {
      tasks.push(deletePotholePhotos(entry.thumbUri, entry.fullUri));
    }
  }
  await Promise.all(tasks);
}

function maskPotholeForDemo(item) {
  if (!item) return item;
  const maskedVerifications = Array.isArray(item.verifications)
    ? item.verifications.map((v) => ({
        ...v,
        authorNickname: 'Cidadão (oculto)',
        authorUserId: null,
        isAnonymous: true,
      }))
    : [];

  return {
    ...item,
    authorNickname: 'Cidadão (oculto)',
    authorUserId: null,
    isAnonymous: true,
    verifications: maskedVerifications,
  };
}

async function mapCloudVerificationRow(row) {
  const cachedThumb = await cacheRemoteThumbnail(row.thumb_url);
  const isAnon = Boolean(row.is_anonymous);
  return {
    id: row.id,
    status: row.status === 'fixed' ? 'fixed' : 'open',
    statusLabel: row.status === 'fixed' ? 'Já foi Resolvido' : 'Continua em Aberto',
    note: row.note || '',
    isAnonymous: isAnon,
    authorNickname: isAnon ? 'Usuário Anônimo' : row.author_nickname || 'Cidadão',
    authorUserId: row.user_id || null,
    thumbUri: cachedThumb,
    remoteThumbUrl: row.thumb_url || null,
    fullUri: row.full_url || null,
    createdAt: formatDateTimePtBr(row.created_at),
    createdAtIso: row.created_at,
  };
}

async function readLocalCommentsMap() {
  try {
    const raw = await AsyncStorage.getItem(COMMENTS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function writeLocalCommentsMap(map) {
  await AsyncStorage.setItem(COMMENTS_STORAGE_KEY, JSON.stringify(map || {}));
}

function mapCommentRow(row, isDemoSession = false) {
  const rawReplyNick = row.reply_to_nickname || row.replyToNickname || null;
  return {
    id: row.id,
    potholeId: row.pothole_id || row.potholeId || null,
    userId: isDemoSession ? null : row.user_id || row.userId || null,
    parentId: row.parent_id || row.parentId || null,
    replyToNickname: rawReplyNick
      ? isDemoSession
        ? 'Cidadão (oculto)'
        : String(rawReplyNick).trim() || null
      : null,
    replyToUserId: isDemoSession ? null : row.reply_to_user_id || row.replyToUserId || null,
    authorNickname: isDemoSession
      ? 'Cidadão (oculto)'
      : String(row.author_nickname || row.authorNickname || 'Cidadão').trim() || 'Cidadão',
    content: String(row.content || ''),
    createdAt: row.createdAt || formatDateTimePtBr(row.created_at),
    createdAtIso: row.created_at || row.createdAtIso || '',
  };
}

async function fetchCommentsCountByPotholeIds(potholeIds = []) {
  const cleanIds = Array.isArray(potholeIds) ? potholeIds.filter(Boolean) : [];
  if (!isSupabaseConfigured() || cleanIds.length === 0) {
    return {};
  }

  try {
    const { data, error } = await supabase
      .from('pothole_comments')
      .select('pothole_id')
      .in('pothole_id', cleanIds);

    if (error || !Array.isArray(data)) {
      return {};
    }

    const counts = {};
    for (const row of data) {
      if (!row?.pothole_id) continue;
      counts[row.pothole_id] = (counts[row.pothole_id] || 0) + 1;
    }
    return counts;
  } catch {
    return {};
  }
}

const STORAGE_BUCKET = 'pothole-photos';
const recoveredOriginalPhotoCache = new Map();
const DEMO_PLACEHOLDER_NAMES = new Set([
  'demonstracao',
  'demonstração',
  'modo demonstracao',
  'modo demonstração',
  'demo',
  'visitante',
  'guest',
]);

export function getCurrentWeekRange(now = new Date()) {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const dayOfWeek = base.getDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const startDate = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + diffToMonday,
    0,
    0,
    0,
    0
  );
  const endDate = new Date(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate() + 6,
    23,
    59,
    59,
    999
  );
  const pad2 = (n) => String(n).padStart(2, '0');
  const rangeLabel = `${pad2(startDate.getDate())}/${pad2(startDate.getMonth() + 1)} a ${pad2(
    endDate.getDate()
  )}/${pad2(endDate.getMonth() + 1)}`;

  return {
    startDate,
    endDate,
    startIso: startDate.toISOString(),
    endIso: endDate.toISOString(),
    rangeLabel,
  };
}

const CITY_PLACEHOLDERS = new Set([
  'sua cidade',
  'cidade não informada',
  'região detectada por gps',
  'via localizada no mapa',
  'via localizada por gps',
  'localização detectada por gps',
]);

export function normalizeCityName(cityName) {
  return String(cityName || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function isRealCityName(cityName) {
  const clean = String(cityName || '').trim();
  if (!clean) return false;
  return !CITY_PLACEHOLDERS.has(clean.toLowerCase());
}

export function extractCityFromAddress(streetAddress, explicitCity = null) {
  if (isRealCityName(explicitCity)) return String(explicitCity).trim();
  const addr = String(streetAddress || '').trim();
  if (!addr.includes(' — ')) return null;
  const parts = addr
    .split(' — ')
    .map((p) => p.trim())
    .filter(Boolean);
  const candidate = parts[parts.length - 1] || '';
  return isRealCityName(candidate) ? candidate : null;
}

function buildRadiusScopeChecker(userLocation = null, radiusKm = null, city = undefined) {
  const isCityAll = city === 'all';
  const hasExplicitCity = typeof city === 'string' && city.trim().length > 0 && !isCityAll;
  const normalizedTargetCity = hasExplicitCity ? normalizeCityName(city) : '';

  const isUnboundedAll = isCityAll || radiusKm === null || radiusKm === 'all';
  const numericRadius = isUnboundedAll ? NaN : Number(radiusKm);
  const hasValidLocation =
    userLocation &&
    Number.isFinite(Number(userLocation.latitude)) &&
    Number.isFinite(Number(userLocation.longitude));
  const useRadiusFilter =
    !hasExplicitCity &&
    !isUnboundedAll &&
    hasValidLocation &&
    Number.isFinite(numericRadius) &&
    numericRadius > 0;

  return {
    resolvedCity: isCityAll ? 'all' : hasExplicitCity ? city.trim() : null,
    resolvedRadiusKm: isUnboundedAll ? null : Number.isFinite(numericRadius) ? numericRadius : null,
    isWithinSelectedRadius: (lat, lng, rowCity = null, streetAddress = null) => {
      if (isCityAll) return true;
      if (hasExplicitCity) {
        const resolved = extractCityFromAddress(streetAddress, rowCity);
        return Boolean(resolved && normalizeCityName(resolved) === normalizedTargetCity);
      }
      if (!useRadiusFilter) return true;
      return (
        calculateDistanceKm(
          Number(userLocation.latitude),
          Number(userLocation.longitude),
          Number(lat),
          Number(lng)
        ) <= numericRadius
      );
    },
  };
}

function isDemoPlaceholderNickname(name) {
  const clean = String(name || '').trim().toLowerCase();
  if (!clean) return false;
  return DEMO_PLACEHOLDER_NAMES.has(clean);
}

export async function syncWeeklyRankingSnapshot(actorUserId) {
  if (!isSupabaseConfigured() || !actorUserId) {
    return null;
  }
  try {
    const { data, error } = await supabase.rpc('evaluate_weekly_ranking_notifications', {
      p_actor_user_id: actorUserId,
    });
    if (error) {
      return null;
    }
    return data || { evaluated: true };
  } catch {
    // Execução best-effort caso a migração SQL ainda não tenha sido aplicada
    return null;
  }
}

function finalizeRankingEntries(bucketsMap) {
  const sorted = Array.from(bucketsMap.values())
    .filter((entry) => entry.totalPoints > 0 && !isDemoPlaceholderNickname(entry.nickname))
    .sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) {
        return b.totalPoints - a.totalPoints;
      }
      if (b.reportsCount !== a.reportsCount) {
        return b.reportsCount - a.reportsCount;
      }
      return a.earliestActivityTs - b.earliestActivityTs;
    });

  return sorted.map((entry, idx) => ({
    rank: idx + 1,
    userId: entry.userId,
    nickname: entry.nickname || 'Cidadão',
    isAnonymousInRanking: Boolean(entry.isAnonymousInRanking),
    reportsCount: entry.reportsCount,
    verificationsCount: entry.verificationsCount,
    commentsCount: entry.commentsCount,
    totalPoints: entry.totalPoints,
  }));
}

function extractStorageFilename(url) {
  if (!url || typeof url !== 'string') return null;
  const clean = url.split('?')[0];
  const parts = clean.split('/').filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : null;
}

export const VERIFICATION_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export function getVerificationCooldownInfo(pothole, userId, nowMs = Date.now()) {
  const empty = {
    isLimited: false,
    remainingMs: 0,
    remainingHours: 0,
    nextAllowedAtIso: null,
  };
  if (!pothole || !userId) {
    return empty;
  }

  let latestRestrictedTs = 0;

  if (pothole.authorUserId === userId) {
    const createdTs = Date.parse(pothole.createdAtIso || '');
    if (Number.isFinite(createdTs) && nowMs - createdTs < VERIFICATION_COOLDOWN_MS) {
      latestRestrictedTs = Math.max(latestRestrictedTs, createdTs);
    }
  }

  if (Array.isArray(pothole.verifications)) {
    for (const entry of pothole.verifications) {
      if (!entry || entry.authorUserId !== userId) continue;
      const hasPhoto = Boolean(
        entry.thumbUri || entry.fullUri || entry.remoteThumbUrl || entry.thumb_url || entry.full_url
      );
      if (!hasPhoto) continue;
      if (isInitialSnapshotVerification(entry, pothole.createdAtIso)) continue;

      const entryTs = Date.parse(entry.createdAtIso || entry.created_at || '');
      if (Number.isFinite(entryTs) && nowMs - entryTs < VERIFICATION_COOLDOWN_MS) {
        latestRestrictedTs = Math.max(latestRestrictedTs, entryTs);
      }
    }
  }

  if (!latestRestrictedTs) {
    return empty;
  }

  const nextAllowedTs = latestRestrictedTs + VERIFICATION_COOLDOWN_MS;
  const remainingMs = Math.max(0, nextAllowedTs - nowMs);
  if (remainingMs <= 0) {
    return empty;
  }

  return {
    isLimited: true,
    remainingMs,
    remainingHours: Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000))),
    nextAllowedAtIso: new Date(nextAllowedTs).toISOString(),
  };
}

export function isInitialSnapshotVerification(entry, potholeCreatedAtIso) {
  if (!entry) return false;
  const hasPhoto = Boolean(
    entry.thumbUri || entry.fullUri || entry.remoteThumbUrl || entry.thumb_url || entry.full_url
  );
  if (!hasPhoto || entry.status !== 'open') return false;
  const entryTs = Date.parse(entry.createdAtIso || entry.created_at || '');
  const potholeTs = Date.parse(potholeCreatedAtIso || '');
  if (!Number.isFinite(entryTs) || !Number.isFinite(potholeTs)) return false;
  return Math.abs(entryTs - potholeTs) <= 5000;
}

function resolveOriginalPhotoFromRowAndUpdates(row, updatesList = [], cachedThumb = null) {
  const snapshotEntry = updatesList.find((u) => isInitialSnapshotVerification(u, row?.created_at));
  if (snapshotEntry) {
    return {
      originalThumbUri:
        snapshotEntry.thumbUri || snapshotEntry.remoteThumbUrl || snapshotEntry.fullUri || null,
      originalFullUri:
        snapshotEntry.fullUri || snapshotEntry.thumbUri || snapshotEntry.remoteThumbUrl || null,
      originalSnapshotUpdateId: snapshotEntry.id || null,
    };
  }

  const rowFullName = extractStorageFilename(row?.full_url);
  const rowThumbName = extractStorageFilename(row?.thumb_url);
  const rowMatchesAnyUpdate = updatesList.some((u) => {
    const uFullName = extractStorageFilename(u?.fullUri);
    const uThumbName = extractStorageFilename(u?.remoteThumbUrl || u?.thumbUri);
    return (
      (rowFullName && uFullName && rowFullName === uFullName) ||
      (rowThumbName && uThumbName && rowThumbName === uThumbName) ||
      (row?.full_url && u?.fullUri && row.full_url === u.fullUri) ||
      (row?.thumb_url &&
        (u?.remoteThumbUrl === row.thumb_url || u?.thumbUri === row.thumb_url))
    );
  });

  if (!rowMatchesAnyUpdate && (row?.thumb_url || row?.full_url)) {
    return {
      originalThumbUri: cachedThumb || row.thumb_url || row.full_url || null,
      originalFullUri: row.full_url || row.thumb_url || null,
      originalSnapshotUpdateId: null,
    };
  }

  const oldestOpenWithDistinctPhoto = [...updatesList]
    .reverse()
    .find(
      (u) =>
        u?.status === 'open' &&
        Boolean(u.thumbUri || u.remoteThumbUrl || u.fullUri) &&
        u.fullUri !== row?.full_url
    );
  if (oldestOpenWithDistinctPhoto) {
    return {
      originalThumbUri:
        oldestOpenWithDistinctPhoto.thumbUri ||
        oldestOpenWithDistinctPhoto.remoteThumbUrl ||
        oldestOpenWithDistinctPhoto.fullUri ||
        null,
      originalFullUri:
        oldestOpenWithDistinctPhoto.fullUri ||
        oldestOpenWithDistinctPhoto.thumbUri ||
        oldestOpenWithDistinctPhoto.remoteThumbUrl ||
        null,
      originalSnapshotUpdateId: null,
    };
  }

  return {
    originalThumbUri: null,
    originalFullUri: null,
    originalSnapshotUpdateId: null,
  };
}

async function archiveOriginalPhotoBeforeOverwrite({
  potholeId,
  dbPothole,
  activeUserId,
  incomingThumbUrl = null,
  incomingFullUrl = null,
}) {
  if (
    !isSupabaseConfigured() ||
    !potholeId ||
    !dbPothole ||
    !activeUserId ||
    (!dbPothole.thumb_url && !dbPothole.full_url)
  ) {
    return null;
  }

  if (
    (incomingThumbUrl && dbPothole.thumb_url === incomingThumbUrl) ||
    (incomingFullUrl && dbPothole.full_url === incomingFullUrl)
  ) {
    return null;
  }

  try {
    const { data: existingUpdates } = await supabase
      .from('pothole_updates')
      .select('id, status, thumb_url, full_url, created_at')
      .eq('pothole_id', potholeId);

    if (Array.isArray(existingUpdates)) {
      const alreadyArchived = existingUpdates.some(
        (u) =>
          (dbPothole.thumb_url && u.thumb_url === dbPothole.thumb_url) ||
          (dbPothole.full_url && u.full_url === dbPothole.full_url) ||
          isInitialSnapshotVerification(u, dbPothole.created_at)
      );
      if (alreadyArchived) {
        return null;
      }
    }

    const isAnon = Boolean(dbPothole.is_anonymous);
    const { data: insertedSnapshot, error } = await supabase
      .from('pothole_updates')
      .insert({
        pothole_id: potholeId,
        user_id: activeUserId,
        author_nickname: isAnon
          ? 'Usuário Anônimo'
          : String(dbPothole.author_nickname || 'Cidadão').trim() || 'Cidadão',
        is_anonymous: isAnon,
        status: 'open',
        note: String(dbPothole.comment || '').trim() || 'Registro inicial do problema na via.',
        thumb_url: dbPothole.thumb_url || null,
        full_url: dbPothole.full_url || null,
        created_at: dbPothole.created_at || new Date().toISOString(),
      })
      .select(
        'id, pothole_id, user_id, author_nickname, is_anonymous, status, note, thumb_url, full_url, created_at'
      )
      .single();

    if (error || !insertedSnapshot) {
      return null;
    }

    return insertedSnapshot;
  } catch {
    return null;
  }
}

async function recoverOriginalPhotoForPothole(pothole) {
  if (!pothole?.id || !pothole?.isCloudReport || !isSupabaseConfigured()) {
    return null;
  }
  if (pothole.originalThumbUri || pothole.originalFullUri) {
    return {
      thumbUri: pothole.originalThumbUri || pothole.originalFullUri,
      fullUri: pothole.originalFullUri || pothole.originalThumbUri,
    };
  }
  if (recoveredOriginalPhotoCache.has(pothole.id)) {
    return recoveredOriginalPhotoCache.get(pothole.id);
  }

  const targetTs = Date.parse(pothole.createdAtIso || '');
  if (!Number.isFinite(targetTs)) {
    return null;
  }

  try {
    const windowStartIso = new Date(targetTs - 60000).toISOString();
    const windowEndIso = new Date(targetTs + 60000).toISOString();
    const [{ data: files, error }, { data: nearbyPotholes }] = await Promise.all([
      supabase.storage
        .from(STORAGE_BUCKET)
        .list('originals', { limit: 300, sortBy: { column: 'created_at', order: 'desc' } }),
      supabase
        .from('potholes')
        .select('id, full_url')
        .gte('created_at', windowStartIso)
        .lte('created_at', windowEndIso),
    ]);

    if (error || !Array.isArray(files) || files.length === 0) {
      return null;
    }

    const usedNames = new Set();
    const ownFullName = extractStorageFilename(pothole.fullUri);
    if (ownFullName) usedNames.add(ownFullName);
    if (Array.isArray(pothole.verifications)) {
      for (const v of pothole.verifications) {
        const name = extractStorageFilename(v?.fullUri || v?.remoteThumbUrl || v?.thumbUri);
        if (name) usedNames.add(name);
      }
    }
    if (Array.isArray(nearbyPotholes)) {
      for (const np of nearbyPotholes) {
        const name = extractStorageFilename(np?.full_url);
        if (name) usedNames.add(name);
      }
    }

    let bestFile = null;
    let bestDiff = Infinity;
    const MAX_WINDOW_MS = 30000;
    for (const f of files) {
      if (!f?.name || usedNames.has(f.name) || !f.created_at) continue;
      const fTs = Date.parse(f.created_at);
      if (!Number.isFinite(fTs)) continue;
      const diff = Math.abs(fTs - targetTs);
      if (diff <= MAX_WINDOW_MS && diff < bestDiff) {
        bestDiff = diff;
        bestFile = f;
      }
    }

    if (!bestFile) {
      recoveredOriginalPhotoCache.set(pothole.id, null);
      return null;
    }

    const { data: thumbPub } = supabase.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(`thumbs/${bestFile.name}`);
    const { data: fullPub } = supabase.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(`originals/${bestFile.name}`);

    if (!thumbPub?.publicUrl && !fullPub?.publicUrl) {
      recoveredOriginalPhotoCache.set(pothole.id, null);
      return null;
    }

    const cachedThumb = await cacheRemoteThumbnail(thumbPub?.publicUrl || fullPub?.publicUrl);
    const result = {
      thumbUri: cachedThumb || thumbPub?.publicUrl || fullPub?.publicUrl,
      fullUri: fullPub?.publicUrl || thumbPub?.publicUrl,
    };
    recoveredOriginalPhotoCache.set(pothole.id, result);
    return result;
  } catch {
    return null;
  }
}

export const RESOLVED_MAIN_MAP_DAYS = 7;
export const RESOLVED_TAB_MAX_DAYS = 14;

export function getResolvedAgeDays(pothole, nowMs = Date.now()) {
  if (!pothole || pothole.status !== 'fixed') return null;
  let iso = pothole.resolvedAtIso || null;
  if (!iso && Array.isArray(pothole.verifications)) {
    const fixedVer = pothole.verifications.find((v) => v?.status === 'fixed' && v?.createdAtIso);
    if (fixedVer) iso = fixedVer.createdAtIso;
  }
  if (!iso) iso = pothole.createdAtIso || null;
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, (nowMs - parsed) / 86400000);
}

export function getResolvedLifecycleStage(pothole, nowMs = Date.now()) {
  if (!pothole || pothole.status !== 'fixed') return 'open';
  const ageDays = getResolvedAgeDays(pothole, nowMs);
  if (ageDays === null || ageDays <= RESOLVED_MAIN_MAP_DAYS) return 'main_and_resolved';
  if (ageDays <= RESOLVED_TAB_MAX_DAYS) return 'resolved_only';
  return 'archived';
}

async function mapCloudPotholeRow(
  row,
  updates = [],
  cachedThumbOverride = null,
  pendingSummary = null,
  commentsCount = 0
) {
  const isAnon = Boolean(row.is_anonymous);
  const isFixed = row.status === 'fixed';
  const cachedThumb = cachedThumbOverride || (await cacheRemoteThumbnail(row.thumb_url));
  const pendingCount = isFixed ? 0 : Number(pendingSummary?.count) || 0;
  const pendingUpdateIds = isFixed
    ? []
    : Array.isArray(pendingSummary?.updateIds)
      ? pendingSummary.updateIds
      : [];

  const updatesList = Array.isArray(updates) ? updates : [];
  const resolvedCommentsCount = Number(commentsCount) || 0;
  const originalPhoto = resolveOriginalPhotoFromRowAndUpdates(row, updatesList, cachedThumb);
  let resolvedAtIso = row.resolved_at || null;
  if (isFixed && !resolvedAtIso) {
    const latestFixedUpdate = updatesList.find((u) => u?.status === 'fixed' && u?.createdAtIso);
    resolvedAtIso = latestFixedUpdate?.createdAtIso || row.created_at || null;
  } else if (!isFixed) {
    resolvedAtIso = null;
  }

  return {
    id: row.id,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    streetAddress: row.street_address || 'Via localizada por GPS',
    streetHint: row.street_address || 'Via localizada por GPS',
    city: extractCityFromAddress(row.street_address, row.city),
    comment: row.comment || '',
    status: isFixed ? 'fixed' : 'open',
    statusLabel: isFixed ? 'Resolvido' : 'Em Aberto',
    resolvedAtIso,
    resolvedAt: resolvedAtIso ? formatDateTimePtBr(resolvedAtIso) : null,
    isAnonymous: isAnon,
    authorNickname: isAnon ? 'Usuário Anônimo' : row.author_nickname || 'Cidadão',
    authorUserId: row.user_id || null,
    thumbUri: cachedThumb,
    remoteThumbUrl: row.thumb_url || null,
    fullUri: row.full_url || null,
    originalThumbUri: originalPhoto.originalThumbUri,
    originalFullUri: originalPhoto.originalFullUri,
    originalSnapshotUpdateId: originalPhoto.originalSnapshotUpdateId,
    createdAt: formatDateTimePtBr(row.created_at),
    createdAtIso: row.created_at,
    problemType: row.problem_type || 'pothole',
    severity: row.severity || 'medium',
    confirmations: Number(row.confirmations) || 1,
    viewCount: Number(row.view_count ?? 0),
    pendingReviewCount: pendingCount,
    pendingReviewUpdateIds: pendingUpdateIds,
    updatesCount: updatesList.length,
    commentsCount: resolvedCommentsCount,
    hasComments: resolvedCommentsCount > 0,
    verifications: updatesList,
    isCloudReport: true,
  };
}

/**
 * Adaptador local em AsyncStorage (usado em Modo Demonstração e fallback offline).
 */
export const LocalAsyncStoragePotholeAdapter = {
  async listReports({ center = null, radiusKm = null, city = undefined } = {}) {
    try {
      const [raw, commentsMap] = await Promise.all([
        AsyncStorage.getItem(REPORTS_STORAGE_KEY),
        readLocalCommentsMap(),
      ]);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      const rawList = Array.isArray(parsed) ? parsed : [];
      const list = rawList.map((item) => {
        const localCount = Array.isArray(commentsMap[item?.id])
          ? commentsMap[item.id].length
          : Number(item?.commentsCount) || 0;
        return {
          ...item,
          city: extractCityFromAddress(item?.streetAddress, item?.city),
          commentsCount: localCount,
          hasComments: localCount > 0,
        };
      });
      if (city === 'all') {
        return list;
      }
      if (typeof city === 'string' && city.trim().length > 0) {
        const targetNorm = normalizeCityName(city);
        return list.filter(
          (item) =>
            normalizeCityName(extractCityFromAddress(item?.streetAddress, item?.city)) ===
            targetNorm
        );
      }
      const isUnboundedAll = radiusKm === null || radiusKm === 'all';
      const hasValidCenter =
        center &&
        Number.isFinite(Number(center.latitude)) &&
        Number.isFinite(Number(center.longitude));
      const numericRadius = isUnboundedAll ? NaN : Number(radiusKm);
      if (!isUnboundedAll && hasValidCenter && Number.isFinite(numericRadius) && numericRadius > 0) {
        return list.filter(
          (item) =>
            calculateDistanceKm(
              center.latitude,
              center.longitude,
              Number(item?.latitude),
              Number(item?.longitude)
            ) <= numericRadius
        );
      }
      return list;
    } catch {
      return [];
    }
  },

  async listAvailableCities() {
    const list = await this.listReports({ city: 'all' });
    const counts = new Map();
    for (const item of list) {
      const c = extractCityFromAddress(item?.streetAddress, item?.city);
      if (c) counts.set(c, (counts.get(c) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([city, count]) => ({ city, count }))
      .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city, 'pt-BR'));
  },

  async applySeedOverrides(seedList = []) {
    const overrides = await readSeedOverrides();
    return seedList.map((seed) => {
      const override = overrides[seed.id];
      if (!override) return seed;
      return {
        ...seed,
        ...override,
        verifications: Array.isArray(override.verifications)
          ? override.verifications
          : seed.verifications || [],
      };
    });
  },

  async createReport({
    latitude,
    longitude,
    streetAddress,
    comment,
    isAnonymous,
    authorNickname,
    authorUserId,
    thumbUri,
    fullUri,
    problemType = 'pothole',
    severity = 'medium',
    isDemoSession = false,
  }) {
    assertNotDemoSession(isDemoSession);
    assertMobilePlatform();
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw createRepositoryError('Coordenadas GPS inválidas para registrar o relato.');
    }

    const cleanComment = String(comment || '').trim();

    if (!thumbUri || !fullUri) {
      throw createRepositoryError('A foto do problema na via é obrigatória para publicar o relato.');
    }

    const now = new Date();
    const anonymousFlag = Boolean(isAnonymous);
    const cleanStreet = String(streetAddress || '').trim() || 'Via localizada por GPS';

    const newReport = {
      id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      latitude,
      longitude,
      streetAddress: cleanStreet,
      streetHint: cleanStreet,
      comment: cleanComment,
      status: 'open',
      statusLabel: 'Em Aberto',
      isAnonymous: anonymousFlag,
      authorNickname: anonymousFlag
        ? 'Usuário Anônimo'
        : String(authorNickname || 'Cidadão').trim(),
      authorUserId: authorUserId || null,
      thumbUri,
      fullUri,
      originalThumbUri: thumbUri,
      originalFullUri: fullUri,
      createdAt: formatDateTimePtBr(now),
      createdAtIso: now.toISOString(),
      problemType: problemType || 'pothole',
      severity: severity || 'medium',
      confirmations: 1,
      viewCount: 0,
      verifications: [],
      isLocalUserReport: true,
    };

    const current = await this.listReports();
    const next = [newReport, ...current];
    await AsyncStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(next));

    await recordDiagnosticEvent('RELATO', 'Novo relato publicado localmente', {
      isAnonymous: anonymousFlag,
      hasPhoto: Boolean(thumbUri),
    });

    return newReport;
  },

  async addVerification(
    potholeId,
    {
      nextStatus,
      note,
      isAnonymous,
      authorNickname,
      authorUserId,
      thumbUri,
      fullUri,
      currentPothole,
      isDemoSession = false,
    }
  ) {
    assertNotDemoSession(isDemoSession);
    assertMobilePlatform();
    if (nextStatus !== 'open' && nextStatus !== 'fixed') {
      throw createRepositoryError('Status de verificação inválido.');
    }
    if (!thumbUri || !fullUri) {
      throw createRepositoryError('Uma foto atualizada é obrigatória para verificar a via.');
    }

    const now = new Date();
    if (authorUserId) {
      const targetForCooldown =
        currentPothole ||
        (await this.getReportById(potholeId)) ||
        null;
      const cooldown = getVerificationCooldownInfo(targetForCooldown, authorUserId, now.getTime());
      if (cooldown.isLimited) {
        throw createRepositoryError(
          `Você já atualizou este relato nas últimas 24h. Nova verificação liberada em ${cooldown.remainingHours}h.`
        );
      }
    }

    const anonymousFlag = Boolean(isAnonymous);
    const cleanNote = String(note || '').trim();

    const verificationEntry = {
      id: `ver_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      status: nextStatus,
      statusLabel: nextStatus === 'fixed' ? 'Já foi Resolvido' : 'Continua em Aberto',
      note: cleanNote,
      isAnonymous: anonymousFlag,
      authorNickname: anonymousFlag
        ? 'Usuário Anônimo'
        : String(authorNickname || 'Cidadão').trim(),
      authorUserId: authorUserId || null,
      thumbUri,
      fullUri,
      originalThumbUri: thumbUri,
      originalFullUri: fullUri,
      createdAt: formatDateTimePtBr(now),
      createdAtIso: now.toISOString(),
    };

    const nextStatusLabel = nextStatus === 'fixed' ? 'Resolvido' : 'Em Aberto';
    const currentReports = await this.listReports();
    const reportIndex = currentReports.findIndex((item) => item.id === potholeId);

    let updatedPothole = null;

    if (reportIndex >= 0) {
      const target = currentReports[reportIndex];
      const existingVerifications = Array.isArray(target.verifications)
        ? target.verifications
        : [];
      updatedPothole = {
        ...target,
        status: nextStatus,
        statusLabel: nextStatusLabel,
        resolvedAtIso: nextStatus === 'fixed' ? now.toISOString() : null,
        resolvedAt: nextStatus === 'fixed' ? formatDateTimePtBr(now) : null,
        thumbUri,
        fullUri,
        originalThumbUri: target.originalThumbUri || target.thumbUri || null,
        originalFullUri: target.originalFullUri || target.fullUri || null,
        confirmations: (target.confirmations || 1) + 1,
        verifications: [verificationEntry, ...existingVerifications],
      };
      const nextReports = [...currentReports];
      nextReports[reportIndex] = updatedPothole;
      await AsyncStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(nextReports));
    } else {
      const overrides = await readSeedOverrides();
      const baseSeed = currentPothole || { id: potholeId, verifications: [], confirmations: 1 };
      const prevOverride = overrides[potholeId] || {};
      const existingVerifications = Array.isArray(prevOverride.verifications)
        ? prevOverride.verifications
        : Array.isArray(baseSeed.verifications)
          ? baseSeed.verifications
          : [];
      const prevConfirmations =
        typeof prevOverride.confirmations === 'number'
          ? prevOverride.confirmations
          : baseSeed.confirmations || 1;

      const patch = {
        status: nextStatus,
        statusLabel: nextStatusLabel,
        resolvedAtIso: nextStatus === 'fixed' ? now.toISOString() : null,
        resolvedAt: nextStatus === 'fixed' ? formatDateTimePtBr(now) : null,
        thumbUri,
        fullUri,
        originalThumbUri:
          prevOverride.originalThumbUri || baseSeed.originalThumbUri || baseSeed.thumbUri || null,
        originalFullUri:
          prevOverride.originalFullUri || baseSeed.originalFullUri || baseSeed.fullUri || null,
        confirmations: prevConfirmations + 1,
        verifications: [verificationEntry, ...existingVerifications],
      };

      const nextOverrides = { ...overrides, [potholeId]: patch };
      await AsyncStorage.setItem(SEED_UPDATES_STORAGE_KEY, JSON.stringify(nextOverrides));
      updatedPothole = { ...baseSeed, ...patch };
    }

    await recordDiagnosticEvent('VERIFICACAO', 'Status da via atualizado pela comunidade', {
      nextStatus,
      isAnonymous: anonymousFlag,
      hasNote: Boolean(cleanNote),
    });

    return updatedPothole;
  },

  async confirmStillOpen(
    potholeId,
    {
      isAnonymous,
      authorNickname,
      authorUserId,
      currentPothole,
      isDemoSession = false,
    } = {}
  ) {
    assertNotDemoSession(isDemoSession);
    const now = new Date();
    if (authorUserId) {
      const targetForCooldown =
        currentPothole || (await this.getReportById(potholeId)) || null;
      const cooldown = getVerificationCooldownInfo(targetForCooldown, authorUserId, now.getTime());
      if (cooldown.isLimited) {
        throw createRepositoryError(
          `Você já confirmou ou atualizou este relato nas últimas 24h. Nova verificação liberada em ${cooldown.remainingHours}h.`
        );
      }
    }

    const anonymousFlag = Boolean(isAnonymous);
    const entry = {
      id: `conf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      status: 'open',
      statusLabel: 'Continua em Aberto',
      note: 'Confirmação rápida: problema ainda presente na via.',
      isAnonymous: anonymousFlag,
      authorNickname: anonymousFlag
        ? 'Usuário Anônimo'
        : String(authorNickname || 'Cidadão').trim(),
      authorUserId: authorUserId || null,
      thumbUri: null,
      fullUri: null,
      createdAt: formatDateTimePtBr(now),
      createdAtIso: now.toISOString(),
    };

    const currentReports = await this.listReports();
    const reportIndex = currentReports.findIndex((item) => item.id === potholeId);
    let updatedPothole = null;

    if (reportIndex >= 0) {
      const target = currentReports[reportIndex];
      const existingVerifications = Array.isArray(target.verifications)
        ? target.verifications
        : [];
      updatedPothole = {
        ...target,
        confirmations: (target.confirmations || 1) + 1,
        verifications: [entry, ...existingVerifications],
      };
      const nextReports = [...currentReports];
      nextReports[reportIndex] = updatedPothole;
      await AsyncStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(nextReports));
    } else {
      const overrides = await readSeedOverrides();
      const baseSeed = currentPothole || { id: potholeId, verifications: [], confirmations: 1 };
      const prevOverride = overrides[potholeId] || {};
      const existingVerifications = Array.isArray(prevOverride.verifications)
        ? prevOverride.verifications
        : Array.isArray(baseSeed.verifications)
          ? baseSeed.verifications
          : [];
      const prevConfirmations =
        typeof prevOverride.confirmations === 'number'
          ? prevOverride.confirmations
          : baseSeed.confirmations || 1;
      const patch = {
        confirmations: prevConfirmations + 1,
        verifications: [entry, ...existingVerifications],
      };
      await AsyncStorage.setItem(
        SEED_UPDATES_STORAGE_KEY,
        JSON.stringify({ ...overrides, [potholeId]: patch })
      );
      updatedPothole = { ...baseSeed, ...patch };
    }

    return updatedPothole;
  },

  async getReportById(potholeId) {
    const current = await this.listReports();
    return current.find((item) => item.id === potholeId) || null;
  },

  async listComments(potholeId, { isDemoSession = false } = {}) {
    if (!potholeId) return [];
    const map = await readLocalCommentsMap();
    const list = Array.isArray(map[potholeId]) ? map[potholeId] : [];
    return list.map((row) => mapCommentRow(row, isDemoSession));
  },

  async addComment(
    potholeId,
    {
      content,
      authorNickname,
      authorUserId = null,
      parentId = null,
      replyToNickname = null,
      replyToUserId = null,
      isDemoSession = false,
    } = {}
  ) {
    assertNotDemoSession(isDemoSession);
    if (!potholeId) {
      throw createRepositoryError('Relato inválido para comentar.');
    }
    const cleanContent = String(content || '').trim();
    if (!cleanContent || cleanContent.length > 500) {
      throw createRepositoryError('O comentário deve ter entre 1 e 500 caracteres.');
    }

    const now = new Date();
    const cleanReplyNick = String(replyToNickname || '').trim() || null;
    const entry = {
      id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      pothole_id: potholeId,
      user_id: authorUserId || null,
      parent_id: parentId || null,
      reply_to_nickname: parentId ? cleanReplyNick : null,
      reply_to_user_id: parentId ? replyToUserId || null : null,
      author_nickname: String(authorNickname || 'Cidadão').trim() || 'Cidadão',
      content: cleanContent,
      created_at: now.toISOString(),
    };

    const map = await readLocalCommentsMap();
    const existing = Array.isArray(map[potholeId]) ? map[potholeId] : [];
    map[potholeId] = [...existing, entry];
    await writeLocalCommentsMap(map);
    return mapCommentRow(entry, false);
  },

  async deleteComment(commentId, { isDemoSession = false } = {}) {
    assertNotDemoSession(isDemoSession);
    if (!commentId) return false;
    const map = await readLocalCommentsMap();
    let changed = false;
    const nextMap = {};
    for (const [pid, list] of Object.entries(map)) {
      const arr = Array.isArray(list) ? list : [];
      const filtered = arr.filter(
        (item) =>
          item?.id !== commentId &&
          item?.parent_id !== commentId &&
          item?.parentId !== commentId
      );
      if (filtered.length !== arr.length) {
        changed = true;
      }
      if (filtered.length > 0) {
        nextMap[pid] = filtered;
      }
    }
    if (changed) {
      await writeLocalCommentsMap(nextMap);
    }
    return changed;
  },

  async deleteReport(id, { isDemoSession = false } = {}) {
    assertNotDemoSession(isDemoSession);
    const current = await this.listReports();
    const target = current.find((item) => item.id === id);
    const next = current.filter((item) => item.id !== id);
    await AsyncStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(next));
    if (target) {
      await cleanupReportAllPhotos(target);
    }
    return true;
  },

  async fetchWeeklyRanking({ userLocation = null, radiusKm = null, city = undefined } = {}) {
    const { startDate, endDate, startIso, endIso, rangeLabel } = getCurrentWeekRange();
    const { resolvedRadiusKm, resolvedCity } = buildRadiusScopeChecker(
      userLocation,
      radiusKm,
      city
    );
    const startTs = startDate.getTime();
    const endTs = endDate.getTime();
    const isWithinWeek = (iso) => {
      const ts = Date.parse(iso || '');
      return Number.isFinite(ts) && ts >= startTs && ts <= endTs;
    };

    try {
      const [reports, commentsMap] = await Promise.all([
        this.listReports({ center: userLocation, radiusKm: resolvedRadiusKm, city: resolvedCity }),
        readLocalCommentsMap(),
      ]);

      const buckets = new Map();
      const ensureBucket = (userId, fallbackNickname) => {
        if (!userId) return null;
        if (!buckets.has(userId)) {
          buckets.set(userId, {
            userId,
            nickname: fallbackNickname || 'Cidadão',
            isAnonymousInRanking: false,
            reportsCount: 0,
            verificationsCount: 0,
            commentsCount: 0,
            totalPoints: 0,
            earliestActivityTs: Infinity,
          });
        }
        const entry = buckets.get(userId);
        if (fallbackNickname && fallbackNickname !== 'Usuário Anônimo' && entry.nickname === 'Cidadão') {
          entry.nickname = fallbackNickname;
        }
        return entry;
      };

      const ownerByPotholeId = new Map();
      for (const rep of reports) {
        if (rep?.id) {
          ownerByPotholeId.set(rep.id, rep.authorUserId || null);
        }
        if (rep?.authorUserId && isWithinWeek(rep.createdAtIso)) {
          const ts = Date.parse(rep.createdAtIso);
          const bucket = ensureBucket(
            rep.authorUserId,
            rep.isAnonymous ? null : rep.authorNickname
          );
          if (bucket) {
            bucket.reportsCount += 1;
            bucket.totalPoints += 3;
            if (ts < bucket.earliestActivityTs) bucket.earliestActivityTs = ts;
          }
        }
        if (Array.isArray(rep?.verifications)) {
          for (const v of rep.verifications) {
            if (
              v?.authorUserId &&
              isWithinWeek(v.createdAtIso) &&
              !isInitialSnapshotVerification(v, rep.createdAtIso)
            ) {
              const ts = Date.parse(v.createdAtIso);
              const bucket = ensureBucket(
                v.authorUserId,
                v.isAnonymous ? null : v.authorNickname
              );
              if (bucket) {
                bucket.verificationsCount += 1;
                bucket.totalPoints += 2;
                if (ts < bucket.earliestActivityTs) bucket.earliestActivityTs = ts;
              }
            }
          }
        }
      }

      for (const [potholeId, list] of Object.entries(commentsMap)) {
        if (!ownerByPotholeId.has(potholeId)) continue;
        const ownerId = ownerByPotholeId.get(potholeId) || null;
        if (!Array.isArray(list)) continue;
        for (const c of list) {
          const cUserId = c?.user_id || c?.userId || null;
          if (!cUserId || !ownerId || cUserId === ownerId) continue;
          const cIso = c?.created_at || c?.createdAtIso || '';
          if (!isWithinWeek(cIso)) continue;
          const ts = Date.parse(cIso);
          const bucket = ensureBucket(cUserId, c?.author_nickname || c?.authorNickname);
          if (bucket) {
            bucket.commentsCount += 1;
            bucket.totalPoints += 1;
            if (ts < bucket.earliestActivityTs) bucket.earliestActivityTs = ts;
          }
        }
      }

      return {
        rangeLabel,
        startIso,
        endIso,
        radiusKm: resolvedRadiusKm,
        entries: finalizeRankingEntries(buckets),
      };
    } catch {
      return {
        rangeLabel,
        startIso,
        endIso,
        radiusKm: resolvedRadiusKm,
        entries: [],
      };
    }
  },

  async clearAllReports({ isDemoSession = false } = {}) {
    assertNotDemoSession(isDemoSession);
    const [current, overrides] = await Promise.all([this.listReports(), readSeedOverrides()]);
    await Promise.all([
      AsyncStorage.removeItem(REPORTS_STORAGE_KEY),
      AsyncStorage.removeItem(SEED_UPDATES_STORAGE_KEY),
    ]);
    await Promise.all([
      ...current.map((item) => cleanupReportAllPhotos(item)),
      ...Object.values(overrides).map((item) => cleanupReportAllPhotos(item)),
    ]);
    return true;
  },

  async updateUserAuthorNickname(newNickname, { userId = null, isDemoSession = false } = {}) {
    assertNotDemoSession(isDemoSession);
    const cleanNickname = String(newNickname || '').trim();
    if (cleanNickname.length < 2 || cleanNickname.length > 40) {
      throw createRepositoryError('Informe um apelido entre 2 e 40 caracteres.');
    }

    const [reports, commentsMap] = await Promise.all([
      this.listReports(),
      readLocalCommentsMap(),
    ]);

    let reportsChanged = false;
    const nextReports = reports.map((rep) => {
      let updatedRep = rep;
      if (!rep?.isAnonymous && (!userId || rep?.authorUserId === userId)) {
        updatedRep = { ...updatedRep, authorNickname: cleanNickname };
        reportsChanged = true;
      }
      if (Array.isArray(rep?.verifications)) {
        const nextVerifs = rep.verifications.map((v) => {
          if (!v?.isAnonymous && (!userId || v?.authorUserId === userId)) {
            reportsChanged = true;
            return { ...v, authorNickname: cleanNickname };
          }
          return v;
        });
        updatedRep = { ...updatedRep, verifications: nextVerifs };
      }
      return updatedRep;
    });

    if (reportsChanged) {
      await AsyncStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(nextReports));
    }

    let commentsChanged = false;
    const nextCommentsMap = {};
    for (const [pid, list] of Object.entries(commentsMap)) {
      const arr = Array.isArray(list) ? list : [];
      nextCommentsMap[pid] = arr.map((c) => {
        if (!userId || c?.user_id === userId || c?.userId === userId) {
          commentsChanged = true;
          return { ...c, author_nickname: cleanNickname, authorNickname: cleanNickname };
        }
        return c;
      });
    }
    if (commentsChanged) {
      await writeLocalCommentsMap(nextCommentsMap);
    }

    return { nickname: cleanNickname };
  },

  async updateAnonymousInRanking(enabled, { isDemoSession = false } = {}) {
    assertNotDemoSession(isDemoSession);
    return { anonymousInRanking: Boolean(enabled) };
  },
};

/**
 * Adaptador Supabase em nuvem com filtro geográfico por bounding box,
 * anonimato LGPD estrito (user_id: null e author_nickname: null) e cache exclusivo de miniaturas.
 */
export const SupabasePotholeAdapter = {
  async applySeedOverrides(seedList = []) {
    return LocalAsyncStoragePotholeAdapter.applySeedOverrides(seedList);
  },

  async listAvailableCities() {
    if (!isSupabaseConfigured()) {
      return LocalAsyncStoragePotholeAdapter.listAvailableCities();
    }
    try {
      let { data, error } = await supabase
        .from('potholes')
        .select('city, street_address')
        .limit(1000);
      if (error && (error.code === '42703' || String(error.message || '').includes('city'))) {
        ({ data, error } = await supabase.from('potholes').select('street_address').limit(1000));
      }
      if (error || !Array.isArray(data)) return [];
      const counts = new Map();
      for (const row of data) {
        const c = extractCityFromAddress(row?.street_address, row?.city);
        if (c) counts.set(c, (counts.get(c) || 0) + 1);
      }
      return Array.from(counts.entries())
        .map(([city, count]) => ({ city, count }))
        .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city, 'pt-BR'));
    } catch {
      return [];
    }
  },

  async listReports({
    center = null,
    radiusKm = null,
    bounds = null,
    city = undefined,
    isDemoSession = false,
  } = {}) {
    if (!isSupabaseConfigured()) {
      const local = await LocalAsyncStoragePotholeAdapter.listReports({ center, radiusKm, city });
      return isDemoSession ? local.map(maskPotholeForDemo) : local;
    }

    try {
      const isCityAll = city === 'all';
      const hasExplicitCity = typeof city === 'string' && city.trim().length > 0 && !isCityAll;
      const normalizedTargetCity = hasExplicitCity ? normalizeCityName(city) : '';

      const isUnboundedAll = isCityAll || radiusKm === null || radiusKm === 'all';
      const hasValidCenter =
        center &&
        Number.isFinite(Number(center.latitude)) &&
        Number.isFinite(Number(center.longitude));
      const numericRadius = isUnboundedAll ? NaN : Number(radiusKm);
      const useRadiusFilter =
        !hasExplicitCity &&
        !isUnboundedAll &&
        hasValidCenter &&
        Number.isFinite(numericRadius) &&
        numericRadius > 0;

      const queryBounds =
        hasExplicitCity || isUnboundedAll
          ? null
          : useRadiusFilter
            ? getBoundingBoxForRadius(center.latitude, center.longitude, numericRadius)
            : bounds;

      const buildListQuery = (selectCols) => {
        let q = supabase
          .from('potholes')
          .select(selectCols)
          .order('created_at', { ascending: false })
          .limit(hasExplicitCity || isUnboundedAll ? 1000 : useRadiusFilter ? 300 : 150);

        if (
          queryBounds &&
          Number.isFinite(queryBounds.minLat) &&
          Number.isFinite(queryBounds.maxLat) &&
          Number.isFinite(queryBounds.minLng) &&
          Number.isFinite(queryBounds.maxLng)
        ) {
          q = q
            .gte('latitude', queryBounds.minLat)
            .lte('latitude', queryBounds.maxLat)
            .gte('longitude', queryBounds.minLng)
            .lte('longitude', queryBounds.maxLng);
        }
        return q;
      };

      const BASE_SELECT_COLS =
        'id, user_id, author_nickname, is_anonymous, latitude, longitude, street_address, comment, status, thumb_url, full_url, confirmations, view_count, created_at';
      const EXTENDED_SELECT_COLS = `${BASE_SELECT_COLS}, problem_type, severity, city, resolved_at`;

      let { data: rows, error } = await buildListQuery(EXTENDED_SELECT_COLS);
      if (
        error &&
        (error.code === '42703' ||
          String(error.message || '').includes('problem_type') ||
          String(error.message || '').includes('city') ||
          String(error.message || '').includes('resolved_at'))
      ) {
        ({ data: rows, error } = await buildListQuery(BASE_SELECT_COLS));
      }
      if (error) {
        throw error;
      }

      let potholeRows = Array.isArray(rows) ? rows : [];
      if (hasExplicitCity) {
        potholeRows = potholeRows.filter(
          (row) =>
            normalizeCityName(extractCityFromAddress(row?.street_address, row?.city)) ===
            normalizedTargetCity
        );
      } else if (useRadiusFilter) {
        potholeRows = potholeRows.filter(
          (row) =>
            calculateDistanceKm(
              center.latitude,
              center.longitude,
              Number(row?.latitude),
              Number(row?.longitude)
            ) <= numericRadius
        );
      }
      if (potholeRows.length === 0) {
        return [];
      }

      const ids = potholeRows.map((r) => r.id);
      const [{ data: updateRows }, pendingByPothole, commentsCountByPothole] = await Promise.all([
        supabase
          .from('pothole_updates')
          .select(
            'id, pothole_id, user_id, author_nickname, is_anonymous, status, note, thumb_url, full_url, created_at'
          )
          .in('pothole_id', ids)
          .order('created_at', { ascending: false }),
        fetchPendingReviewsSummaryByPotholeIds(ids),
        fetchCommentsCountByPotholeIds(ids),
      ]);

      const updatesByPothole = {};
      if (Array.isArray(updateRows)) {
        const mappedUpdates = await Promise.all(
          updateRows.map(async (u) => ({
            potholeId: u.pothole_id,
            mapped: await mapCloudVerificationRow(u),
          }))
        );
        for (const item of mappedUpdates) {
          if (!updatesByPothole[item.potholeId]) {
            updatesByPothole[item.potholeId] = [];
          }
          updatesByPothole[item.potholeId].push(item.mapped);
        }
      }

      const mappedPotholes = await Promise.all(
        potholeRows.map((row) =>
          mapCloudPotholeRow(
            row,
            updatesByPothole[row.id] || [],
            null,
            pendingByPothole[row.id] || null,
            commentsCountByPothole[row.id] || 0
          )
        )
      );

      await recordDiagnosticEvent('SYNC', 'Ocorrências sincronizadas da nuvem', {
        count: mappedPotholes.length,
        maskedForDemo: Boolean(isDemoSession),
      });

      return isDemoSession ? mappedPotholes.map(maskPotholeForDemo) : mappedPotholes;
    } catch {
      await recordDiagnosticEvent('SYNC_FALLBACK', 'Falha de rede; usando cache local');
      const fallback = await LocalAsyncStoragePotholeAdapter.listReports({ center, radiusKm });
      return isDemoSession ? fallback.map(maskPotholeForDemo) : fallback;
    }
  },

  async createReport(payload) {
    assertNotDemoSession(payload?.isDemoSession);
    assertMobilePlatform();
    if (!isSupabaseConfigured()) {
      return LocalAsyncStoragePotholeAdapter.createReport(payload);
    }

    const {
      latitude,
      longitude,
      streetAddress,
      comment,
      isAnonymous,
      authorNickname,
      thumbUri,
      fullUri,
      thumbBase64,
      fullBase64,
      problemType = 'pothole',
      severity = 'medium',
    } = payload;

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw createRepositoryError('Coordenadas GPS inválidas para registrar o relato.');
    }

    const cleanComment = String(comment || '').trim();

    if (!thumbUri && !thumbBase64) {
      throw createRepositoryError('A foto do problema na via é obrigatória para publicar o relato.');
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    const activeUserId = authData?.user?.id || null;
    if (authErr || !activeUserId) {
      throw createRepositoryError(
        'Sessão expirada ou conta não autenticada. Entre novamente para publicar.'
      );
    }

    const anonymousFlag = Boolean(isAnonymous);
    const cleanStreet = String(streetAddress || '').trim() || 'Via localizada por GPS';
    const cleanNickname = String(authorNickname || 'Cidadão').trim();

    const uploaded = await potholeMediaStorage.uploadPhotoPair({
      thumbUri,
      fullUri,
      thumbBase64,
      fullBase64,
      isDemoSession: Boolean(payload?.isDemoSession),
      onProgress: payload?.onUploadProgress,
    });

    // Exibe "Usuário Anônimo" ao público preservando user_id ativo (auth.uid()) para RLS e moderação
    const baseInsertPayload = {
      user_id: activeUserId,
      author_nickname: anonymousFlag ? 'Usuário Anônimo' : cleanNickname,
      is_anonymous: anonymousFlag,
      latitude,
      longitude,
      street_address: cleanStreet,
      comment: cleanComment,
      status: 'open',
      thumb_url: uploaded.thumbUri,
      full_url: uploaded.fullUri,
      confirmations: 1,
    };

    const BASE_SELECT_COLS =
      'id, user_id, author_nickname, is_anonymous, latitude, longitude, street_address, comment, status, thumb_url, full_url, confirmations, view_count, created_at';
    const EXTENDED_SELECT_COLS = `${BASE_SELECT_COLS}, problem_type, severity, city`;
    const resolvedCityForInsert = extractCityFromAddress(cleanStreet, payload?.city);

    let { data, error } = await supabase
      .from('potholes')
      .insert({
        ...baseInsertPayload,
        problem_type: problemType || 'pothole',
        severity: severity || 'medium',
        ...(resolvedCityForInsert ? { city: resolvedCityForInsert } : {}),
      })
      .select(EXTENDED_SELECT_COLS)
      .single();

    if (
      error &&
      (error.code === '42703' ||
        String(error.message || '').includes('problem_type') ||
        String(error.message || '').includes('city'))
    ) {
      ({ data, error } = await supabase
        .from('potholes')
        .insert(baseInsertPayload)
        .select(BASE_SELECT_COLS)
        .single());
    }

    if (error || !data) {
      await potholeMediaStorage.removePhotoPair(uploaded).catch(() => {});
      throw createRepositoryError(
        error?.message || 'Não foi possível salvar o relato na nuvem.'
      );
    }

    await recordDiagnosticEvent('RELATO', 'Novo relato publicado no Supabase', {
      isAnonymous: anonymousFlag,
    });

    await syncWeeklyRankingSnapshot(activeUserId);

    return mapCloudPotholeRow(data, [], uploaded.cachedThumbUri);
  },

  async addVerification(potholeId, payload) {
    assertNotDemoSession(payload?.isDemoSession);
    assertMobilePlatform();
    const idStr = String(potholeId || '');
    if (
      !isSupabaseConfigured() ||
      idStr.startsWith('seed-') ||
      idStr.startsWith('rep_')
    ) {
      return LocalAsyncStoragePotholeAdapter.addVerification(potholeId, payload);
    }

    const {
      nextStatus,
      note,
      isAnonymous,
      authorNickname,
      thumbUri,
      fullUri,
      thumbBase64,
      fullBase64,
      currentPothole,
    } = payload;

    if (nextStatus !== 'open' && nextStatus !== 'fixed') {
      throw createRepositoryError('Status de verificação inválido.');
    }
    if ((!thumbUri && !thumbBase64) || (!fullUri && !fullBase64)) {
      throw createRepositoryError('Uma foto atualizada é obrigatória para verificar a via.');
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    const activeUserId = authData?.user?.id || null;
    if (authErr || !activeUserId) {
      throw createRepositoryError(
        'Sessão expirada ou conta não autenticada. Entre novamente para verificar.'
      );
    }

    const anonymousFlag = Boolean(isAnonymous);
    const cleanNote = String(note || '').trim();
    const cleanNickname = String(authorNickname || 'Cidadão').trim();

    const { data: dbPothole } = await supabase
      .from('potholes')
      .select(
        'id, user_id, author_nickname, is_anonymous, comment, status, street_address, thumb_url, full_url, created_at'
      )
      .eq('id', potholeId)
      .maybeSingle();

    const ownerUserId = dbPothole?.user_id || currentPothole?.authorUserId || null;
    const potholeCreatedIso = dbPothole?.created_at || currentPothole?.createdAtIso || null;

    // Cooldown de 24h por usuário/relato (verifica criação do relato + atualizações recentes com foto)
    const nowMs = Date.now();
    let latestActivityTs = 0;
    if (ownerUserId === activeUserId && potholeCreatedIso) {
      const createdTs = Date.parse(potholeCreatedIso);
      if (Number.isFinite(createdTs) && nowMs - createdTs < VERIFICATION_COOLDOWN_MS) {
        latestActivityTs = Math.max(latestActivityTs, createdTs);
      }
    }

    const clientCooldown = getVerificationCooldownInfo(currentPothole, activeUserId, nowMs);
    if (clientCooldown.isLimited) {
      latestActivityTs = Math.max(
        latestActivityTs,
        nowMs - (VERIFICATION_COOLDOWN_MS - clientCooldown.remainingMs)
      );
    }

    const since24hIso = new Date(nowMs - VERIFICATION_COOLDOWN_MS).toISOString();
    const { data: recentUserUpdates } = await supabase
      .from('pothole_updates')
      .select('id, status, thumb_url, full_url, created_at')
      .eq('pothole_id', potholeId)
      .eq('user_id', activeUserId)
      .gte('created_at', since24hIso)
      .order('created_at', { ascending: false })
      .limit(10);

    if (Array.isArray(recentUserUpdates)) {
      for (const u of recentUserUpdates) {
        if (!u?.thumb_url && !u?.full_url) continue;
        if (isInitialSnapshotVerification(u, potholeCreatedIso)) continue;
        const uTs = Date.parse(u.created_at || '');
        if (Number.isFinite(uTs) && nowMs - uTs < VERIFICATION_COOLDOWN_MS) {
          latestActivityTs = Math.max(latestActivityTs, uTs);
        }
      }
    }

    if (latestActivityTs > 0) {
      const remainingMs = Math.max(0, latestActivityTs + VERIFICATION_COOLDOWN_MS - nowMs);
      if (remainingMs > 0) {
        const remainingHours = Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000)));
        throw createRepositoryError(
          `Você já atualizou este relato nas últimas 24h. Nova verificação liberada em ${remainingHours}h.`
        );
      }
    }

    const isOtherUserSuggestingFix =
      nextStatus === 'fixed' &&
      Boolean(ownerUserId) &&
      ownerUserId !== activeUserId;

    if (isOtherUserSuggestingFix) {
      const alreadyPending = await hasUserPendingReviewForPothole(activeUserId, potholeId);
      if (alreadyPending) {
        throw createRepositoryError(
          'Você já enviou uma revisão de correção para este local. Aguarde a avaliação do autor original.'
        );
      }
    }

    const uploaded = await potholeMediaStorage.uploadPhotoPair({
      thumbUri,
      fullUri,
      thumbBase64,
      fullBase64,
      isDemoSession: Boolean(payload?.isDemoSession),
      onProgress: payload?.onUploadProgress,
    });

    // Exibe "Usuário Anônimo" ao público preservando user_id ativo (auth.uid()) para RLS e moderação
    const updateInsertPayload = {
      pothole_id: potholeId,
      user_id: activeUserId,
      author_nickname: anonymousFlag ? 'Usuário Anônimo' : cleanNickname,
      is_anonymous: anonymousFlag,
      status: nextStatus,
      note: cleanNote,
      thumb_url: uploaded.thumbUri,
      full_url: uploaded.fullUri,
    };

    const { data: insertedUpdate, error: insertError } = await supabase
      .from('pothole_updates')
      .insert(updateInsertPayload)
      .select(
        'id, pothole_id, user_id, author_nickname, is_anonymous, status, note, thumb_url, full_url, created_at'
      )
      .single();

    if (insertError || !insertedUpdate) {
      await potholeMediaStorage.removePhotoPair(uploaded).catch(() => {});
      throw createRepositoryError(
        insertError?.message || 'Não foi possível registrar a verificação na nuvem.'
      );
    }

    const persistedPotholeStatus = isOtherUserSuggestingFix ? 'open' : nextStatus;

    let archivedSnapshotEntry = null;
    if (!isOtherUserSuggestingFix && dbPothole) {
      const archivedRow = await archiveOriginalPhotoBeforeOverwrite({
        potholeId,
        dbPothole,
        activeUserId,
        incomingThumbUrl: uploaded.thumbUri,
        incomingFullUrl: uploaded.fullUri,
      });
      if (archivedRow) {
        archivedSnapshotEntry = await mapCloudVerificationRow(archivedRow);
      }
    }

    const nextConfirmations = (currentPothole?.confirmations || 1) + 1;
    const baseUpdateFields = isOtherUserSuggestingFix
      ? {
          status: 'open',
          confirmations: nextConfirmations,
        }
      : {
          status: persistedPotholeStatus,
          thumb_url: uploaded.thumbUri,
          full_url: uploaded.fullUri,
          confirmations: nextConfirmations,
        };
    const extendedUpdateFields = isOtherUserSuggestingFix
      ? baseUpdateFields
      : {
          ...baseUpdateFields,
          resolved_at: persistedPotholeStatus === 'fixed' ? new Date().toISOString() : null,
        };

    const BASE_PATCH_COLS =
      'id, user_id, author_nickname, is_anonymous, latitude, longitude, street_address, comment, status, thumb_url, full_url, confirmations, view_count, created_at';
    const EXTENDED_PATCH_COLS = `${BASE_PATCH_COLS}, problem_type, severity, city, resolved_at`;

    let { data: updatedRow, error: patchError } = await supabase
      .from('potholes')
      .update(extendedUpdateFields)
      .eq('id', potholeId)
      .select(EXTENDED_PATCH_COLS)
      .single();

    if (
      patchError &&
      (patchError.code === '42703' || String(patchError.message || '').includes('resolved_at'))
    ) {
      ({ data: updatedRow, error: patchError } = await supabase
        .from('potholes')
        .update(baseUpdateFields)
        .eq('id', potholeId)
        .select(BASE_PATCH_COLS)
        .single());
    }

    if (patchError || !updatedRow) {
      throw createRepositoryError(
        patchError?.message || 'Verificação salva, mas houve falha ao atualizar o pino.'
      );
    }

    const mappedEntry = await mapCloudVerificationRow({
      ...insertedUpdate,
      thumb_url: uploaded.thumbUri,
    });
    mappedEntry.thumbUri = uploaded.cachedThumbUri || mappedEntry.thumbUri;

    const previousVerifications = Array.isArray(currentPothole?.verifications)
      ? currentPothole.verifications
      : [];
    const nextVerifications = archivedSnapshotEntry
      ? [mappedEntry, ...previousVerifications, archivedSnapshotEntry]
      : [mappedEntry, ...previousVerifications];

    await recordDiagnosticEvent('VERIFICACAO', 'Verificação publicada no Supabase', {
      nextStatus,
      persistedPotholeStatus,
      pendingAuthorApproval: isOtherUserSuggestingFix,
      isAnonymous: anonymousFlag,
    });

    await syncWeeklyRankingSnapshot(activeUserId);

    if (isOtherUserSuggestingFix) {
      await notifyRepairSubmitted({
        pothole: {
          ...updatedRow,
          authorUserId: ownerUserId,
          streetAddress:
            updatedRow.street_address ||
            dbPothole?.street_address ||
            currentPothole?.streetAddress ||
            '',
        },
        updateId: insertedUpdate.id,
        actorUserId: activeUserId,
      });
    }

    const fetchedSummaryMap = await fetchPendingReviewsSummaryByPotholeIds([potholeId]);
    let pendingSummary = fetchedSummaryMap[potholeId] || null;
    if (isOtherUserSuggestingFix && (!pendingSummary || pendingSummary.count === 0)) {
      const prevIds = Array.isArray(currentPothole?.pendingReviewUpdateIds)
        ? currentPothole.pendingReviewUpdateIds
        : [];
      pendingSummary = {
        count: (Number(currentPothole?.pendingReviewCount) || 0) + 1,
        updateIds: [...prevIds, insertedUpdate.id],
      };
    }

    return mapCloudPotholeRow(
      updatedRow,
      nextVerifications,
      uploaded.cachedThumbUri,
      pendingSummary,
      Number(currentPothole?.commentsCount) || 0
    );
  },

  async confirmStillOpen(potholeId, payload = {}) {
    assertNotDemoSession(payload?.isDemoSession);
    const idStr = String(potholeId || '');
    if (!isSupabaseConfigured() || idStr.startsWith('seed-') || idStr.startsWith('rep_')) {
      return LocalAsyncStoragePotholeAdapter.confirmStillOpen(potholeId, payload);
    }

    const { isAnonymous, authorNickname, currentPothole } = payload;
    const { data: authData, error: authErr } = await supabase.auth.getUser();
    const activeUserId = authData?.user?.id || null;
    if (authErr || !activeUserId) {
      throw createRepositoryError(
        'Sessão expirada ou conta não autenticada. Entre novamente para confirmar.'
      );
    }

    const anonymousFlag = Boolean(isAnonymous);
    const cleanNickname = String(authorNickname || 'Cidadão').trim();

    let rpcSucceeded = false;
    try {
      const { error: rpcError } = await supabase.rpc('confirm_pothole_still_open', {
        p_pothole_id: potholeId,
        p_is_anonymous: anonymousFlag,
        p_author_nickname: cleanNickname,
      });
      if (!rpcError) {
        rpcSucceeded = true;
      } else {
        const msg = String(rpcError.message || '');
        if (
          rpcError.code !== '42883' &&
          !msg.includes('Could not find the function') &&
          !msg.includes('confirm_pothole_still_open')
        ) {
          throw createRepositoryError(msg || 'Não foi possível confirmar este relato.');
        }
      }
    } catch (err) {
      if (err?.name === 'RepositoryError' || err?.message?.includes('24h')) {
        throw err;
      }
    }

    if (!rpcSucceeded) {
      const cooldown = getVerificationCooldownInfo(currentPothole, activeUserId, Date.now());
      if (cooldown.isLimited) {
        throw createRepositoryError(
          `Você já confirmou ou atualizou este relato nas últimas 24h. Nova verificação liberada em ${cooldown.remainingHours}h.`
        );
      }

      const { error: insertErr } = await supabase.from('pothole_updates').insert({
        pothole_id: potholeId,
        user_id: activeUserId,
        author_nickname: anonymousFlag ? 'Usuário Anônimo' : cleanNickname,
        is_anonymous: anonymousFlag,
        status: 'open',
        note: 'Confirmação rápida: problema ainda presente na via.',
        thumb_url: null,
        full_url: null,
      });
      if (insertErr) {
        throw createRepositoryError(
          insertErr.message || 'Não foi possível registrar a confirmação.'
        );
      }

      const nextCount = (Number(currentPothole?.confirmations) || 1) + 1;
      await supabase
        .from('potholes')
        .update({ confirmations: nextCount })
        .eq('id', potholeId);
    }

    await syncWeeklyRankingSnapshot(activeUserId);
    const refreshed = await this.getReportById(potholeId);
    if (refreshed) return refreshed;
    return {
      ...currentPothole,
      confirmations: (Number(currentPothole?.confirmations) || 1) + 1,
    };
  },

  async getReportById(potholeId, { isDemoSession = false } = {}) {
    if (!potholeId) return null;
    if (!isSupabaseConfigured()) {
      const localItem = await LocalAsyncStoragePotholeAdapter.getReportById(potholeId);
      return isDemoSession ? maskPotholeForDemo(localItem) : localItem;
    }

    try {
      const BASE_SELECT_COLS =
        'id, user_id, author_nickname, is_anonymous, latitude, longitude, street_address, comment, status, thumb_url, full_url, confirmations, view_count, created_at';
      const EXTENDED_SELECT_COLS = `${BASE_SELECT_COLS}, problem_type, severity, city, resolved_at`;

      let { data: row, error } = await supabase
        .from('potholes')
        .select(EXTENDED_SELECT_COLS)
        .eq('id', potholeId)
        .single();

      if (
        error &&
        (error.code === '42703' ||
          String(error.message || '').includes('problem_type') ||
          String(error.message || '').includes('city') ||
          String(error.message || '').includes('resolved_at'))
      ) {
        ({ data: row, error } = await supabase
          .from('potholes')
          .select(BASE_SELECT_COLS)
          .eq('id', potholeId)
          .single());
      }

      if (error || !row) {
        const localItem = await LocalAsyncStoragePotholeAdapter.getReportById(potholeId);
        return isDemoSession ? maskPotholeForDemo(localItem) : localItem;
      }

      const [{ data: updateRows }, pendingByPothole, commentsCountByPothole] = await Promise.all([
        supabase
          .from('pothole_updates')
          .select(
            'id, pothole_id, user_id, author_nickname, is_anonymous, status, note, thumb_url, full_url, created_at'
          )
          .eq('pothole_id', potholeId)
          .order('created_at', { ascending: false }),
        fetchPendingReviewsSummaryByPotholeIds([potholeId]),
        fetchCommentsCountByPotholeIds([potholeId]),
      ]);

      const mappedUpdates = Array.isArray(updateRows)
        ? await Promise.all(updateRows.map((u) => mapCloudVerificationRow(u)))
        : [];

      const mapped = await mapCloudPotholeRow(
        row,
        mappedUpdates,
        null,
        pendingByPothole[row.id] || null,
        commentsCountByPothole[row.id] || 0
      );
      return isDemoSession ? maskPotholeForDemo(mapped) : mapped;
    } catch {
      const localItem = await LocalAsyncStoragePotholeAdapter.getReportById(potholeId);
      return isDemoSession ? maskPotholeForDemo(localItem) : localItem;
    }
  },

  async listComments(potholeId, { isDemoSession = false } = {}) {
    if (!potholeId) return [];
    const idStr = String(potholeId);
    if (!isSupabaseConfigured() || idStr.startsWith('seed-') || idStr.startsWith('rep_')) {
      return LocalAsyncStoragePotholeAdapter.listComments(potholeId, { isDemoSession });
    }

    try {
      const { data, error } = await supabase
        .from('pothole_comments')
        .select(
          'id, pothole_id, user_id, parent_id, reply_to_nickname, reply_to_user_id, author_nickname, content, created_at'
        )
        .eq('pothole_id', potholeId)
        .order('created_at', { ascending: true });

      if (!error && Array.isArray(data)) {
        return data.map((row) => mapCommentRow(row, isDemoSession));
      }

      if (error && (error.code === '42703' || String(error.message || '').includes('parent_id'))) {
        const fallbackRes = await supabase
          .from('pothole_comments')
          .select('id, pothole_id, user_id, author_nickname, content, created_at')
          .eq('pothole_id', potholeId)
          .order('created_at', { ascending: true });
        if (!fallbackRes.error && Array.isArray(fallbackRes.data)) {
          return fallbackRes.data.map((row) => mapCommentRow(row, isDemoSession));
        }
      }

      return [];
    } catch {
      return [];
    }
  },

  async addComment(
    potholeId,
    {
      content,
      authorNickname,
      parentId = null,
      replyToNickname = null,
      replyToUserId = null,
      isDemoSession = false,
    } = {}
  ) {
    assertNotDemoSession(isDemoSession);
    if (!potholeId) {
      throw createRepositoryError('Relato inválido para comentar.');
    }

    const cleanContent = String(content || '').trim();
    if (!cleanContent || cleanContent.length > 500) {
      throw createRepositoryError('O comentário deve ter entre 1 e 500 caracteres.');
    }

    const idStr = String(potholeId);
    if (!isSupabaseConfigured() || idStr.startsWith('seed-') || idStr.startsWith('rep_')) {
      return LocalAsyncStoragePotholeAdapter.addComment(potholeId, {
        content: cleanContent,
        authorNickname,
        parentId,
        replyToNickname,
        replyToUserId,
        isDemoSession,
      });
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    const activeUserId = authData?.user?.id || null;
    if (authErr || !activeUserId) {
      throw createRepositoryError(
        'Sessão expirada ou conta não autenticada. Entre novamente para comentar.'
      );
    }

    const cleanNickname = String(authorNickname || 'Cidadão').trim() || 'Cidadão';
    const cleanReplyNick = String(replyToNickname || '').trim() || null;
    const insertRow = {
      pothole_id: potholeId,
      user_id: activeUserId,
      author_nickname: cleanNickname,
      content: cleanContent,
    };

    if (parentId) {
      insertRow.parent_id = parentId;
      insertRow.reply_to_nickname = cleanReplyNick;
      insertRow.reply_to_user_id = replyToUserId || null;
    }

    let { data, error } = await supabase
      .from('pothole_comments')
      .insert(insertRow)
      .select(
        'id, pothole_id, user_id, parent_id, reply_to_nickname, reply_to_user_id, author_nickname, content, created_at'
      )
      .single();

    if (error && (error.code === '42703' || String(error.message || '').includes('parent_id'))) {
      if (!parentId) {
        const legacyRes = await supabase
          .from('pothole_comments')
          .insert({
            pothole_id: potholeId,
            user_id: activeUserId,
            author_nickname: cleanNickname,
            content: cleanContent,
          })
          .select('id, pothole_id, user_id, author_nickname, content, created_at')
          .single();
        data = legacyRes.data;
        error = legacyRes.error;
      } else {
        throw createRepositoryError(
          'Colunas de resposta ainda não habilitadas no Supabase. Execute supabase/migrations/20261208_comment_replies_and_24h_update_limit.sql no SQL Editor.'
        );
      }
    }

    if (error || !data) {
      if (error?.code === '42P01' || error?.code === 'PGRST205') {
        throw createRepositoryError(
          'Tabela pothole_comments não encontrada no Supabase. Execute supabase/migrations/20261207_add_pothole_comments.sql no SQL Editor.'
        );
      }
      throw createRepositoryError(
        error?.message || 'Não foi possível enviar seu comentário.'
      );
    }

    await recordDiagnosticEvent('COMENTARIO', parentId ? 'Resposta publicada no comentário' : 'Comentário publicado no relato', {
      potholeId,
      parentId: parentId || null,
    });

    await syncWeeklyRankingSnapshot(activeUserId);

    return mapCommentRow(data, false);
  },

  async deleteComment(commentId, { isDemoSession = false } = {}) {
    assertNotDemoSession(isDemoSession);
    if (!commentId) return false;
    const idStr = String(commentId);
    if (!isSupabaseConfigured() || idStr.startsWith('cmt_')) {
      return LocalAsyncStoragePotholeAdapter.deleteComment(commentId, { isDemoSession });
    }

    const { error } = await supabase
      .from('pothole_comments')
      .delete()
      .eq('id', commentId);

    if (error) {
      throw createRepositoryError(
        error?.message || 'Não foi possível excluir o comentário.'
      );
    }

    return true;
  },

  async fetchWeeklyRanking({
    userLocation = null,
    radiusKm = null,
    city = undefined,
    isDemoSession = false,
  } = {}) {
    if (!isSupabaseConfigured()) {
      return LocalAsyncStoragePotholeAdapter.fetchWeeklyRanking({
        userLocation,
        radiusKm,
        city,
        isDemoSession,
      });
    }

    const { startIso, endIso, rangeLabel } = getCurrentWeekRange();
    const { resolvedRadiusKm, resolvedCity, isWithinSelectedRadius } = buildRadiusScopeChecker(
      userLocation,
      radiusKm,
      city
    );

    const fetchWeekPotholes = async () => {
      let res = await supabase
        .from('potholes')
        .select('id, user_id, author_nickname, is_anonymous, latitude, longitude, street_address, city, created_at')
        .gte('created_at', startIso)
        .lte('created_at', endIso);
      if (res.error && (res.error.code === '42703' || String(res.error.message || '').includes('city'))) {
        res = await supabase
          .from('potholes')
          .select('id, user_id, author_nickname, is_anonymous, latitude, longitude, street_address, created_at')
          .gte('created_at', startIso)
          .lte('created_at', endIso);
      }
      return res;
    };

    const [potholesRes, updatesRes, commentsRes] = await Promise.all([
      fetchWeekPotholes(),
      supabase
        .from('pothole_updates')
        .select(
          'id, pothole_id, user_id, author_nickname, is_anonymous, status, thumb_url, full_url, created_at'
        )
        .gte('created_at', startIso)
        .lte('created_at', endIso),
      Promise.resolve(
        supabase
          .from('pothole_comments')
          .select('id, pothole_id, user_id, author_nickname, created_at')
          .gte('created_at', startIso)
          .lte('created_at', endIso)
      ).catch(() => ({ data: [], error: null })),
    ]);

    if (potholesRes.error) {
      throw createRepositoryError(
        potholesRes.error.message || 'Não foi possível carregar o ranking semanal.'
      );
    }

    const weekPotholes = Array.isArray(potholesRes.data) ? potholesRes.data : [];
    const weekUpdates = !updatesRes.error && Array.isArray(updatesRes.data) ? updatesRes.data : [];
    const weekComments =
      commentsRes && !commentsRes.error && Array.isArray(commentsRes.data)
        ? commentsRes.data
        : [];

    const potholeMetaById = new Map();
    for (const p of weekPotholes) {
      if (!p?.id) continue;
      potholeMetaById.set(p.id, {
        userId: p.user_id || null,
        createdAtIso: p.created_at || '',
        inScope: isWithinSelectedRadius(p.latitude, p.longitude, p.city, p.street_address),
      });
    }

    const missingPotholeIds = [];
    const missingSet = new Set();
    for (const u of weekUpdates) {
      if (u?.pothole_id && !potholeMetaById.has(u.pothole_id) && !missingSet.has(u.pothole_id)) {
        missingSet.add(u.pothole_id);
        missingPotholeIds.push(u.pothole_id);
      }
    }
    for (const c of weekComments) {
      if (c?.pothole_id && !potholeMetaById.has(c.pothole_id) && !missingSet.has(c.pothole_id)) {
        missingSet.add(c.pothole_id);
        missingPotholeIds.push(c.pothole_id);
      }
    }

    if (missingPotholeIds.length > 0) {
      let { data: parentRows, error: parentErr } = await supabase
        .from('potholes')
        .select('id, user_id, latitude, longitude, street_address, city, created_at')
        .in('id', missingPotholeIds);
      if (parentErr && (parentErr.code === '42703' || String(parentErr.message || '').includes('city'))) {
        ({ data: parentRows } = await supabase
          .from('potholes')
          .select('id, user_id, latitude, longitude, street_address, created_at')
          .in('id', missingPotholeIds));
      }
      if (Array.isArray(parentRows)) {
        for (const p of parentRows) {
          if (!p?.id) continue;
          potholeMetaById.set(p.id, {
            userId: p.user_id || null,
            createdAtIso: p.created_at || '',
            inScope: isWithinSelectedRadius(p.latitude, p.longitude, p.city, p.street_address),
          });
        }
      }
    }

    const buckets = new Map();
    const ensureBucket = (userId, fallbackNickname, isAnonymous = false) => {
      if (!userId) return null;
      if (!buckets.has(userId)) {
        buckets.set(userId, {
          userId,
          nickname:
            !isAnonymous && fallbackNickname && fallbackNickname !== 'Usuário Anônimo'
              ? String(fallbackNickname).trim()
              : 'Cidadão',
          isAnonymousInRanking: false,
          reportsCount: 0,
          verificationsCount: 0,
          commentsCount: 0,
          totalPoints: 0,
          earliestActivityTs: Infinity,
        });
      }
      const entry = buckets.get(userId);
      if (
        !isAnonymous &&
        fallbackNickname &&
        fallbackNickname !== 'Usuário Anônimo' &&
        entry.nickname === 'Cidadão'
      ) {
        entry.nickname = String(fallbackNickname).trim();
      }
      return entry;
    };

    for (const p of weekPotholes) {
      if (!p?.user_id) continue;
      const meta = potholeMetaById.get(p.id);
      if (!meta?.inScope) continue;
      const ts = Date.parse(p.created_at || '');
      const bucket = ensureBucket(p.user_id, p.author_nickname, Boolean(p.is_anonymous));
      if (bucket) {
        bucket.reportsCount += 1;
        bucket.totalPoints += 3;
        if (Number.isFinite(ts) && ts < bucket.earliestActivityTs) {
          bucket.earliestActivityTs = ts;
        }
      }
    }

    for (const u of weekUpdates) {
      if (!u?.user_id) continue;
      const parentMeta = potholeMetaById.get(u.pothole_id);
      if (!parentMeta?.inScope) continue;
      if (isInitialSnapshotVerification(u, parentMeta?.createdAtIso)) {
        continue;
      }
      const ts = Date.parse(u.created_at || '');
      const bucket = ensureBucket(u.user_id, u.author_nickname, Boolean(u.is_anonymous));
      if (bucket) {
        bucket.verificationsCount += 1;
        bucket.totalPoints += 2;
        if (Number.isFinite(ts) && ts < bucket.earliestActivityTs) {
          bucket.earliestActivityTs = ts;
        }
      }
    }

    for (const c of weekComments) {
      if (!c?.user_id) continue;
      const parentMeta = potholeMetaById.get(c.pothole_id);
      if (!parentMeta?.inScope || !parentMeta?.userId || parentMeta.userId === c.user_id) {
        continue;
      }
      const ts = Date.parse(c.created_at || '');
      const bucket = ensureBucket(c.user_id, c.author_nickname, false);
      if (bucket) {
        bucket.commentsCount += 1;
        bucket.totalPoints += 1;
        if (Number.isFinite(ts) && ts < bucket.earliestActivityTs) {
          bucket.earliestActivityTs = ts;
        }
      }
    }

    const userIds = Array.from(buckets.keys());
    if (userIds.length > 0) {
      let profileRows = null;
      const profRes = await supabase
        .from('profiles')
        .select('id, nickname, anonymous_in_ranking')
        .in('id', userIds);

      if (!profRes.error) {
        profileRows = profRes.data;
      } else if (
        profRes.error.code === '42703' ||
        String(profRes.error.message || '').includes('anonymous_in_ranking')
      ) {
        const fallbackProfRes = await supabase
          .from('profiles')
          .select('id, nickname')
          .in('id', userIds);
        profileRows = fallbackProfRes.data;
      }

      if (Array.isArray(profileRows)) {
        for (const prof of profileRows) {
          const target = prof?.id ? buckets.get(prof.id) : null;
          if (!target) continue;
          const cleanNick = String(prof?.nickname || '').trim();
          if (cleanNick) {
            target.nickname = cleanNick;
          }
          if (typeof prof?.anonymous_in_ranking === 'boolean') {
            target.isAnonymousInRanking = prof.anonymous_in_ranking;
          }
        }
      }
    }

    return {
      rangeLabel,
      startIso,
      endIso,
      radiusKm: resolvedRadiusKm,
      entries: finalizeRankingEntries(buckets),
    };
  },

  async deleteReport(id, options = {}) {
    assertNotDemoSession(options?.isDemoSession);
    return LocalAsyncStoragePotholeAdapter.deleteReport(id, options);
  },

  async clearAllReports(options = {}) {
    assertNotDemoSession(options?.isDemoSession);
    return LocalAsyncStoragePotholeAdapter.clearAllReports(options);
  },

  async updateUserAuthorNickname(newNickname, { isDemoSession = false } = {}) {
    assertNotDemoSession(isDemoSession);
    const cleanNickname = String(newNickname || '').trim();
    if (cleanNickname.length < 2 || cleanNickname.length > 40) {
      throw createRepositoryError('Informe um apelido entre 2 e 40 caracteres.');
    }

    if (!isSupabaseConfigured()) {
      return LocalAsyncStoragePotholeAdapter.updateUserAuthorNickname(cleanNickname, {
        isDemoSession,
      });
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    const activeUserId = authData?.user?.id || null;
    if (authErr || !activeUserId) {
      throw createRepositoryError(
        'Sessão expirada ou conta não autenticada. Entre novamente para alterar seu apelido.'
      );
    }

    const { error: metadataError } = await supabase.auth.updateUser({
      data: { nickname: cleanNickname },
    });
    if (metadataError) {
      throw createRepositoryError(
        metadataError.message || 'Não foi possível atualizar o apelido na sua conta.'
      );
    }

    await Promise.all([
      supabase
        .from('profiles')
        .upsert({ id: activeUserId, nickname: cleanNickname }, { onConflict: 'id' }),
      Promise.resolve(
        supabase.rpc('sync_user_author_nickname', { p_nickname: cleanNickname })
      ).catch(() => ({ error: true })),
    ]);

    // Fallback direto via RLS caso a função RPC ainda não tenha sido aplicada no banco
    await Promise.all([
      supabase
        .from('potholes')
        .update({ author_nickname: cleanNickname })
        .eq('user_id', activeUserId)
        .eq('is_anonymous', false),
      supabase
        .from('pothole_updates')
        .update({ author_nickname: cleanNickname })
        .eq('user_id', activeUserId)
        .eq('is_anonymous', false),
      supabase
        .from('pothole_comments')
        .update({ author_nickname: cleanNickname })
        .eq('user_id', activeUserId),
    ]).catch(() => {});

    await LocalAsyncStoragePotholeAdapter.updateUserAuthorNickname(cleanNickname, {
      userId: activeUserId,
      isDemoSession: false,
    }).catch(() => {});

    await recordDiagnosticEvent('PERFIL', 'Apelido atualizado e propagado nos registros', {
      userId: activeUserId,
    });

    return { nickname: cleanNickname };
  },

  async updateAnonymousInRanking(enabled, { nickname = 'Cidadão', isDemoSession = false } = {}) {
    assertNotDemoSession(isDemoSession);
    const target = Boolean(enabled);

    if (!isSupabaseConfigured()) {
      return LocalAsyncStoragePotholeAdapter.updateAnonymousInRanking(target, { isDemoSession });
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    const activeUserId = authData?.user?.id || null;
    if (authErr || !activeUserId) {
      throw createRepositoryError(
        'Sessão expirada ou conta não autenticada. Entre novamente para atualizar sua privacidade.'
      );
    }

    const { data: updatedRow, error: updateErr } = await supabase
      .from('profiles')
      .update({ anonymous_in_ranking: target })
      .eq('id', activeUserId)
      .select('id')
      .maybeSingle();

    if (updateErr) {
      if (
        updateErr.code === '42703' ||
        String(updateErr.message || '').includes('anonymous_in_ranking')
      ) {
        throw createRepositoryError(
          'Coluna anonymous_in_ranking ainda não habilitada no Supabase. Execute supabase/migrations/20261213_anonymous_in_ranking.sql no SQL Editor.'
        );
      }
      throw createRepositoryError(
        updateErr.message || 'Não foi possível salvar sua preferência de privacidade no ranking.'
      );
    }

    if (!updatedRow) {
      const cleanNickname =
        String(nickname || authData?.user?.user_metadata?.nickname || 'Cidadão').trim() ||
        'Cidadão';
      const { error: upsertErr } = await supabase
        .from('profiles')
        .upsert(
          {
            id: activeUserId,
            nickname: cleanNickname.length >= 2 ? cleanNickname : 'Cidadão',
            anonymous_in_ranking: target,
          },
          { onConflict: 'id' }
        );
      if (upsertErr) {
        throw createRepositoryError(
          upsertErr.message || 'Não foi possível salvar sua preferência de privacidade no ranking.'
        );
      }
    }

    await recordDiagnosticEvent('PRIVACIDADE', 'Preferência de anonimato no ranking atualizada', {
      anonymousInRanking: target,
    });

    return { anonymousInRanking: target };
  },
};

export function createPotholeRepository(adapter) {
  return {
    listReports: (options) => adapter.listReports(options),
    listAvailableCities: () => adapter.listAvailableCities(),
    getReportById: (potholeId, options) => adapter.getReportById(potholeId, options),
    recordUniqueView: (potholeId) => recordUniquePotholeView(potholeId),
    applySeedOverrides: (seedList) => adapter.applySeedOverrides(seedList),
    createReport: (payload) => adapter.createReport(payload),
    addVerification: (potholeId, payload) => adapter.addVerification(potholeId, payload),
    confirmStillOpen: (potholeId, payload) => adapter.confirmStillOpen(potholeId, payload),
    recoverOriginalPhoto: (pothole) => recoverOriginalPhotoForPothole(pothole),
    listComments: (potholeId, options) => adapter.listComments(potholeId, options),
    addComment: (potholeId, payload) => adapter.addComment(potholeId, payload),
    deleteComment: (commentId, options) => adapter.deleteComment(commentId, options),
    fetchWeeklyRanking: (options) => adapter.fetchWeeklyRanking(options),
    updateUserAuthorNickname: (newNickname, options) =>
      adapter.updateUserAuthorNickname(newNickname, options),
    updateAnonymousInRanking: (enabled, options) =>
      adapter.updateAnonymousInRanking(enabled, options),
    deleteReport: (id, options) => adapter.deleteReport(id, options),
    clearAllReports: (options) => adapter.clearAllReports(options),
  };
}

export const potholeRepository = createPotholeRepository(
  isSupabaseConfigured() ? SupabasePotholeAdapter : LocalAsyncStoragePotholeAdapter
);
