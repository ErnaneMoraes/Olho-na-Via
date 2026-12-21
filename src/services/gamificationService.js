import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import { getCurrentWeekRange, potholeRepository } from './potholeRepository';
import {
  generateEpicGoldPngBlobWeb,
  renderEpicGoldPngBase64Native,
} from '../utils/shareCardGenerator';

export const PROBLEM_TYPE_OPTIONS = [
  { id: 'pothole', label: 'Buraco', icon: 'road-circle-exclamation' },
  { id: 'flooding', label: 'Alagamento', icon: 'water' },
  { id: 'signage', label: 'Sinalização', icon: 'signs-post' },
  { id: 'uneven', label: 'Desnível / Valeta', icon: 'mound' },
  { id: 'sidewalk', label: 'Calçada', icon: 'person-walking' },
];

export const SEVERITY_OPTIONS = [
  { id: 'low', label: 'Leve', colorKey: 'success', icon: 'circle-info' },
  { id: 'medium', label: 'Média', colorKey: 'warning', icon: 'triangle-exclamation' },
  { id: 'high', label: 'Alta', colorKey: 'danger', icon: 'circle-exclamation' },
];

export function getProblemTypeMeta(typeId) {
  return PROBLEM_TYPE_OPTIONS.find((opt) => opt.id === typeId) || PROBLEM_TYPE_OPTIONS[0];
}

export function getSeverityMeta(severityId) {
  return SEVERITY_OPTIONS.find((opt) => opt.id === severityId) || SEVERITY_OPTIONS[1];
}

export const CITIZEN_LEVELS = [
  { level: 1, name: 'Observador', minPoints: 0, icon: 'eye', color: '#64748B' },
  { level: 2, name: 'Patrulheiro', minPoints: 15, icon: 'shield-halved', color: '#0EA5E9' },
  { level: 3, name: 'Guardião da Via', minPoints: 40, icon: 'road', color: '#10B981' },
  { level: 4, name: 'Sentinela Ouro', minPoints: 90, icon: 'medal', color: '#F59E0B' },
  { level: 5, name: 'Lenda Urbana', minPoints: 180, icon: 'crown', color: '#8B5CF6' },
];

export function resolveCitizenLevel(lifetimePoints = 0) {
  const pts = Math.max(0, Number(lifetimePoints) || 0);
  let current = CITIZEN_LEVELS[0];
  for (const lvl of CITIZEN_LEVELS) {
    if (pts >= lvl.minPoints) {
      current = lvl;
    }
  }
  const next = CITIZEN_LEVELS.find((lvl) => lvl.level === current.level + 1) || null;
  const span = next ? Math.max(1, next.minPoints - current.minPoints) : 1;
  const progressPct = next
    ? Math.min(100, Math.max(0, Math.round(((pts - current.minPoints) / span) * 100)))
    : 100;

  return {
    ...current,
    lifetimePoints: pts,
    nextLevel: next,
    pointsToNext: next ? Math.max(0, next.minPoints - pts) : 0,
    progressPct,
  };
}

export const BADGE_DEFINITIONS = [
  {
    id: 'first_sentinel',
    title: 'Primeira Sentinela',
    description: 'Publicou seu primeiro relato no mapa',
    icon: 'flag-checkered',
    color: '#1A73E8',
    check: (s) => s.totalReports >= 1,
    progress: (s) => `${Math.min(1, s.totalReports)}/1 relato`,
  },
  {
    id: 'sharp_eye',
    title: 'Olho Clínico',
    description: 'Realizou 5 verificações ou confirmações na via',
    icon: 'binoculars',
    color: '#0EA5E9',
    check: (s) => s.totalVerifications >= 5,
    progress: (s) => `${Math.min(5, s.totalVerifications)}/5 verificações`,
  },
  {
    id: 'safe_path',
    title: 'Caminho Seguro',
    description: 'Teve 3 problemas reportados marcados como resolvidos',
    icon: 'circle-check',
    color: '#10B981',
    check: (s) => s.fixedReports >= 3,
    progress: (s) => `${Math.min(3, s.fixedReports)}/3 resolvidos`,
  },
  {
    id: 'night_owl',
    title: 'Coruja da Via',
    description: 'Registrou um problema na via durante a noite (20h–05h)',
    icon: 'moon',
    color: '#6366F1',
    check: (s) => s.nightReports >= 1,
    progress: (s) => `${Math.min(1, s.nightReports)}/1 relato noturno`,
  },
  {
    id: 'explorer',
    title: 'Explorador de Bairro',
    description: 'Contribuiu com relatos em 3 endereços diferentes',
    icon: 'map-location-dot',
    color: '#F59E0B',
    check: (s) => s.distinctStreets >= 3,
    progress: (s) => `${Math.min(3, s.distinctStreets)}/3 locais`,
  },
  {
    id: 'streak_3',
    title: 'Fogo Contínuo',
    description: 'Manteve uma ofensiva de 3 dias seguidos',
    icon: 'fire',
    color: '#EF4444',
    check: (s) => s.streakDays >= 3,
    progress: (s) => `${Math.min(3, s.streakDays)}/3 dias seguidos`,
  },
];

function toLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeDailyStreak(activityDates = []) {
  const set = new Set(
    (Array.isArray(activityDates) ? activityDates : []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
  );
  if (set.size === 0) {
    return { streakDays: 0, activeToday: false };
  }

  const today = new Date();
  const todayKey = toLocalDateKey(today);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);

  const activeToday = set.has(todayKey);
  if (!activeToday && !set.has(yesterdayKey)) {
    return { streakDays: 0, activeToday: false };
  }

  let streak = 0;
  const cursor = new Date(activeToday ? today : yesterday);
  while (set.has(toLocalDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return { streakDays: streak, activeToday };
}

const GAMIFICATION_EPOCH_ISO = '2026-12-14T09:58:00.000Z';
const LOCAL_ACTIVITY_PREFIX = '@olhonavia:daily_activity_v2:';
const SEEN_GAMIFICATION_PREFIX = '@olhonavia:gamification_seen_v2:';
const WEEKLY_RECAP_SEEN_PREFIX = '@olhonavia:weekly_recap_seen:';

export async function recordLocalDailyActivity(userId) {
  if (!userId) return;
  try {
    const key = `${LOCAL_ACTIVITY_PREFIX}${userId}`;
    const raw = await AsyncStorage.getItem(key);
    const list = raw ? JSON.parse(raw) : [];
    const todayKey = toLocalDateKey(new Date());
    if (!Array.isArray(list) || !list.includes(todayKey)) {
      const next = [todayKey, ...(Array.isArray(list) ? list : [])].slice(0, 60);
      await AsyncStorage.setItem(key, JSON.stringify(next));
    }
  } catch {
    // Silencioso
  }
}

async function readLocalActivityDates(userId) {
  if (!userId) return [];
  try {
    const raw = await AsyncStorage.getItem(`${LOCAL_ACTIVITY_PREFIX}${userId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function fetchUserGamificationProfile(userId) {
  if (!userId) {
    const levelInfo = resolveCitizenLevel(0);
    return {
      stats: {
        totalReports: 0,
        fixedReports: 0,
        nightReports: 0,
        distinctStreets: 0,
        totalViews: 0,
        totalVerifications: 0,
        totalComments: 0,
        lifetimePoints: 0,
        streakDays: 0,
        activeToday: false,
      },
      levelInfo,
      badges: BADGE_DEFINITIONS.map((b) => ({
        ...b,
        unlocked: false,
        progressLabel: b.progress({
          totalReports: 0,
          fixedReports: 0,
          nightReports: 0,
          distinctStreets: 0,
          totalVerifications: 0,
          streakDays: 0,
        }),
      })),
      unlockedCount: 0,
    };
  }

  const localDates = await readLocalActivityDates(userId);
  let rawStats = null;

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase.rpc('get_user_gamification_stats', {
        p_user_id: userId,
      });
      if (!error && data && typeof data === 'object') {
        rawStats = data;
      }
    } catch {
      // Fallback abaixo
    }

    if (!rawStats) {
      try {
        const [{ data: myPotholes }, { data: myUpdates }, { data: myComments }] = await Promise.all([
          supabase
            .from('potholes')
            .select('id, status, street_address, view_count, created_at')
            .eq('user_id', userId)
            .gte('created_at', GAMIFICATION_EPOCH_ISO)
            .limit(500),
          supabase
            .from('pothole_updates')
            .select('id, created_at')
            .eq('user_id', userId)
            .gte('created_at', GAMIFICATION_EPOCH_ISO)
            .limit(500),
          supabase
            .from('pothole_comments')
            .select('id, created_at')
            .eq('user_id', userId)
            .gte('created_at', GAMIFICATION_EPOCH_ISO)
            .limit(500),
        ]);

        const potholesList = Array.isArray(myPotholes) ? myPotholes : [];
        const updatesList = Array.isArray(myUpdates) ? myUpdates : [];
        const commentsList = Array.isArray(myComments) ? myComments : [];

        const datesSet = new Set(localDates);
        const streetsSet = new Set();
        let fixedReports = 0;
        let nightReports = 0;
        let totalViews = 0;

        for (const p of potholesList) {
          if (p.status === 'fixed') fixedReports += 1;
          if (p.street_address) streetsSet.add(String(p.street_address).trim().toLowerCase());
          totalViews += Number(p.view_count || 0);
          if (p.created_at) {
            const d = new Date(p.created_at);
            if (!Number.isNaN(d.getTime())) {
              datesSet.add(toLocalDateKey(d));
              const hr = d.getHours();
              if (hr >= 20 || hr < 5) nightReports += 1;
            }
          }
        }
        for (const u of updatesList) {
          if (u.created_at) {
            const d = new Date(u.created_at);
            if (!Number.isNaN(d.getTime())) datesSet.add(toLocalDateKey(d));
          }
        }
        for (const c of commentsList) {
          if (c.created_at) {
            const d = new Date(c.created_at);
            if (!Number.isNaN(d.getTime())) datesSet.add(toLocalDateKey(d));
          }
        }

        rawStats = {
          total_reports: potholesList.length,
          fixed_reports: fixedReports,
          night_reports: nightReports,
          distinct_streets: streetsSet.size,
          total_views: totalViews,
          total_verifications: updatesList.length,
          total_comments: commentsList.length,
          lifetime_points:
            potholesList.length * 3 + updatesList.length * 2 + commentsList.length,
          activity_dates: Array.from(datesSet),
        };
      } catch {
        // Fallback local abaixo
      }
    }
  }

  if (!rawStats) {
    const localReports = await potholeRepository.listReports();
    const epochTs = Date.parse(GAMIFICATION_EPOCH_ISO);
    const mine = (Array.isArray(localReports) ? localReports : []).filter((r) => {
      if (r.authorUserId && r.authorUserId !== userId) return false;
      const ts = r.createdAtIso ? Date.parse(r.createdAtIso) : 0;
      return Number.isFinite(ts) && ts >= epochTs;
    });
    const datesSet = new Set(localDates);
    const streetsSet = new Set();
    let fixedReports = 0;
    let nightReports = 0;
    let totalViews = 0;
    for (const r of mine) {
      if (r.status === 'fixed') fixedReports += 1;
      if (r.streetAddress) streetsSet.add(String(r.streetAddress).trim().toLowerCase());
      totalViews += Number(r.viewCount || 0);
      if (r.createdAtIso) {
        const d = new Date(r.createdAtIso);
        if (!Number.isNaN(d.getTime())) {
          datesSet.add(toLocalDateKey(d));
          const hr = d.getHours();
          if (hr >= 20 || hr < 5) nightReports += 1;
        }
      }
    }
    rawStats = {
      total_reports: mine.length,
      fixed_reports: fixedReports,
      night_reports: nightReports,
      distinct_streets: streetsSet.size,
      total_views: totalViews,
      total_verifications: 0,
      total_comments: 0,
      lifetime_points: mine.length * 3,
      activity_dates: Array.from(datesSet),
    };
  }

  const mergedDates = Array.from(
    new Set([...(Array.isArray(rawStats.activity_dates) ? rawStats.activity_dates : []), ...localDates])
  );
  const { streakDays, activeToday } = computeDailyStreak(mergedDates);

  const stats = {
    totalReports: Number(rawStats.total_reports) || 0,
    fixedReports: Number(rawStats.fixed_reports) || 0,
    nightReports: Number(rawStats.night_reports) || 0,
    distinctStreets: Number(rawStats.distinct_streets) || 0,
    totalViews: Number(rawStats.total_views) || 0,
    totalVerifications: Number(rawStats.total_verifications) || 0,
    totalComments: Number(rawStats.total_comments) || 0,
    lifetimePoints: Number(rawStats.lifetime_points) || 0,
    streakDays,
    activeToday,
  };

  const levelInfo = resolveCitizenLevel(stats.lifetimePoints);
  const badges = BADGE_DEFINITIONS.map((b) => ({
    ...b,
    unlocked: Boolean(b.check(stats)),
    progressLabel: b.progress(stats),
  }));

  return {
    stats,
    levelInfo,
    badges,
    unlockedCount: badges.filter((b) => b.unlocked).length,
  };
}

export async function checkGamificationProgression(userId, profile) {
  if (!userId || !profile) return { leveledUp: false, newBadges: [] };
  const key = `${SEEN_GAMIFICATION_PREFIX}${userId}`;
  try {
    const raw = await AsyncStorage.getItem(key);
    const currentBadgeIds = profile.badges.filter((b) => b.unlocked).map((b) => b.id);
    const currentLevel = profile.levelInfo.level;

    if (!raw) {
      await AsyncStorage.setItem(
        key,
        JSON.stringify({ level: currentLevel, badgeIds: currentBadgeIds })
      );
      return { leveledUp: false, newBadges: [] };
    }

    const prev = JSON.parse(raw);
    const prevLevel = Number(prev?.level) || 1;
    const prevBadges = new Set(Array.isArray(prev?.badgeIds) ? prev.badgeIds : []);
    const leveledUp = currentLevel > prevLevel;
    const newBadges = profile.badges.filter((b) => b.unlocked && !prevBadges.has(b.id));

    if (leveledUp || newBadges.length > 0) {
      await AsyncStorage.setItem(
        key,
        JSON.stringify({ level: currentLevel, badgeIds: currentBadgeIds })
      );
    }
    return { leveledUp, newBadges };
  } catch {
    return { leveledUp: false, newBadges: [] };
  }
}

export function getPreviousWeekRange(now = new Date()) {
  const prevRef = new Date(now);
  prevRef.setDate(prevRef.getDate() - 7);
  return getCurrentWeekRange(prevRef);
}

export async function fetchPreviousWeekRecap(userId, { force = false } = {}) {
  if (!userId) return null;
  const prevRange = getPreviousWeekRange(new Date());
  const seenKey = `${WEEKLY_RECAP_SEEN_PREFIX}${userId}:${prevRange.weekKey}`;

  if (!force) {
    try {
      const seen = await AsyncStorage.getItem(seenKey);
      if (seen === 'true') return null;
    } catch {
      // Continua
    }
  }

  let entries = [];
  if (isSupabaseConfigured()) {
    try {
      const [{ data: potholes }, { data: updates }, { data: comments }] = await Promise.all([
        supabase
          .from('potholes')
          .select('user_id, author_nickname')
          .gte('created_at', prevRange.startIso)
          .lt('created_at', prevRange.endIso)
          .not('user_id', 'is', null)
          .limit(1000),
        supabase
          .from('pothole_updates')
          .select('user_id, author_nickname')
          .gte('created_at', prevRange.startIso)
          .lt('created_at', prevRange.endIso)
          .not('user_id', 'is', null)
          .limit(1000),
        supabase
          .from('pothole_comments')
          .select('user_id, author_nickname')
          .gte('created_at', prevRange.startIso)
          .lt('created_at', prevRange.endIso)
          .not('user_id', 'is', null)
          .limit(1000),
      ]);

      const scoreMap = new Map();
      const addScore = (uid, pts, field) => {
        if (!uid) return;
        const curr = scoreMap.get(uid) || {
          userId: uid,
          totalPoints: 0,
          reportsCount: 0,
          verificationsCount: 0,
          commentsCount: 0,
        };
        curr.totalPoints += pts;
        curr[field] += 1;
        scoreMap.set(uid, curr);
      };

      (potholes || []).forEach((r) => addScore(r.user_id, 3, 'reportsCount'));
      (updates || []).forEach((u) => addScore(u.user_id, 2, 'verificationsCount'));
      (comments || []).forEach((c) => addScore(c.user_id, 1, 'commentsCount'));

      entries = Array.from(scoreMap.values()).sort((a, b) => b.totalPoints - a.totalPoints);
    } catch {
      entries = [];
    }
  }

  const idx = entries.findIndex((e) => e.userId === userId);
  const mine = idx >= 0 ? entries[idx] : null;
  if (!force && (!mine || mine.totalPoints <= 0)) {
    return null;
  }

  return {
    weekKey: prevRange.weekKey,
    rangeLabel: prevRange.rangeLabel,
    rank: idx >= 0 ? idx + 1 : null,
    totalParticipants: entries.length,
    totalPoints: mine?.totalPoints || 0,
    reportsCount: mine?.reportsCount || 0,
    verificationsCount: mine?.verificationsCount || 0,
    commentsCount: mine?.commentsCount || 0,
    seenKey,
  };
}

export async function markWeeklyRecapSeen(seenKey) {
  if (!seenKey) return;
  try {
    await AsyncStorage.setItem(seenKey, 'true');
  } catch {
    // Silencioso
  }
}

function formatShortDatePtBr(iso) {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  } catch {
    return '';
  }
}

export async function fetchUserWeeklyRecapVideoData({
  userId,
  period = 'previous',
  fallbackRecap = null,
  displayName = 'Cidadão',
  cityName = null,
} = {}) {
  const range =
    period === 'current' ? getCurrentWeekRange(new Date()) : getPreviousWeekRange(new Date());

  const spots = [];
  let reportsCount = fallbackRecap?.reportsCount ?? 0;
  let verificationsCount = fallbackRecap?.verificationsCount ?? 0;
  let commentsCount = fallbackRecap?.commentsCount ?? 0;
  let detectedCity = cityName && cityName !== 'all' ? cityName : null;

  if (userId && isSupabaseConfigured()) {
    try {
      const [{ data: myPotholes }, { data: myUpdates }, { data: myComments }] = await Promise.all([
        supabase
          .from('potholes')
          .select(
            'id, latitude, longitude, street_address, status, thumb_url, full_url, confirmations, created_at'
          )
          .eq('user_id', userId)
          .gte('created_at', range.startIso)
          .lt('created_at', range.endIso)
          .order('created_at', { ascending: true })
          .limit(30),
        supabase
          .from('pothole_updates')
          .select('id, pothole_id, status, note, thumb_url, full_url, created_at')
          .eq('user_id', userId)
          .gte('created_at', range.startIso)
          .lt('created_at', range.endIso)
          .order('created_at', { ascending: true })
          .limit(30),
        supabase
          .from('pothole_comments')
          .select('id')
          .eq('user_id', userId)
          .gte('created_at', range.startIso)
          .lt('created_at', range.endIso)
          .limit(100),
      ]);

      const ownRows = Array.isArray(myPotholes) ? myPotholes : [];
      const updRows = Array.isArray(myUpdates) ? myUpdates : [];
      const cmtRows = Array.isArray(myComments) ? myComments : [];

      if (!fallbackRecap) {
        reportsCount = ownRows.length;
        verificationsCount = updRows.length;
        commentsCount = cmtRows.length;
      }

      const seenPotholeIds = new Set();
      for (const row of ownRows) {
        const lat = Number(row?.latitude);
        const lng = Number(row?.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        seenPotholeIds.add(row.id);
        spots.push({
          id: row.id,
          kind: 'report',
          latitude: lat,
          longitude: lng,
          streetAddress: row.street_address || 'Via monitorada',
          status: row.status === 'fixed' ? 'fixed' : 'open',
          photoUrl: row.full_url || row.thumb_url || null,
          dateLabel: formatShortDatePtBr(row.created_at),
        });
      }

      const missingUpdatePotholeIds = Array.from(
        new Set(
          updRows
            .map((u) => u?.pothole_id)
            .filter((pid) => pid && !seenPotholeIds.has(pid))
        )
      );

      if (missingUpdatePotholeIds.length > 0) {
        const { data: parentRows } = await supabase
          .from('potholes')
          .select('id, latitude, longitude, street_address, status, thumb_url, full_url')
          .in('id', missingUpdatePotholeIds);

        const parentMap = new Map((parentRows || []).map((p) => [p.id, p]));
        for (const upd of updRows) {
          if (!upd?.pothole_id || seenPotholeIds.has(upd.pothole_id)) continue;
          const parent = parentMap.get(upd.pothole_id);
          if (!parent) continue;
          const lat = Number(parent.latitude);
          const lng = Number(parent.longitude);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          seenPotholeIds.add(upd.pothole_id);
          spots.push({
            id: `${upd.pothole_id}_${upd.id}`,
            kind: 'verification',
            latitude: lat,
            longitude: lng,
            streetAddress: parent.street_address || 'Via verificada',
            status: upd.status === 'fixed' || parent.status === 'fixed' ? 'fixed' : 'open',
            photoUrl: upd.full_url || upd.thumb_url || parent.full_url || parent.thumb_url || null,
            dateLabel: formatShortDatePtBr(upd.created_at),
          });
        }
      }

      if (!detectedCity && spots.length > 0) {
        const parts = String(spots[0].streetAddress || '').split(' — ');
        if (parts.length > 1) {
          detectedCity = parts[parts.length - 1].trim();
        }
      }
    } catch {
      // Fallback silencioso mantendo métricas do recap
    }
  }

  let mostAffectedCity = null;
  let topNeighborhoods = [];
  if (isSupabaseConfigured()) {
    try {
      const { data: allRows } = await supabase
        .from('potholes')
        .select('street_address, status, created_at')
        .order('created_at', { ascending: false })
        .limit(500);

      const rowsList = Array.isArray(allRows) ? allRows : [];
      const weekRows = rowsList.filter(
        (r) => r?.created_at && r.created_at >= range.startIso && r.created_at < range.endIso
      );
      const sourceRows = weekRows.length >= 3 ? weekRows : rowsList;

      const cityCounts = new Map();
      const neighborhoodCounts = new Map();
      const ignoredNames = new Set([
        'região detectada por gps',
        'cidade não informada',
        'sua cidade',
        'via localizada no mapa',
        'localização detectada por gps',
        'via monitorada',
      ]);

      for (const r of sourceRows) {
        const parts = String(r?.street_address || '')
          .split(' — ')
          .map((p) => p.trim())
          .filter(Boolean);
        if (parts.length >= 2) {
          const city = parts[parts.length - 1];
          if (city && !ignoredNames.has(city.toLowerCase())) {
            cityCounts.set(city, (cityCounts.get(city) || 0) + 1);
          }
        }
        if (parts.length >= 3) {
          const neighborhood = parts[parts.length - 2];
          const city = parts[parts.length - 1];
          if (neighborhood && !ignoredNames.has(neighborhood.toLowerCase())) {
            const key = `${neighborhood}|||${city}`;
            const prev = neighborhoodCounts.get(key) || { name: neighborhood, city, count: 0 };
            prev.count += 1;
            neighborhoodCounts.set(key, prev);
          }
        }
      }

      const sortedCities = Array.from(cityCounts.entries()).sort((a, b) => b[1] - a[1]);
      if (sortedCities.length > 0) {
        mostAffectedCity = { name: sortedCities[0][0], count: sortedCities[0][1] };
      }
      topNeighborhoods = Array.from(neighborhoodCounts.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 3);
    } catch {
      // Fallback silencioso
    }
  }

  const totalPoints =
    fallbackRecap?.totalPoints ?? reportsCount * 3 + verificationsCount * 2 + commentsCount;

  return {
    weekKey: fallbackRecap?.weekKey || range.weekKey,
    rangeLabel: fallbackRecap?.rangeLabel || range.rangeLabel,
    displayName: fallbackRecap?.displayName || displayName || 'Cidadão',
    cityName: detectedCity || 'Sua Cidade',
    rank: fallbackRecap?.rank ?? null,
    totalPoints,
    reportsCount,
    verificationsCount,
    commentsCount,
    spots: spots.slice(0, 6),
    mostAffectedCity,
    topNeighborhoods,
    audioConfig: {
      enabled: true,
      trackUrl: null,
      volume: 0.28,
    },
  };
}

export async function shareAppContent({
  title = 'Olho na Via',
  message,
  cardData = null,
  fileName = 'olho-na-via-podio.png',
}) {
  const fullMessage = `${message}\n\nAcompanhe e colabore também: https://ernanemoraes.github.io/Olho-na-Via/`;
  if (Platform.OS === 'web') {
    if (cardData) {
      try {
        const blob = await generateEpicGoldPngBlobWeb(cardData);
        if (blob && typeof File !== 'undefined') {
          const file = new File([blob], fileName, { type: 'image/png' });
          const canShareFiles =
            typeof navigator !== 'undefined' &&
            typeof navigator.share === 'function' &&
            (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] }));

          if (canShareFiles) {
            try {
              await navigator.share({ files: [file], title, text: fullMessage });
              return { shared: true, method: 'web-image-share' };
            } catch (shareErr) {
              if (shareErr?.name === 'AbortError') {
                return { shared: false, method: 'cancelled' };
              }
              // Segue para download da imagem abaixo
            }
          }

          if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = fileName;
            document.body.appendChild(anchor);
            anchor.click();
            document.body.removeChild(anchor);
            setTimeout(() => URL.revokeObjectURL(url), 1500);
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
              navigator.clipboard.writeText(fullMessage).catch(() => {});
            }
            return { shared: true, method: 'image-download' };
          }
        }
      } catch {
        // Fallback para compartilhamento em texto abaixo
      }
    }

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text: fullMessage });
        return { shared: true, method: 'web-share' };
      } catch (shareErr) {
        if (shareErr?.name === 'AbortError') {
          return { shared: false, method: 'cancelled' };
        }
        // Fallback para clipboard abaixo
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(fullMessage);
      return { shared: true, method: 'clipboard' };
    }
    return { shared: false, method: 'unsupported' };
  }

  if (Platform.OS !== 'web' && cardData) {
    try {
      const base64Png = await renderEpicGoldPngBase64Native(cardData);
      if (base64Png && FileSystem.cacheDirectory) {
        const safeFileName = String(fileName || 'olho-na-via-podio.png').replace(
          /[^a-zA-Z0-9._-]/g,
          '_'
        );
        const fileUri = `${FileSystem.cacheDirectory}${safeFileName}`;
        await FileSystem.writeAsStringAsync(fileUri, base64Png, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const sharingAvailable = await Sharing.isAvailableAsync();
        if (sharingAvailable) {
          await Sharing.shareAsync(fileUri, {
            mimeType: 'image/png',
            dialogTitle: title,
            UTI: 'public.png',
          });
          return { shared: true, method: 'native-image-share' };
        }
      }
    } catch {
      // Fallback para compartilhamento em texto abaixo
    }
  }

  await Share.share({ title, message: fullMessage });
  return { shared: true, method: 'native-share' };
}

const STREAK_NOTIFS_PREFIX = '@olhonavia:streak_notifications:';

export async function listStreakNotifications(userId) {
  if (!userId) return [];
  try {
    const raw = await AsyncStorage.getItem(`${STREAK_NOTIFS_PREFIX}${userId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function recordDailyStreakNotificationIfNew(userId, stats) {
  if (!userId || !stats?.activeToday || (Number(stats?.streakDays) || 0) < 1) {
    return null;
  }
  const todayKey = toLocalDateKey(new Date());
  const notifId = `streak_${todayKey}`;
  try {
    const current = await listStreakNotifications(userId);
    if (current.some((n) => n.id === notifId)) {
      return null;
    }
    const days = Number(stats.streakDays) || 1;
    const item = {
      id: notifId,
      type: 'streak',
      title: `Ofensiva Diária: ${days} ${days === 1 ? 'dia seguido' : 'dias seguidos'}!`,
      body:
        days === 1
          ? 'Você iniciou sua ofensiva diária hoje! Volte amanhã para manter o fogo aceso.'
          : `Você manteve sua ofensiva por ${days} dias seguidos colaborando com a cidade.`,
      is_read: false,
      created_at: new Date().toISOString(),
    };
    const next = [item, ...current].slice(0, 15);
    await AsyncStorage.setItem(`${STREAK_NOTIFS_PREFIX}${userId}`, JSON.stringify(next));
    return item;
  } catch {
    return null;
  }
}

export async function markStreakNotificationRead(userId, notifId) {
  if (!userId || !notifId) return;
  try {
    const current = await listStreakNotifications(userId);
    const next = current.map((n) => (n.id === notifId ? { ...n, is_read: true } : n));
    await AsyncStorage.setItem(`${STREAK_NOTIFS_PREFIX}${userId}`, JSON.stringify(next));
  } catch {
    // Silencioso
  }
}

export async function markAllStreakNotificationsRead(userId) {
  if (!userId) return;
  try {
    const current = await listStreakNotifications(userId);
    const next = current.map((n) => ({ ...n, is_read: true }));
    await AsyncStorage.setItem(`${STREAK_NOTIFS_PREFIX}${userId}`, JSON.stringify(next));
  } catch {
    // Silencioso
  }
}

export async function deleteStreakNotification(userId, notifId) {
  if (!userId || !notifId) return;
  try {
    const current = await listStreakNotifications(userId);
    const next = current.filter((n) => n.id !== notifId);
    await AsyncStorage.setItem(`${STREAK_NOTIFS_PREFIX}${userId}`, JSON.stringify(next));
  } catch {
    // Silencioso
  }
}

export async function clearAllStreakNotifications(userId) {
  if (!userId) return;
  try {
    await AsyncStorage.setItem(`${STREAK_NOTIFS_PREFIX}${userId}`, JSON.stringify([]));
  } catch {
    // Silencioso
  }
}
