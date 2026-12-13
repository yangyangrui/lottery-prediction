import { computed, readonly, shallowRef } from 'vue'

import { fetchRecentPlwHistory, type PlwRecord } from '@/api/history'
import { predictFourDigits, runBacktest } from '@/utils/fourDigitEngine'

const CACHE_KEY = 'plw_recent_history_v1'
const CACHE_TTL_MS = 5 * 60 * 1000

const records = shallowRef<PlwRecord[]>([])
const loading = shallowRef(false)
const errorText = shallowRef('')
const topK = shallowRef<number>(4)
const backtestSpan = shallowRef<number>(30)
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
    // ignore quota error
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
  return predictFourDigits(chronological.value, topK.value)
})

const backtestSummary = computed(() => {
  if (records.value.length < 60) return null
  return runBacktest(records.value, backtestSpan.value, topK.value)
})

function setTopK(k: number) {
  if (k >= 3 && k <= 5) topK.value = k
}

function setBacktestSpan(span: number) {
  if (span === 20 || span === 30 || span === 50) backtestSpan.value = span
}

/** 全局共享的排列五前四位数据与预测状态 */
export function useLotteryData() {
  if (!initialized.value && !loading.value) {
    void loadHistory(false)
  }

  return {
    records: readonly(records),
    latestRecord,
    loading: readonly(loading),
    errorText: readonly(errorText),
    topK: readonly(topK),
    backtestSpan: readonly(backtestSpan),
    nextPrediction,
    backtestSummary,
    setTopK,
    setBacktestSpan,
    refresh: () => loadHistory(true),
  }
}
