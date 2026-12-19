/**
 * 排列五多源高可用开奖数据层：
 * 1. 主源：中国体彩网官方网关 (webapi.sporttery.cn, Access-Control-Allow-Origin: *)
 * 2. 备源：公开彩票历史接口 (api.huiniao.top)
 *    注：均采用无自定义头的简单 GET + 时间戳参数，避免 Ctrl+F5 硬刷新触发非白名单 CORS 预检失败。
 * 3. 本地持久化缓存 (localStorage) + 同源静态快照兜底 (public/plw-history-snapshot.json)：
 *    即便用户开启全局海外代理拦截国内彩票接口或处于离线环境，同源快照仍 100% 可达。
 */

const SPORTTERY_URL = 'https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry'
const HUINIAO_URL = 'https://api.huiniao.top/interface/home/lotteryHistory'
const PERSIST_KEY = 'plw_history_persistent_v1'
const PERSIST_MAX = 360

/** 开奖页一页期数 */
export const DRAW_PAGE_SIZE = 40

/** 批量拉取每页期数（体彩官方接口单页上限为 100） */
export const FORECAST_PAGE_SIZE = 100

export type PlwDataSource = 'sporttery' | 'huiniao' | 'cache' | 'snapshot'

const NUMBER_KEYS = ['one', 'two', 'three', 'four', 'five'] as const

/** 一条排列五。digits 顺序是万、千、百、十、个 */
export interface PlwRecord {
  period: string
  /** 开奖日，一般是 YYYY-MM-DD */
  day: string
  digits: readonly [number, number, number, number, number]
  openTime: string
  nextOpenTime: string
  nextPeriod: string
}

/** 一页历史，新的在前 */
export interface PlwHistoryPage {
  pageIndex: number
  pageSize: number
  totalCount: number
  totalPage: number
  records: PlwRecord[]
  source?: PlwDataSource
}

interface HuiniaoItem {
  code?: string | number
  day?: string
  one?: string | number
  two?: string | number
  three?: string | number
  four?: string | number
  five?: string | number
  open_time?: string
  next_open_time?: string
  next_code?: string | number
}

interface HuiniaoBody {
  code?: number
  info?: string
  data?: {
    data?: {
      list?: HuiniaoItem[]
      totalCount?: number | string
      totalPage?: number | string
    }
  }
}

interface SportteryItem {
  lotteryDrawNum?: string | number
  lotteryDrawResult?: string
  lotteryDrawTime?: string
}

interface SportteryBody {
  success?: boolean
  errorCode?: string | number
  value?: {
    list?: SportteryItem[]
    total?: number | string
    pages?: number | string
  }
}

interface SnapshotBody {
  updatedAt?: string
  source?: string
  records?: PlwRecord[]
}

let preferredLiveSource: 'sporttery' | 'huiniao' = 'sporttery'

function addOneDay(dayStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayStr)
  if (!m) return ''
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1))
  const y = dt.getUTCFullYear()
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  return `${y}-${mo}-${d}`
}

function computeNextPeriod(period: string, day: string): string {
  if (!/^\d{5}$/.test(period)) {
    return /^\d+$/.test(period) ? String(Number(period) + 1) : ''
  }
  if (day.endsWith('-12-31')) {
    const yy = (Number(period.slice(0, 2)) + 1) % 100
    return `${String(yy).padStart(2, '0')}001`
  }
  return String(Number(period) + 1).padStart(period.length, '0')
}

function isValidRecord(r: unknown): r is PlwRecord {
  if (!r || typeof r !== 'object') return false
  const obj = r as Partial<PlwRecord>
  if (typeof obj.period !== 'string' || !obj.period) return false
  if (!Array.isArray(obj.digits) || obj.digits.length !== 5) return false
  return obj.digits.every((d) => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 9)
}

/** 按期号降序合并多份记录并去重 */
export function mergeRecordsNewestFirst(primary: PlwRecord[], secondary: PlwRecord[], maxCount = PERSIST_MAX): PlwRecord[] {
  const byKey = new Map<string, PlwRecord>()
  for (const item of [...primary, ...secondary]) {
    if (!isValidRecord(item)) continue
    const key = item.period || `${item.day}-${item.digits.join('')}`
    if (!byKey.has(key)) {
      byKey.set(key, item)
    }
  }
  const merged = [...byKey.values()].sort((a, b) => b.period.localeCompare(a.period, 'en', { numeric: true }))
  return merged.slice(0, maxCount)
}

/** 读取本地 localStorage 持久化的历史记录 */
export function readPersistentRecords(): PlwRecord[] {
  try {
    const raw = localStorage.getItem(PERSIST_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as { records?: unknown[] }
    if (!Array.isArray(parsed?.records)) return []
    return parsed.records.filter(isValidRecord)
  } catch {
    return []
  }
}

/** 写入本地 localStorage 持久化缓存 */
export function writePersistentRecords(list: PlwRecord[]) {
  if (list.length === 0) return
  try {
    const merged = mergeRecordsNewestFirst(list, readPersistentRecords(), PERSIST_MAX)
    localStorage.setItem(PERSIST_KEY, JSON.stringify({ ts: Date.now(), records: merged }))
  } catch {
    // ignore quota errors
  }
}

/** 拉取同源静态快照（部署在 GitHub Pages 同一域名下，不受第三方跨域或海外代理拦截影响） */
async function fetchStaticSnapshot(): Promise<PlwRecord[]> {
  try {
    const base = import.meta.env.BASE_URL || '/'
    const normalizedBase = base.endsWith('/') ? base : `${base}/`
    const url = `${normalizedBase}plw-history-snapshot.json?_t=${Math.floor(Date.now() / 300000)}`
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!res.ok) return []
    const body = (await res.json()) as SnapshotBody
    if (!Array.isArray(body?.records)) return []
    return body.records.filter(isValidRecord)
  } catch {
    return []
  }
}

/** 数据源 1：中国体彩网官方排列五历史接口 */
async function fetchFromSporttery(pageIndex: number, pageSize: number, bust: number): Promise<PlwHistoryPage> {
  const safeSize = Math.max(1, Math.min(100, pageSize))
  const url = new URL(SPORTTERY_URL)
  url.searchParams.set('gameNo', '350133')
  url.searchParams.set('provinceId', '0')
  url.searchParams.set('pageSize', String(safeSize))
  url.searchParams.set('isVerify', '1')
  url.searchParams.set('pageNo', String(pageIndex))
  url.searchParams.set('_t', String(bust))

  const response = await fetch(url, { signal: AbortSignal.timeout(7500) })
  if (!response.ok) {
    throw new Error(`体彩接口返回 ${response.status}`)
  }
  const body = (await response.json()) as SportteryBody
  const list = body?.value?.list
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('体彩接口数据为空')
  }

  const records: PlwRecord[] = []
  for (const item of list) {
    const record = toSportteryRecord(item)
    if (record) records.push(record)
  }
  if (records.length === 0) {
    throw new Error('体彩接口未解析到有效号码')
  }

  const totalCount = readCount(body.value?.total)
  return {
    pageIndex,
    pageSize: safeSize,
    totalCount,
    totalPage: resolveTotalPage(totalCount, safeSize, readCount(body.value?.pages)),
    records,
    source: 'sporttery',
  }
}

/** 数据源 2：备用公开开奖接口 (huiniao) */
async function fetchFromHuiniao(pageIndex: number, pageSize: number, bust: number): Promise<PlwHistoryPage> {
  const url = new URL(HUINIAO_URL)
  url.searchParams.set('type', 'plw')
  url.searchParams.set('page', String(pageIndex))
  url.searchParams.set('limit', String(pageSize))
  url.searchParams.set('_t', String(bust))

  const response = await fetch(url, { signal: AbortSignal.timeout(7500) })
  if (!response.ok) {
    throw new Error(`备用接口返回 ${response.status}`)
  }
  const body = (await response.json()) as HuiniaoBody
  if (body.code !== 1) {
    throw new Error(body.info || '备用接口无数据')
  }
  const page = body.data?.data
  const list = page?.list
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('备用接口列表为空')
  }

  const records: PlwRecord[] = []
  for (const item of list) {
    const record = toHuiniaoRecord(item)
    if (record) records.push(record)
  }
  if (records.length === 0) {
    throw new Error('备用接口未解析到有效号码')
  }

  const totalCount = readCount(page?.totalCount)
  return {
    pageIndex,
    pageSize,
    totalCount,
    totalPage: resolveTotalPage(totalCount, pageSize, readCount(page?.totalPage)),
    records,
    source: 'huiniao',
  }
}

/** 选择期号更新的一页结果 */
function pickFresherPage(a: PlwHistoryPage | null, b: PlwHistoryPage | null): PlwHistoryPage | null {
  if (a && !b) return a
  if (!a && b) return b
  if (!a || !b) return null
  const pa = a.records[0]?.period ?? ''
  const pb = b.records[0]?.period ?? ''
  if (pb.localeCompare(pa, 'en', { numeric: true }) > 0) return b
  return a
}

/**
 * 拉取一页排列五。pageIndex 从 1 开始，返回顺序是新的在前。
 * 双实时源并发择优 + 本地缓存/同源静态快照无缝兜底。
 */
export async function fetchPlwHistory(
  pageIndex: number,
  pageSize: number,
  options?: { force?: boolean },
): Promise<PlwHistoryPage> {
  const bust = options?.force ? Date.now() : Math.floor(Date.now() / 60000)

  if (pageIndex === 1) {
    const [sp, hn] = await Promise.allSettled([
      fetchFromSporttery(1, pageSize, bust),
      fetchFromHuiniao(1, pageSize, bust),
    ])
    const spPage = sp.status === 'fulfilled' ? sp.value : null
    const hnPage = hn.status === 'fulfilled' ? hn.value : null
    const best = pickFresherPage(spPage, hnPage)
    if (best) {
      if (best.source === 'sporttery' || best.source === 'huiniao') {
        preferredLiveSource = best.source
      }
      writePersistentRecords(best.records)
      return best
    }
  } else {
    const firstFn = preferredLiveSource === 'sporttery' ? fetchFromSporttery : fetchFromHuiniao
    const secondFn = preferredLiveSource === 'sporttery' ? fetchFromHuiniao : fetchFromSporttery
    try {
      return await firstFn(pageIndex, pageSize, bust)
    } catch {
      try {
        return await secondFn(pageIndex, pageSize, bust)
      } catch {
        // 继续走下方本地缓存与同源快照兜底
      }
    }
  }

  // 实时外部接口均受限时，回退到本地持久化记录 + 同源静态快照
  const local = readPersistentRecords()
  const snap = await fetchStaticSnapshot()
  const fallbackPool = mergeRecordsNewestFirst(snap, local, PERSIST_MAX)
  if (fallbackPool.length > 0) {
    writePersistentRecords(fallbackPool)
    const start = (pageIndex - 1) * pageSize
    const slice = fallbackPool.slice(start, start + pageSize)
    const totalPage = Math.max(1, Math.ceil(fallbackPool.length / pageSize))
    return {
      pageIndex,
      pageSize,
      totalCount: fallbackPool.length,
      totalPage,
      records: slice,
      source: snap.length > 0 ? 'snapshot' : 'cache',
    }
  }

  throw new Error('开奖接口暂时无法连接，请检查网络或代理设置后重试')
}

export interface RecentHistoryResult {
  records: PlwRecord[]
  source: PlwDataSource
  isFallback: boolean
}

/**
 * 拉取最近 targetCount 期排列五开奖（带数据源元信息与多层容灾）。
 */
export async function fetchRecentPlwHistoryWithMeta(
  targetCount = 300,
  force = false,
): Promise<RecentHistoryResult> {
  const pageSize = FORECAST_PAGE_SIZE
  const pagesNeeded = Math.max(1, Math.ceil(targetCount / pageSize))
  const bust = force ? Date.now() : Math.floor(Date.now() / 60000)

  // 第 1 页并发探测两个实时源，选期号最新且可用的源拉取后续页
  const [sp1, hn1] = await Promise.allSettled([
    fetchFromSporttery(1, pageSize, bust),
    fetchFromHuiniao(1, pageSize, bust),
  ])
  const spPage1 = sp1.status === 'fulfilled' ? sp1.value : null
  const hnPage1 = hn1.status === 'fulfilled' ? hn1.value : null
  const page1 = pickFresherPage(spPage1, hnPage1)

  if (page1) {
    const activeSource: 'sporttery' | 'huiniao' = page1.source === 'huiniao' ? 'huiniao' : 'sporttery'
    preferredLiveSource = activeSource
    const primaryFetcher = activeSource === 'sporttery' ? fetchFromSporttery : fetchFromHuiniao
    const backupFetcher = activeSource === 'sporttery' ? fetchFromHuiniao : fetchFromSporttery

    const seen = new Set<string>()
    const merged: PlwRecord[] = []
    const appendRecords = (list: PlwRecord[]) => {
      for (const item of list) {
        const key = item.period || `${item.day}-${item.digits.join('')}`
        if (seen.has(key)) continue
        seen.add(key)
        merged.push(item)
      }
    }

    appendRecords(page1.records)

    for (let page = 2; page <= pagesNeeded && merged.length < targetCount; page += 1) {
      if (page > page1.totalPage) break
      let nextPage: PlwHistoryPage | null = null
      try {
        nextPage = await primaryFetcher(page, pageSize, bust)
      } catch {
        try {
          nextPage = await backupFetcher(page, pageSize, bust)
        } catch {
          nextPage = null
        }
      }
      if (!nextPage || nextPage.records.length === 0) break
      appendRecords(nextPage.records)
    }

    // 与本地及另一源第1页合并，确保绝不漏期
    const extra = spPage1 && hnPage1 ? [...spPage1.records, ...hnPage1.records] : []
    const finalRecords = mergeRecordsNewestFirst(merged, [...extra, ...readPersistentRecords()], targetCount)
    writePersistentRecords(finalRecords)
    return {
      records: finalRecords,
      source: activeSource,
      isFallback: false,
    }
  }

  // 两个外部接口均不可达（例如开启了特殊全局代理），自动启用同源快照 + 本地缓存
  const [snap, local] = await Promise.all([fetchStaticSnapshot(), Promise.resolve(readPersistentRecords())])
  const fallbackRecords = mergeRecordsNewestFirst(snap, local, targetCount)
  if (fallbackRecords.length > 0) {
    writePersistentRecords(fallbackRecords)
    const src: PlwDataSource =
      snap.length > 0 && (local.length === 0 || (snap[0]?.period ?? '') >= (local[0]?.period ?? ''))
        ? 'snapshot'
        : 'cache'
    return {
      records: fallbackRecords,
      source: src,
      isFallback: true,
    }
  }

  throw new Error('开奖接口与本地快照均未能加载，请刷新页面重试')
}

/**
 * 兼容直接返回记录数组的调用方
 */
export async function fetchRecentPlwHistory(targetCount = 300): Promise<PlwRecord[]> {
  const res = await fetchRecentPlwHistoryWithMeta(targetCount, false)
  return res.records
}

function toSportteryRecord(item: SportteryItem): PlwRecord | null {
  const period = readText(item.lotteryDrawNum)
  const day = readText(item.lotteryDrawTime)
  const rawResult = readText(item.lotteryDrawResult)
  if (!period || !rawResult) return null

  const parts = rawResult.split(/\s+/)
  if (parts.length < 5) return null
  const digits: number[] = []
  for (let i = 0; i < 5; i += 1) {
    const d = readDigit(parts[i])
    if (d == null) return null
    digits.push(d)
  }
  const nextDay = addOneDay(day)
  return {
    period,
    day,
    digits: [digits[0], digits[1], digits[2], digits[3], digits[4]],
    openTime: day ? `${day} 21:25:00` : '',
    nextOpenTime: nextDay ? `${nextDay} 21:25:00` : '',
    nextPeriod: computeNextPeriod(period, day),
  }
}

function toHuiniaoRecord(item: HuiniaoItem): PlwRecord | null {
  const digits: number[] = []
  for (const key of NUMBER_KEYS) {
    const digit = readDigit(item[key])
    if (digit == null) return null
    digits.push(digit)
  }
  const period = readText(item.code)
  const day = readText(item.day)
  return {
    period,
    day,
    digits: [digits[0], digits[1], digits[2], digits[3], digits[4]],
    openTime: readText(item.open_time),
    nextOpenTime: readText(item.next_open_time),
    nextPeriod: readText(item.next_code) || computeNextPeriod(period, day),
  }
}

function readDigit(raw: string | number | undefined): number | null {
  if (raw == null) return null
  const text = String(raw).trim()
  if (!/^\d+$/.test(text)) return null
  const value = Number(text)
  if (!Number.isInteger(value) || value < 0 || value > 9) return null
  return value
}

function readText(raw: string | number | undefined): string {
  if (raw == null) return ''
  return String(raw).trim()
}

function readCount(raw: number | string | undefined): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, Math.trunc(raw))
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) return Number(raw.trim())
  return 0
}

function resolveTotalPage(totalCount: number, pageSize: number, reported: number): number {
  if (reported > 0) return reported
  if (totalCount <= 0 || pageSize <= 0) return 1
  return Math.ceil(totalCount / pageSize)
}
