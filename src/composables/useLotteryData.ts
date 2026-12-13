import { computed, readonly, shallowRef } from 'vue'

import { fetchRecentPlwHistory, type PlwRecord } from '@/api/history'
import {
  evaluatePyramidHistory,
  predictPyramidLines,
  type ComboPortfolioMode,
} from '@/utils/fourDigitEngine'

const CACHE_KEY = 'plw_recent_history_v3'
const CACHE_TTL_MS = 5 * 60 * 1000

const records = shallowRef<PlwRecord[]>([])
const loading = shallowRef(false)
const errorText = shallowRef('')

/** 每期总组数上限：默认 30 组（可选 20 / 25 / 30，绝不超过 30） */
const maxLines = shallowRef<number>(30)
/** 二字定 + 三字定 + 四字定 组合配比模式 */
const portfolioMode = shallowRef<ComboPortfolioMode>('pyramid_22_5_3')
/** 历史实测周数（8周=56期 / 12周=84期 / 20周=140期） */
const evalWeeks = shallowRef<number>(12)
const initialized = shallowRef(false)

function readCache(): PlwRecord[] | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { ts: number; data: PlwRecord[] }
    if (Date.now() - parsed.ts > CACHE_TTL_MS) return null
    if (!Array.isArray(parsed.data) || parsed.data.length === 0) return null
    return parsed.data
  } catch {
    return null
  }
}

function writeCache(data: PlwRecord[]) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }))
  } catch {
    // ignore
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
    const list = await fetchRecentPlwHistory(240)
    if (list.length === 0) {
      errorText.value = '暂未获取到历史开奖数据'
    } else {
      records.value = list
      writeCache(list)
      initialized.value = true
    }
  } catch (err) {
    errorText.value = err instanceof Error && err.message ? err.message : '拉取开奖数据失败'
  } finally {
    loading.value = false
  }
}

const latestRecord = computed(() => records.value[0] ?? null)
const chronological = computed(() => [...records.value].reverse())

const nextPrediction = computed(() => {
  if (chronological.value.length < 20) return null
  return predictPyramidLines(chronological.value, maxLines.value, portfolioMode.value)
})

const historyEval = computed(() => {
  if (records.value.length < 60) return null
  return evaluatePyramidHistory(
    records.value,
    evalWeeks.value * 7,
    maxLines.value,
    portfolioMode.value,
  )
})

function setMaxLines(n: number) {
  maxLines.value = Math.max(15, Math.min(30, Math.trunc(n)))
}

function setPortfolioMode(m: ComboPortfolioMode) {
  portfolioMode.value = m
}

function setEvalWeeks(w: number) {
  if (w === 8 || w === 12 || w === 20) evalWeeks.value = w
}

export function useLotteryData() {
  if (!initialized.value && !loading.value) {
    void loadHistory(false)
  }

  return {
    records: readonly(records),
    latestRecord,
    loading: readonly(loading),
    errorText: readonly(errorText),
    maxLines: readonly(maxLines),
    portfolioMode: readonly(portfolioMode),
    evalWeeks: readonly(evalWeeks),
    nextPrediction,
    historyEval,
    setMaxLines,
    setPortfolioMode,
    setEvalWeeks,
    refresh: () => loadHistory(true),
  }
}
