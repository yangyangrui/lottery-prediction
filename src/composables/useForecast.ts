import { readonly, shallowRef } from 'vue'

import { fetchPlwHistory, FORECAST_PAGE_SIZE } from '@/api/history'
import {
  PLW_DEFAULT_WINDOW,
  PLW_PICK_OPTIONS,
  PLW_TOP_PICK_COUNT,
  PLW_WINDOW_OPTIONS,
  REPLAY_SPAN,
  buildPlwForecast,
  replayHiddenDraws,
  type PlwDraw,
  type PlwForecast,
  type ReplayReport,
} from '@/utils/drawForecast'
import {
  FORECAST_MODEL_LIST,
  assertModelIds,
  type ForecastModelId,
} from '@/utils/forecastModels'

/** 样本最多翻这么多页。每页 120 期，够最近 240 期，也给反推留余量 */
const FORECAST_MAX_PAGES = 12

/** 点名反推可能要翻到很早的期号 */
const REPLAY_MAX_PAGES = 40

/**
 * 排列五下一期概率。开奖直接向公开接口取，算完就留在页面上。
 * 换模型不再请求，用已经拉下来的开奖重算。
 */
export function useForecast() {
  const windowSize = shallowRef<number>(PLW_DEFAULT_WINDOW)
  const pickCount = shallowRef<number>(PLW_TOP_PICK_COUNT)
  const modelIds = shallowRef<ForecastModelId[]>(['frequency'])
  const forecast = shallowRef<PlwForecast | null>(null)
  const loading = shallowRef(false)
  const failed = shallowRef(false)
  const failureText = shallowRef('')
  const replayReport = shallowRef<ReplayReport | null>(null)
  const replayLoading = shallowRef(false)
  const replayFailed = shallowRef(false)
  const replayFailureText = shallowRef('')

  /** 最近一次预测用的开奖，换模型时直接重算 */
  let cachedDraws: PlwDraw[] | null = null

  /** 只采纳最后一次请求，快速切换期数时旧结果不能盖住新结果 */
  let requestSeq = 0
  let replaySeq = 0

  /**
   * 按当前样本期数重算。
   * 失败时若已经有上一份结果，保留它，由页面提示这次没更新。
   */
  async function reload() {
    const seq = ++requestSeq
    const size = windowSize.value
    loading.value = true
    failed.value = false
    failureText.value = ''
    clearReplay()
    try {
      const draws = await loadDraws(size, FORECAST_MAX_PAGES, () => seq === requestSeq)
      if (draws == null || seq !== requestSeq) return
      if (draws.length === 0) {
        cachedDraws = null
        forecast.value = null
        failed.value = true
        failureText.value = '没有排列五开奖数据'
        return
      }
      cachedDraws = draws
      forecast.value = buildPlwForecast(draws, modelIds.value, pickCount.value)
    } catch (error) {
      if (seq !== requestSeq) return
      failed.value = true
      failureText.value = failureMessage(error)
    } finally {
      if (seq === requestSeq) loading.value = false
    }
  }

  /**
   * 换样本期数并重算。点在当前期数上时不重复请求。
   */
  function selectWindow(size: number) {
    if (size === windowSize.value) return
    windowSize.value = size
    void reload()
  }

  /** 用当前期数再拉一次开奖 */
  function refresh() {
    void reload()
  }

  /**
   * 换每档定位的组数并重算。
   * 组数变多只是多列出一些号码，不改变各位数字的概率。
   */
  function selectPickCount(count: number) {
    if (count === pickCount.value) return
    pickCount.value = count
    clearReplay()
    if (!cachedDraws || cachedDraws.length === 0) return
    forecast.value = buildPlwForecast(cachedDraws, modelIds.value, count)
  }

  /**
   * 勾选或取消一个模型。
   * 最后一个不能取消。选一个就只按它算；选多个则各位概率取平均。
   */
  function toggleModel(modelId: ForecastModelId) {
    const current = modelIds.value
    if (current.includes(modelId)) {
      if (current.length === 1) return
      setModels(current.filter((item) => item !== modelId))
      return
    }
    setModels([...current, modelId])
  }

  /** 列表里的模型一起算，作为混合模型 */
  function selectAllModels() {
    setModels(FORECAST_MODEL_LIST.map((model) => model.id))
  }

  /** 回到出现频率，其它模型都不参与 */
  function selectFrequencyOnly() {
    setModels(['frequency'])
  }

  /** 只留画规，打开连线图 */
  function selectChartOnly() {
    setModels(['chartRule'])
  }

  /**
   * 反推。periodText 为空时从最新一期往前做 span 期；有期号则只藏那一期。
   * 目标期本身不进入样本。
   */
  async function replay(periodText: string, span: number) {
    const seq = ++replaySeq
    const period = periodText.trim()
    const size = windowSize.value
    replayLoading.value = true
    replayFailed.value = false
    replayFailureText.value = ''
    replayReport.value = null
    try {
      const limit = period ? Number.POSITIVE_INFINITY : size + span
      const draws = await loadDraws(limit, REPLAY_MAX_PAGES, () => seq === replaySeq, (loaded) => {
        if (!period) return false
        const index = loaded.findIndex((draw) => draw.period === period)
        return index >= 0 && loaded.length - index - 1 >= size
      })
      if (draws == null || seq !== replaySeq) return
      if (period && !draws.some((draw) => draw.period === period)) {
        throw new Error(`往前翻了 ${draws.length} 期，没有找到 ${period}`)
      }
      replayReport.value = replayHiddenDraws(draws, modelIds.value, size, period, span, pickCount.value)
    } catch (error) {
      if (seq !== replaySeq) return
      replayReport.value = null
      replayFailed.value = true
      replayFailureText.value = failureMessage(error)
    } finally {
      if (seq === replaySeq) replayLoading.value = false
    }
  }

  /** 换模型后用手头的开奖重算。开奖还没回来时只记下选择 */
  function setModels(ids: readonly ForecastModelId[]) {
    modelIds.value = assertModelIds(ids)
    clearReplay()
    if (!cachedDraws || cachedDraws.length === 0) return
    forecast.value = buildPlwForecast(cachedDraws, modelIds.value, pickCount.value)
  }

  /** 样本或模型变了，旧的反推结果不能继续留在页面上 */
  function clearReplay() {
    replayReport.value = null
    replayFailed.value = false
    replayFailureText.value = ''
  }

  void reload()

  return {
    windowSize: readonly(windowSize),
    windowOptions: PLW_WINDOW_OPTIONS,
    pickCount: readonly(pickCount),
    pickOptions: PLW_PICK_OPTIONS,
    models: FORECAST_MODEL_LIST,
    modelIds: readonly(modelIds),
    replaySpan: REPLAY_SPAN,
    forecast: readonly(forecast),
    loading: readonly(loading),
    failed: readonly(failed),
    failureText: readonly(failureText),
    replayReport: readonly(replayReport),
    replayLoading: readonly(replayLoading),
    replayFailed: readonly(replayFailed),
    replayFailureText: readonly(replayFailureText),
    selectWindow,
    selectPickCount,
    refresh,
    toggleModel,
    selectAllModels,
    selectFrequencyOnly,
    selectChartOnly,
    replay,
  }
}

/**
 * 从最新一期往前凑开奖。
 * 翻页途中如果用户又换了期数，isCurrent 变为 false，立刻停下来。
 * stopEarly 为真时不再翻页，给点名反推用。
 */
async function loadDraws(
  limit: number,
  pageCap: number,
  isCurrent: () => boolean,
  stopEarly?: (draws: readonly PlwDraw[]) => boolean,
): Promise<PlwDraw[] | null> {
  const draws: PlwDraw[] = []
  const seenPeriods = new Set<string>()

  for (let pageIndex = 1; pageIndex <= pageCap && draws.length < limit; pageIndex += 1) {
    const page = await fetchPlwHistory(pageIndex, FORECAST_PAGE_SIZE)
    if (!isCurrent()) return null
    if (page.records.length === 0) break

    let added = 0
    for (const record of page.records) {
      if (record.period && seenPeriods.has(record.period)) continue
      if (record.period) seenPeriods.add(record.period)
      draws.push({
        period: record.period,
        digits: [record.digits[0], record.digits[1], record.digits[2], record.digits[3], record.digits[4]],
      })
      added += 1
      if (draws.length >= limit) break
    }
    if (stopEarly?.(draws)) break
    if (added === 0) break
    if (page.records.length < page.pageSize) break
  }

  return draws
}

/** 把失败原因留在页面上。没有原文时用一句兜底 */
function failureMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message
  return '开奖没有取到，概率没算出来'
}
