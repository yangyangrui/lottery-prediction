import { computed, readonly, shallowRef, watch } from 'vue'

import {
  fetchRecentPlwHistoryWithMeta,
  readPersistentRecords,
  type PlwDataSource,
  type PlwRecord,
} from '@/api/history'
import { runFlatWeeklySim, type OddsTable } from '@/utils/betSimulator'
import {
  buildBacktestRow,
  buildDailyLedger,
  buildDailyRecommendation,
  buildHighLowReview,
  buildMixedPrediction,
  buildRandomMixedLines,
  computeCausalHighLowStats,
  computePositionDetails,
  DEFAULT_FACTORS,
  DEFAULT_POS_ZONES,
  DEFAULT_TIERS,
  findWinningSeedsForDraw,
  MAX_SEED,
  scanHistoricalBigTierHits,
  type BigTierComboHit,
  type DailyProfileId,
  type FactorSwitches,
  type HighLowMode,
  type MixedSettings,
  type PositionDetail,
  type PosZonePref,
  type PosZonePrefs,
  type Tier,
  type TierBudget,
  type WinningSeedHit,
} from '@/utils/fourDigitEngine'

const CACHE_KEY = 'plw_recent_history_v6'
const SETTINGS_KEY = 'plw_sim_settings_v5'
const CACHE_TTL_MS = 3 * 60 * 1000
const MAX_EVAL = 245

function cloneTiers(src: Record<Tier, Partial<TierBudget>>): Record<Tier, TierBudget> {
  return {
    2: { ...DEFAULT_TIERS[2], ...src[2], mult: Math.max(1, Math.trunc(src[2]?.mult ?? DEFAULT_TIERS[2].mult)) },
    3: { ...DEFAULT_TIERS[3], ...src[3], mult: Math.max(1, Math.trunc(src[3]?.mult ?? DEFAULT_TIERS[3].mult)) },
    4: { ...DEFAULT_TIERS[4], ...src[4], mult: Math.max(1, Math.trunc(src[4]?.mult ?? DEFAULT_TIERS[4].mult)) },
    5: { ...DEFAULT_TIERS[5], ...src[5], mult: Math.max(1, Math.trunc(src[5]?.mult ?? DEFAULT_TIERS[5].mult)) },
  }
}

interface PersistedSettings {
  tiers: Record<Tier, TierBudget>
  codesPerPos: number
  highLowMode: HighLowMode
  posZones: PosZonePrefs
  allowedHighCounts: number[]
  luck: number
  seed: number
  factors: FactorSwitches
  evalWeeks: number
  unitPrice: number
  odds: OddsTable
  bankroll: number
}

function loadSavedSettings(): Partial<PersistedSettings> {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Partial<PersistedSettings>
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

const saved = loadSavedSettings()

const initialPersistent = readPersistentRecords()

const records = shallowRef<PlwRecord[]>(initialPersistent)
const dataSource = shallowRef<PlwDataSource>(initialPersistent.length > 0 ? 'cache' : 'sporttery')
const isFallbackSource = shallowRef(false)
const loading = shallowRef(false)
const errorText = shallowRef('')
const initialized = shallowRef(false)

const tiers = shallowRef<Record<Tier, TierBudget>>(
  saved.tiers ? cloneTiers({ ...DEFAULT_TIERS, ...saved.tiers }) : cloneTiers(DEFAULT_TIERS),
)
const codesPerPos = shallowRef(
  typeof saved.codesPerPos === 'number' && saved.codesPerPos >= 3 && saved.codesPerPos <= 5
    ? saved.codesPerPos
    : 4,
)
const highLowMode = shallowRef<HighLowMode>(
  saved.highLowMode === 'high_only' || saved.highLowMode === 'balanced_hl' || saved.highLowMode === 'low_focus'
    ? saved.highLowMode
    : 'balanced_hl',
)
const posZones = shallowRef<PosZonePrefs>(
  Array.isArray(saved.posZones) && saved.posZones.length === 5
    ? ([0, 1, 2, 3, 4].map((i) => {
        const v = saved.posZones?.[i]
        return v === 'high' || v === 'low' || v === 'auto' ? v : 'auto'
      }) as unknown as PosZonePrefs)
    : [...DEFAULT_POS_ZONES],
)
const allowedHighCounts = shallowRef<number[]>(
  Array.isArray(saved.allowedHighCounts) && saved.allowedHighCounts.length > 0
    ? saved.allowedHighCounts.filter((x) => Number.isInteger(x) && x >= 0 && x <= 4)
    : [1, 2, 3],
)
const luck = shallowRef(
  typeof saved.luck === 'number' && saved.luck >= 0 && saved.luck <= 1 ? saved.luck : 1,
)
const seed = shallowRef(
  typeof saved.seed === 'number' && Number.isFinite(saved.seed) && saved.seed >= 1
    ? ((Math.trunc(saved.seed) - 1) % MAX_SEED) + 1
    : 2,
)
const factors = shallowRef<FactorSwitches>(
  saved.factors
    ? {
        diagonalNeighbor: saved.factors.diagonalNeighbor ?? DEFAULT_FACTORS.diagonalNeighbor,
        amplitude: saved.factors.amplitude ?? DEFAULT_FACTORS.amplitude,
        markov: saved.factors.markov ?? DEFAULT_FACTORS.markov,
        omissionRevert: saved.factors.omissionRevert ?? DEFAULT_FACTORS.omissionRevert,
        patternFilter: saved.factors.patternFilter ?? DEFAULT_FACTORS.patternFilter,
      }
    : { ...DEFAULT_FACTORS },
)
const evalWeeks = shallowRef(
  typeof saved.evalWeeks === 'number' && saved.evalWeeks >= 1 && saved.evalWeeks <= 35
    ? Math.trunc(saved.evalWeeks)
    : 3,
)
const unitPrice = shallowRef(
  typeof saved.unitPrice === 'number' && saved.unitPrice > 0 ? saved.unitPrice : 1,
)
const DEFAULT_ODDS: OddsTable = { 2: 95, 3: 950, 4: 9500, 5: 50000 }
const odds = shallowRef<OddsTable>(saved.odds ? { ...DEFAULT_ODDS, ...saved.odds } : { ...DEFAULT_ODDS })
const bankroll = shallowRef(
  typeof saved.bankroll === 'number' && saved.bankroll > 0 ? saved.bankroll : 2000,
)

function persistNow() {
  try {
    const payload: PersistedSettings = {
      tiers: tiers.value,
      codesPerPos: codesPerPos.value,
      highLowMode: highLowMode.value,
      posZones: posZones.value,
      allowedHighCounts: allowedHighCounts.value,
      luck: luck.value,
      seed: seed.value,
      factors: factors.value,
      evalWeeks: evalWeeks.value,
      unitPrice: unitPrice.value,
      odds: odds.value,
      bankroll: bankroll.value,
    }
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

watch(
  [tiers, codesPerPos, highLowMode, posZones, allowedHighCounts, luck, seed, factors, evalWeeks, unitPrice, odds, bankroll],
  () => {
    persistNow()
  },
  { deep: true },
)

function readSessionCache(): { data: PlwRecord[]; source: PlwDataSource } | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { ts: number; data: PlwRecord[]; source?: PlwDataSource }
    if (Date.now() - parsed.ts > CACHE_TTL_MS || !Array.isArray(parsed.data) || parsed.data.length === 0) return null
    return { data: parsed.data, source: parsed.source ?? 'sporttery' }
  } catch {
    return null
  }
}

async function loadHistory(force = false) {
  if (loading.value) return
  if (!force && initialized.value && records.value.length > 0) return
  if (!force) {
    const cached = readSessionCache()
    if (cached) {
      records.value = cached.data
      dataSource.value = cached.source
      isFallbackSource.value = cached.source === 'snapshot' || cached.source === 'cache'
      initialized.value = true
      return
    }
  }
  loading.value = true
  errorText.value = ''
  try {
    const res = await fetchRecentPlwHistoryWithMeta(300, force)
    if (res.records.length === 0) {
      if (records.value.length === 0) {
        errorText.value = '暂未获取到历史开奖数据'
      }
    } else {
      records.value = res.records
      dataSource.value = res.source
      isFallbackSource.value = res.isFallback
      initialized.value = true
      if (!res.isFallback) {
        try {
          sessionStorage.setItem(
            CACHE_KEY,
            JSON.stringify({ ts: Date.now(), data: res.records, source: res.source }),
          )
        } catch {
          // ignore
        }
      }
    }
  } catch (err) {
    if (records.value.length === 0) {
      errorText.value = err instanceof Error && err.message ? err.message : '拉取开奖数据失败'
    } else {
      isFallbackSource.value = true
    }
  } finally {
    loading.value = false
  }
}

function nextPeriodString(period: string): string {
  if (!/^\d+$/.test(period)) return '下一期'
  return String(BigInt(period) + 1n)
}

const latestRecord = computed(() => records.value[0] ?? null)
const chronological = computed(() => [...records.value].reverse())

const maxAvailableWeeks = computed(() => {
  const usable = Math.max(0, chronological.value.length - 30)
  return Math.max(1, Math.min(35, Math.floor(usable / 7)))
})

const detailsByT = computed(() => {
  const chrono = chronological.value
  const len = chrono.length
  const f = factors.value
  const map = new Map<number, PositionDetail[]>()
  if (len < 30) return map
  const startT = Math.max(25, len - MAX_EVAL)
  for (let t = startT; t <= len; t += 1) {
    map.set(t, computePositionDetails(chrono.slice(0, t), f))
  }
  return map
})

const settings = computed<MixedSettings>(() => ({
  tiers: tiers.value,
  codesPerPos: codesPerPos.value,
  highLowMode: highLowMode.value,
  posZones: posZones.value,
  allowedHighCounts: allowedHighCounts.value,
  luck: luck.value,
  seed: seed.value,
  factors: factors.value,
}))

const highLowReview = computed(() => buildHighLowReview(chronological.value, detailsByT.value, 60))

const nextDetails = computed(() => detailsByT.value.get(chronological.value.length) ?? null)

const nextPrediction = computed(() => {
  const det = nextDetails.value
  const last = latestRecord.value
  if (!det || !last) return null
  const target = last.nextPeriod || nextPeriodString(last.period)
  const hlStats = computeCausalHighLowStats(chronological.value, detailsByT.value, chronological.value.length, 60)
  return buildMixedPrediction(det, settings.value, target, hlStats)
})

const PROFILE_STORAGE_KEY = 'plw_daily_profile_v1'
function loadDailyProfile(): DailyProfileId {
  try {
    const v = localStorage.getItem(PROFILE_STORAGE_KEY)
    if (v === 'freq' || v === 'balanced' || v === 'p2_cover') return v
  } catch {
    // ignore
  }
  return 'freq'
}

const dailyProfileId = shallowRef<DailyProfileId>(loadDailyProfile())
const dailyLedgerLookback = shallowRef(60)

function setDailyProfile(id: DailyProfileId) {
  dailyProfileId.value = id
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, id)
  } catch {
    // ignore
  }
}

const dailyRecommendation = computed(() => {
  const det = nextDetails.value
  const last = latestRecord.value
  if (!det || !last) return null
  const target = last.nextPeriod || nextPeriodString(last.period)
  const hlStats = computeCausalHighLowStats(chronological.value, detailsByT.value, chronological.value.length, 60)
  return buildDailyRecommendation(det, highLowReview.value, target, hlStats, dailyProfileId.value)
})

const nextRandomLines = computed(() => {
  const pred = nextPrediction.value
  if (!pred) return []
  const counts: Record<Tier, number> = {
    2: pred.byTier[2].length,
    3: pred.byTier[3].length,
    4: pred.byTier[4].length,
    5: pred.byTier[5].length,
  }
  return buildRandomMixedLines(settings.value, counts, pred.targetPeriod)
})

const backtestRows = computed(() => {
  const chrono = chronological.value
  const len = chrono.length
  const rows = []
  // 多取 6 期作为缓冲，确保最老那个自然周从周一开始完整对齐
  const from = Math.max(len - evalWeeks.value * 7 - 6, len - MAX_EVAL)
  for (let t = from; t < len; t += 1) {
    const det = detailsByT.value.get(t)
    if (!det) continue
    const hlStats = computeCausalHighLowStats(chrono, detailsByT.value, t, 60)
    rows.push(buildBacktestRow(det, settings.value, chrono[t], hlStats))
  }
  return rows
})

const latestSeedScanLimit = shallowRef(200)

const latestWinningSeeds = computed<{
  period: string
  maxSeed: number
  totalFound: number
  hits: WinningSeedHit[]
}>(() => {
  const chrono = chronological.value
  const last = latestRecord.value
  if (!last || chrono.length < 30) {
    return { period: '', maxSeed: latestSeedScanLimit.value, totalFound: 0, hits: [] }
  }
  const det = detailsByT.value.get(chrono.length - 1)
  if (!det) return { period: last.period, maxSeed: latestSeedScanLimit.value, totalFound: 0, hits: [] }
  const cap =
    tiers.value[5].enabled && tiers.value[5].count > 0
      ? Math.min(latestSeedScanLimit.value, 120)
      : latestSeedScanLimit.value
  const displayLimit = cap >= 500 ? 36 : 24
  const hlStats = computeCausalHighLowStats(chrono, detailsByT.value, chrono.length - 1, 60)
  const found = findWinningSeedsForDraw(det, settings.value, last, cap, displayLimit, hlStats)
  return {
    period: last.period,
    maxSeed: cap,
    totalFound: found.totalFound,
    hits: found.hits,
  }
})

const simReport = computed(() =>
  runFlatWeeklySim(backtestRows.value, {
    unitPrice: unitPrice.value,
    odds: odds.value,
    bankroll: bankroll.value,
    maxWeeks: evalWeeks.value,
  }),
)

function toggleTier(tier: Tier) {
  const next = cloneTiers(tiers.value)
  next[tier].enabled = !next[tier].enabled
  // 至少保留一个档位开启
  const anyOn = ([2, 3, 4, 5] as Tier[]).some((t) => next[t].enabled && next[t].count > 0)
  if (!anyOn) next[tier].enabled = true
  tiers.value = next
}

function setTierCount(tier: Tier, count: number) {
  const safe = Math.max(0, Math.min(100, Math.trunc(count || 0)))
  const next = cloneTiers(tiers.value)
  next[tier].count = safe
  if (safe > 0) next[tier].enabled = true
  tiers.value = next
}

function setTierMult(tier: Tier, mult: number) {
  const safe = Math.max(1, Math.min(100, Math.trunc(mult || 1)))
  const next = cloneTiers(tiers.value)
  next[tier].mult = safe
  tiers.value = next
}

function applyPreset(preset: 'balanced' | 'all4' | 'p2_only' | 'p34_only') {
  if (preset === 'balanced') {
    tiers.value = {
      2: { enabled: true, count: 10, mult: 2 },
      3: { enabled: true, count: 5, mult: 1 },
      4: { enabled: true, count: 5, mult: 1 },
      5: { enabled: false, count: 3, mult: 1 },
    }
  } else if (preset === 'all4') {
    tiers.value = {
      2: { enabled: true, count: 12, mult: 1 },
      3: { enabled: true, count: 8, mult: 1 },
      4: { enabled: true, count: 6, mult: 1 },
      5: { enabled: true, count: 4, mult: 1 },
    }
  } else if (preset === 'p2_only') {
    tiers.value = {
      2: { enabled: true, count: 20, mult: 1 },
      3: { enabled: false, count: 5, mult: 1 },
      4: { enabled: false, count: 5, mult: 1 },
      5: { enabled: false, count: 3, mult: 1 },
    }
  } else {
    tiers.value = {
      2: { enabled: false, count: 10, mult: 1 },
      3: { enabled: true, count: 15, mult: 1 },
      4: { enabled: true, count: 15, mult: 1 },
      5: { enabled: false, count: 3, mult: 1 },
    }
  }
}

function toggleFactor(key: keyof FactorSwitches) {
  factors.value = { ...factors.value, [key]: !factors.value[key] }
}

const useFiveDigitCode = computed(() => tiers.value[5].enabled && tiers.value[5].count > 0)

function toggleAllowedHighCount(hc: number) {
  const curr = new Set(allowedHighCounts.value)
  if (curr.has(hc)) {
    if (curr.size > 1) curr.delete(hc)
  } else {
    curr.add(hc)
  }
  allowedHighCounts.value = [...curr].sort((a, b) => b - a)
}

function setPosZone(posIndex: number, pref: PosZonePref) {
  if (posIndex < 0 || posIndex > 4) return
  const next = [...posZones.value] as [PosZonePref, PosZonePref, PosZonePref, PosZonePref, PosZonePref]
  next[posIndex] = pref
  posZones.value = next
}

function cyclePosZone(posIndex: number) {
  const curr = posZones.value[posIndex] ?? 'auto'
  const next: PosZonePref = curr === 'auto' ? 'high' : curr === 'high' ? 'low' : 'auto'
  setPosZone(posIndex, next)
}

function applyPatternToZones(key: string) {
  if (key.length < 4) return
  const next: [PosZonePref, PosZonePref, PosZonePref, PosZonePref, PosZonePref] = [
    key[0] === 'H' ? 'high' : 'low',
    key[1] === 'H' ? 'high' : 'low',
    key[2] === 'H' ? 'high' : 'low',
    key[3] === 'H' ? 'high' : 'low',
    posZones.value[4],
  ]
  posZones.value = next
}

function setAllPosZones(pref: PosZonePref) {
  posZones.value = [pref, pref, pref, pref, pref]
}

function resetPosZones() {
  posZones.value = [...DEFAULT_POS_ZONES]
}

const dailyLedger = computed(() =>
  buildDailyLedger(chronological.value, detailsByT.value, {
    lookback: dailyLedgerLookback.value,
    profileId: dailyProfileId.value,
    unitPrice: unitPrice.value,
    odds: odds.value,
  }),
)

function setDailyLedgerLookback(n: number) {
  dailyLedgerLookback.value = Math.max(7, Math.min(200, Math.trunc(n || 60)))
}

function applyDailyRecommendation() {
  const rec = dailyRecommendation.value
  if (!rec) return
  tiers.value = cloneTiers(rec.settings.tiers)
  codesPerPos.value = rec.settings.codesPerPos
  posZones.value = [...rec.settings.posZones]
  factors.value = { ...rec.settings.factors }
  luck.value = rec.settings.luck
  seed.value = rec.settings.seed
  persistNow()
}

function scanBigTierCombos(lookbackPeriods = 45, seedCount = 60): {
  scannedPeriods: number
  scannedCombos: number
  hits: BigTierComboHit[]
} {
  return scanHistoricalBigTierHits(chronological.value, detailsByT.value, settings.value, {
    lookbackPeriods,
    seedCount,
    maxResults: 40,
  })
}

function applyBigTierCombo(hit: BigTierComboHit) {
  posZones.value = [...hit.posZones]
  codesPerPos.value = hit.codesPerPos
  luck.value = hit.luckPct / 100
  seed.value = hit.seed
  const next = cloneTiers(tiers.value)
  next[hit.tier].enabled = true
  next[hit.tier].count = hit.tierCount
  next[hit.tier].mult = hit.mult
  tiers.value = next
  persistNow()
}

function resetDefaults() {
  tiers.value = cloneTiers(DEFAULT_TIERS)
  codesPerPos.value = 4
  highLowMode.value = 'balanced_hl'
  posZones.value = [...DEFAULT_POS_ZONES]
  allowedHighCounts.value = [1, 2, 3]
  luck.value = 1
  seed.value = 2
  factors.value = { ...DEFAULT_FACTORS }
  evalWeeks.value = 1
  unitPrice.value = 1
  odds.value = { ...DEFAULT_ODDS }
  bankroll.value = 2000
  persistNow()
}

export function useLotteryData() {
  if (!initialized.value && !loading.value) void loadHistory(false)

  return {
    records: readonly(records),
    latestRecord,
    dataSource: readonly(dataSource),
    isFallbackSource: readonly(isFallbackSource),
    loading: readonly(loading),
    errorText: readonly(errorText),
    tiers: readonly(tiers),
    codesPerPos: readonly(codesPerPos),
    highLowMode: readonly(highLowMode),
    posZones: readonly(posZones),
    allowedHighCounts: readonly(allowedHighCounts),
    luck: readonly(luck),
    seed: readonly(seed),
    factors: readonly(factors),
    evalWeeks: readonly(evalWeeks),
    maxAvailableWeeks,
    useFiveDigitCode,
    unitPrice: readonly(unitPrice),
    odds: readonly(odds),
    bankroll: readonly(bankroll),
    highLowReview,
    dailyRecommendation,
    nextDetails,
    nextPrediction,
    nextRandomLines,
    latestWinningSeeds,
    backtestRows,
    simReport,
    toggleTier,
    setTierCount,
    setTierMult,
    applyPreset,
    applyDailyRecommendation,
    dailyProfileId: readonly(dailyProfileId),
    setDailyProfile,
    dailyLedgerLookback: readonly(dailyLedgerLookback),
    setDailyLedgerLookback,
    dailyLedger,
    scanBigTierCombos,
    applyBigTierCombo,
    toggleFactor,
    persistNow,
    resetDefaults,
    setCodesPerPos: (n: number) => {
      if (n >= 3 && n <= 5) codesPerPos.value = n
    },
    setHighLowMode: (m: HighLowMode) => {
      highLowMode.value = m
    },
    setPosZone,
    setAllPosZones,
    cyclePosZone,
    applyPatternToZones,
    resetPosZones,
    toggleAllowedHighCount,
    setLuck: (v: number) => {
      luck.value = Math.max(0, Math.min(1, v))
    },
    reroll: () => {
      let next = seed.value
      for (let i = 0; i < 5 && next === seed.value; i += 1) {
        if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
          const buf = new Uint32Array(1)
          crypto.getRandomValues(buf)
          next = (buf[0] % MAX_SEED) + 1
        } else {
          next = Math.floor(Math.random() * MAX_SEED) + 1
        }
      }
      seed.value = next
    },
    setSeed: (s: number) => {
      const safe = Math.max(1, Math.min(MAX_SEED, Math.trunc(s || 1)))
      seed.value = safe
    },
    expandSeedScan: () => {
      latestSeedScanLimit.value = latestSeedScanLimit.value >= 500 ? 200 : 500
    },
    setEvalWeeks: (w: number) => {
      evalWeeks.value = Math.max(1, Math.min(35, Math.trunc(w || 1)))
    },
    setUnitPrice: (u: number) => {
      if (u > 0) unitPrice.value = u
    },
    setOdds: (tier: Tier, v: number) => {
      if (v > 0) odds.value = { ...odds.value, [tier]: v }
    },
    setBankroll: (v: number) => {
      if (v > 0) bankroll.value = v
    },
    refresh: () => loadHistory(true),
  }
}
