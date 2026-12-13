/** 公开排列五历史。浏览器可以直接请求，接口会按页面来源放行 */
const HISTORY_URL = 'https://api.huiniao.top/interface/home/lotteryHistory'

/** 开奖页一页期数。再长的话手机上不好翻 */
export const DRAW_PAGE_SIZE = 40

/** 预测翻页时每页期数 */
export const FORECAST_PAGE_SIZE = 120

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
}

interface HistoryItem {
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

interface HistoryBody {
  code?: number
  info?: string
  data?: {
    data?: {
      list?: HistoryItem[]
      totalCount?: number | string
      totalPage?: number | string
    }
  }
}

/**
 * 拉取一页排列五。pageIndex 从 1 开始，返回顺序是新的在前。
 * 缺号的行整行丢掉，不把残缺号码送进后面的计算。
 */
export async function fetchPlwHistory(pageIndex: number, pageSize: number): Promise<PlwHistoryPage> {
  const url = new URL(HISTORY_URL)
  url.searchParams.set('type', 'plw')
  url.searchParams.set('page', String(pageIndex))
  url.searchParams.set('limit', String(pageSize))

  let response: Response
  try {
    response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20000) })
  } catch {
    throw new Error('开奖接口没有连上')
  }
  if (!response.ok) {
    throw new Error(`开奖接口返回 ${response.status}`)
  }

  let body: HistoryBody
  try {
    body = (await response.json()) as HistoryBody
  } catch {
    throw new Error('开奖接口没有返回数据')
  }
  if (body.code !== 1) {
    throw new Error(body.info || '开奖接口没有返回数据')
  }

  const page = body.data?.data
  const list = page?.list
  if (!Array.isArray(list)) {
    throw new Error('开奖数据是空的')
  }

  const records: PlwRecord[] = []
  for (const item of list) {
    const record = toRecord(item)
    if (record) records.push(record)
  }

  const totalCount = readCount(page?.totalCount)
  return {
    pageIndex,
    pageSize,
    totalCount,
    totalPage: resolveTotalPage(totalCount, pageSize, readCount(page?.totalPage)),
    records,
  }
}

/**
 * 拉取最近 targetCount 期排列五开奖（按页合并去重，返回新的在前）。
 */
export async function fetchRecentPlwHistory(targetCount = 240): Promise<PlwRecord[]> {
  const pageSize = FORECAST_PAGE_SIZE
  const pagesNeeded = Math.max(1, Math.ceil(targetCount / pageSize))
  const seen = new Set<string>()
  const merged: PlwRecord[] = []

  for (let page = 1; page <= pagesNeeded; page += 1) {
    const res = await fetchPlwHistory(page, pageSize)
    for (const item of res.records) {
      const key = item.period || `${item.day}-${item.digits.join('')}`
      if (seen.has(key)) continue
      seen.add(key)
      merged.push(item)
      if (merged.length >= targetCount) return merged
    }
    if (page >= res.totalPage || res.records.length === 0) break
  }

  return merged
}

/** 把接口里的一条收成五个 0–9。缺任何一位就丢掉整条 */
function toRecord(item: HistoryItem): PlwRecord | null {
  const digits: number[] = []
  for (const key of NUMBER_KEYS) {
    const digit = readDigit(item[key])
    if (digit == null) return null
    digits.push(digit)
  }
  return {
    period: readText(item.code),
    day: readText(item.day),
    digits: [digits[0], digits[1], digits[2], digits[3], digits[4]],
    openTime: readText(item.open_time),
    nextOpenTime: readText(item.next_open_time),
    nextPeriod: readText(item.next_code),
  }
}

/** 读取一个 0–9。空值、小数、大于 9 的数都丢掉；「06」按 6 收下 */
function readDigit(raw: string | number | undefined): number | null {
  if (raw == null) return null
  const text = String(raw).trim()
  if (!/^\d+$/.test(text)) return null
  const value = Number(text)
  if (!Number.isInteger(value) || value < 0 || value > 9) return null
  return value
}

/** 期号、日期这类字段统一收成文本。没有就给空串 */
function readText(raw: string | number | undefined): string {
  if (raw == null) return ''
  return String(raw).trim()
}

/** 页计数有时是数字，有时是数字字符串 */
function readCount(raw: number | string | undefined): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, Math.trunc(raw))
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) return Number(raw.trim())
  return 0
}

/** 对方没给总页数时，用总条数和每页条数自己算 */
function resolveTotalPage(totalCount: number, pageSize: number, reported: number): number {
  if (reported > 0) return reported
  if (totalCount <= 0 || pageSize <= 0) return 1
  return Math.ceil(totalCount / pageSize)
}
