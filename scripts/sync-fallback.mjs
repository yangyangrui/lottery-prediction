/**
 * 从中国体彩网官方接口（备用 huiniao 接口）同步最近 320 期排列五开奖数据到 public/plw-history-snapshot.json
 * 供前端在用户开启特殊代理/防火墙拦截外部接口时作为同源静态兜底数据源。
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT_FILE = path.resolve(__dirname, '../public/plw-history-snapshot.json')

function addOneDay(dayStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayStr)
  if (!m) return ''
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1))
  const y = dt.getUTCFullYear()
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  return `${y}-${mo}-${d}`
}

function computeNextPeriod(period, day) {
  if (!/^\d{5}$/.test(period)) {
    return /^\d+$/.test(period) ? String(Number(period) + 1) : ''
  }
  if (day.endsWith('-12-31')) {
    const yy = (Number(period.slice(0, 2)) + 1) % 100
    return `${String(yy).padStart(2, '0')}001`
  }
  return String(Number(period) + 1).padStart(period.length, '0')
}

async function fetchFromSporttery(targetCount = 320) {
  const pageSize = 100
  const pages = Math.ceil(targetCount / pageSize)
  const merged = []
  const seen = new Set()
  const ts = Math.floor(Date.now() / 60000)

  for (let pageNo = 1; pageNo <= pages; pageNo += 1) {
    const url = `https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry?gameNo=350133&provinceId=0&pageSize=${pageSize}&isVerify=1&pageNo=${pageNo}&_t=${ts}`
    const res = await fetch(url, { signal: AbortSignal.timeout(12000) })
    if (!res.ok) throw new Error(`sporttery HTTP ${res.status}`)
    const json = await res.json()
    const list = json?.value?.list
    if (!Array.isArray(list) || list.length === 0) break

    for (const item of list) {
      const period = String(item.lotteryDrawNum ?? '').trim()
      const day = String(item.lotteryDrawTime ?? '').trim()
      const parts = String(item.lotteryDrawResult ?? '')
        .trim()
        .split(/\s+/)
        .map((x) => Number(x))
      if (!period || parts.length !== 5 || parts.some((d) => !Number.isInteger(d) || d < 0 || d > 9)) continue
      if (seen.has(period)) continue
      seen.add(period)
      const nextDay = addOneDay(day)
      merged.push({
        period,
        day,
        digits: parts,
        openTime: day ? `${day} 21:25:00` : '',
        nextOpenTime: nextDay ? `${nextDay} 21:25:00` : '',
        nextPeriod: computeNextPeriod(period, day),
      })
      if (merged.length >= targetCount) return merged
    }
  }
  return merged
}

async function fetchFromHuiniao(targetCount = 320) {
  const pageSize = 100
  const pages = Math.ceil(targetCount / pageSize)
  const merged = []
  const seen = new Set()
  const ts = Math.floor(Date.now() / 60000)

  for (let page = 1; page <= pages; page += 1) {
    const url = `https://api.huiniao.top/interface/home/lotteryHistory?type=plw&page=${page}&limit=${pageSize}&_t=${ts}`
    const res = await fetch(url, { signal: AbortSignal.timeout(12000) })
    if (!res.ok) throw new Error(`huiniao HTTP ${res.status}`)
    const body = await res.json()
    const list = body?.data?.data?.list
    if (!Array.isArray(list) || list.length === 0) break
    for (const item of list) {
      const digits = ['one', 'two', 'three', 'four', 'five'].map((k) => Number(item[k]))
      if (digits.some((d) => !Number.isInteger(d) || d < 0 || d > 9)) continue
      const period = String(item.code ?? '').trim()
      if (!period || seen.has(period)) continue
      seen.add(period)
      merged.push({
        period,
        day: String(item.day ?? '').trim(),
        digits,
        openTime: String(item.open_time ?? '').trim(),
        nextOpenTime: String(item.next_open_time ?? '').trim(),
        nextPeriod: String(item.next_code ?? '').trim(),
      })
      if (merged.length >= targetCount) return merged
    }
  }
  return merged
}

async function main() {
  const [spRes, hnRes] = await Promise.allSettled([fetchFromSporttery(320), fetchFromHuiniao(320)])
  const spList = spRes.status === 'fulfilled' ? spRes.value : []
  const hnList = hnRes.status === 'fulfilled' ? hnRes.value : []

  let chosen = spList
  let source = 'sporttery'
  if (hnList.length > 0 && (spList.length === 0 || (hnList[0]?.period ?? '') > (spList[0]?.period ?? ''))) {
    chosen = hnList
    source = 'huiniao'
  }
  if (chosen.length < 50) {
    throw new Error(`Insufficient records fetched (sporttery=${spList.length}, huiniao=${hnList.length})`)
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    source,
    latestPeriod: chosen[0].period,
    totalCount: chosen.length,
    records: chosen,
  }
  await fs.writeFile(OUT_FILE, JSON.stringify(payload), 'utf8')
  console.log(`Synced ${chosen.length} records from ${source} (latest: ${chosen[0].period} ${chosen[0].digits.join('')}) -> ${OUT_FILE}`)
}

main().catch((err) => {
  console.error('Sync fallback snapshot failed:', err.message)
  process.exitCode = 1
})
