import { computed, readonly, shallowRef } from 'vue'

import { fetchRecentPlwHistory, type PlwRecord } from '@/api/history'
import { runFlatWeeklySim, type OddsTable } from '@/utils/betSimulator'
import {
  buildBacktestRow,
  buildDuplex,
  computePositionDetails,
  DEFAULT_FACTORS,
  tierOf,
  type DuplexSettings,
  type FactorSwitches,
  type PositionDetail,
  type PosMask,
  type Tier,
} from '@/utils/fourDigitEngine'

const CACHE_KEY = 'plw_recent_history_v5'
const CACHE_TTL_MS = 5 * 60 * 1000
/** 最多可回测 35 周（245 期） */
const MAX_EVAL = 245

const records = shallowRef<PlwRecord[]>([])
const loading = shallowRef(false)
const errorText = shallowRef('')
const initialized = shallowRef(false)

const mask = shallowRef<PosMask>([true, true, false, false, false])
const codesPerPos = shallowRef(4)
/** 默认缩水上限 30 注（0 = 全展开不缩水） */
const maxCombos = shallowRef(30)
const luck = shallowRef(0.3)
const seed = shallowRef(1)
const factors = shallowRef<FactorSwitches>({ ...DEFAULT_FACTORS })
const evalWeeks = shallowRef(12)
const unitPrice = shallowRef(2)
/** 赔率表：2元一注时，五字定 50000×2 = 10万元 */
const odds = shallowRef<OddsTable>({ 2: 95, 3: 950, 4: 9500, 5: 50000 })
const bankroll = shallowRef(2000)

function readCache(): PlwRecord[] | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { ts: number; data: PlwRecord[] }
    if (Date.now() - parsed.ts > CACHE_TTL_MS || !Array.isArray(parsed.data) || parsed.data.length === 0) return null
    return parsed.data
  } catch {
    return null
  }
}

async function loadHistory(force = false) {
  if (loading.value) return
  if (!force && records.value.length > 0) return
  if (!force) {
    const cached = readCache()
    if (cached) {
      records.value = cached
      initialized.value = true
      return
    }
  }
  loading.value = true
  errorText.value = ''
  try {
    const list = await fetchRecentPlwHistory(300)
    if (list.length === 0) {
      errorText.value = '暂未获取到历史开奖数据'
    } else {
      records.value = list
      initialized.value = true
      try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: list }))
      } catch {
        // ignore
      }
    }
  } catch (err) {
    errorText.value = err instanceof Error && err.message ? err.message : '拉取开奖数据失败'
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

/** 算法概率随历史和因子开关缓存 */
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

const settings = computed<DuplexSettings>(() => ({
  mask: mask.value,
  codesPerPos: codesPerPos.value,
  maxCombos: maxCombos.value,
  luck: luck.value,
  seed: seed.value,
  factors: factors.value,
}))

const nextDetails = computed(() => detailsByT.value.get(chronological.value.length) ?? null)

const nextPrediction = computed(() => {
  const det = nextDetails.value
  const last = latestRecord.value
  if (!det || !last) return null
  const target = last.nextPeriod || nextPeriodString(last.period)
  return buildDuplex(det, settings.value, target)
})

const backtestRows = computed(() => {
  const chrono = chronological.value
  const len = chrono.length
  const rows = []
  const from = Math.max(len - evalWeeks.value * 7, len - MAX_EVAL)
  for (let t = from; t < len; t += 1) {
    const det = detailsByT.value.get(t)
    if (!det) continue
    rows.push(buildBacktestRow(det, settings.value, chrono[t]))
  }
  return rows
})

const simReport = computed(() =>
  runFlatWeeklySim(backtestRows.value, {
    unitPrice: unitPrice.value,
    odds: odds.value,
    bankroll: bankroll.value,
  }),
)

function toggleMaskPos(i: number) {
  const next = [...mask.value] as [boolean, boolean, boolean, boolean, boolean]
  next[i] = !next[i]
  const k = tierOf(next)
  if (k < 2 || k > 5) return
  mask.value = next
}

function toggleFactor(key: keyof FactorSwitches) {
  factors.value = { ...factors.value, [key]: !factors.value[key] }
}

/** 一键重置全部模拟参数到默认状态 */
function resetDefaults() {
  mask.value = [true, true, false, false, false]
  codesPerPos.value = 4
  maxCombos.value = 30
  luck.value = 0.3
  seed.value = 1
  factors.value = { ...DEFAULT_FACTORS }
  evalWeeks.value = 12
  unitPrice.value = 2
  odds.value = { 2: 95, 3: 950, 4: 9500, 5: 50000 }
  bankroll.value = 2000
}

export function useLotteryData() {
  if (!initialized.value && !loading.value) void loadHistory(false)

  return {
    records: readonly(records),
    latestRecord,
    loading: readonly(loading),
    errorText: readonly(errorText),
    mask: readonly(mask),
    codesPerPos: readonly(codesPerPos),
    maxCombos: readonly(maxCombos),
    luck: readonly(luck),
    seed: readonly(seed),
    factors: readonly(factors),
    evalWeeks: readonly(evalWeeks),
    maxAvailableWeeks,
    unitPrice: readonly(unitPrice),
    odds: readonly(odds),
    bankroll: readonly(bankroll),
    nextDetails,
    nextPrediction,
    backtestRows,
    simReport,
    toggleMaskPos,
    toggleFactor,
    resetDefaults,
    setCodesPerPos: (n: number) => {
      if (n >= 3 && n <= 5) codesPerPos.value = n
    },
    setMaxCombos: (n: number) => {
      maxCombos.value = Math.max(0, Math.trunc(n))
    },
    setLuck: (v: number) => {
      luck.value = Math.max(0, Math.min(1, v))
    },
    reroll: () => {
      seed.value += 1
    },
    setEvalWeeks: (w: number) => {
      const clamped = Math.max(1, Math.min(35, Math.trunc(w || 1)))
      evalWeeks.value = clamped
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
