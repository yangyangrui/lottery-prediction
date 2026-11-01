<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'

import { useDrawPage } from '@/composables/useDrawPage'
import type { PlwRecord } from '@/api/history'

/** 开奖列，从左到右 */
const POSITIONS = ['万', '千', '百', '十', '个'] as const

/** 每 4 期画一条重分隔线 */
const GROUP_SIZE = 4

/** 最新一期下面留出的空白期数 */
const BLANK_PERIODS = 5

/** 周一到周日的短标签 */
const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'] as const

interface SheetLine {
  key: string
  period: string
  date: string
  sum: string
  numbers: string[]
  blank: boolean
  /** 这一期是一组 4 期的末尾，行底用更重的分隔线 */
  groupEnd: boolean
}

const listRef = ref<HTMLElement | null>(null)

const {
  pageIndex,
  records,
  totalPages,
  totalCount,
  latest,
  loading,
  failed,
  failureText,
  goPage,
  refresh,
} = useDrawPage()

const hasPrev = computed(() => pageIndex.value > 1)
const hasNext = computed(() => pageIndex.value < totalPages.value)

/**
 * 旧的在上，最新一期在最下。
 * 只有第一页才在最新一期后面接空白行，更早的页没有「下一期」。
 */
const lines = computed(() => {
  const source = [...records.value].reverse()
  const real = source.map((record, index) => toRealLine(record, index, source.length))
  if (pageIndex.value !== 1) return real
  return real.concat(blankLines(source.at(-1) ?? null))
})

/** 开奖日显示成「10/29 四」。对不上时原样留下 */
function drawDateLabel(raw: string): string {
  const matched = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw)
  if (!matched) return raw
  const year = Number(matched[1])
  const month = Number(matched[2])
  const day = Number(matched[3])
  const date = new Date(year, month - 1, day)
  if (Number.isNaN(date.getTime())) return raw
  return `${month}/${day} ${WEEKDAY_LABELS[date.getDay()]}`
}

/** 下一期开奖时间收成「10/30 21:25」。没有时间就退回日期 */
function nextWhen(record: PlwRecord): string {
  const matched = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(record.nextOpenTime)
  if (matched) return `${Number(matched[2])}/${Number(matched[3])} ${matched[4]}:${matched[5]}`
  return drawDateLabel(record.day)
}

/** 前四位相加。个位不进合数 */
function positionSum(digits: readonly number[]): number {
  return digits[0] + digits[1] + digits[2] + digits[3]
}

/** 期号加 offset。不是纯数字时留空，避免把日期加成错期号 */
function nextPeriod(period: string, offset: number): string {
  if (!/^\d+$/.test(period)) return ''
  return String(BigInt(period) + BigInt(offset))
}

/**
 * 真实开奖转成一行。
 * 分隔从最新一期往上数，每满 4 期画一条重线。
 */
function toRealLine(record: PlwRecord, index: number, total: number): SheetLine {
  const distanceFromLatest = total - 1 - index
  return {
    key: record.period || `row-${index}`,
    period: record.period || '—',
    date: drawDateLabel(record.day),
    sum: String(positionSum(record.digits)),
    numbers: record.digits.map((digit) => String(digit)),
    blank: false,
    groupEnd: distanceFromLatest > 0 && distanceFromLatest % GROUP_SIZE === 0,
  }
}

/** 最新一期之后的留白。期号能递增就接着写，号码格用问号 */
function blankLines(last: PlwRecord | null): SheetLine[] {
  const blanks: SheetLine[] = []
  for (let offset = 1; offset <= BLANK_PERIODS; offset += 1) {
    const period = last ? nextPeriod(last.period, offset) : ''
    blanks.push({
      key: `blank-${offset}`,
      period: offset === 1 && last?.nextPeriod ? last.nextPeriod : period,
      date: '',
      sum: '—',
      numbers: ['?', '?', '?', '?', '?'],
      blank: true,
      groupEnd: false,
    })
  }
  return blanks
}

/** 滚到最底，让最新一期和下面的留白一起露出来 */
async function scrollToLatest() {
  await nextTick()
  const list = listRef.value
  if (!list) return
  list.scrollTop = list.scrollHeight
}

watch(lines, () => {
  void scrollToLatest()
})

onMounted(() => {
  void scrollToLatest()
})
</script>

<template>
  <div class="draw-page">
    <header v-if="latest" class="latest">
      <div class="latest-main">
        <span class="latest-period">{{ latest.period }}</span>
        <span class="latest-balls">
          <i v-for="(digit, index) in latest.digits" :key="`${latest.period}-${index}`">{{ digit }}</i>
        </span>
      </div>
      <p class="latest-next">下一期 {{ latest.nextPeriod || '—' }} · {{ nextWhen(latest) }}</p>
    </header>

    <p v-if="failed && records.length > 0" class="warn">
      {{ failureText }}
      <button type="button" class="chip-btn" @click="refresh">重试</button>
    </p>

    <div v-if="loading && records.length === 0" class="state-text">正在取开奖…</div>
    <div v-else-if="failed && records.length === 0" class="state-text">
      <span>{{ failureText || '开奖没有取到' }}</span>
      <button type="button" class="chip-btn" @click="refresh">重试</button>
    </div>
    <div v-else-if="records.length === 0" class="state-text">暂无开奖记录</div>

    <template v-else>
      <div class="sheet-head">
        <span>期号</span>
        <span>合</span>
        <span v-for="label in POSITIONS" :key="label">{{ label }}</span>
      </div>
      <div ref="listRef" class="sheet-scroll">
        <div
          v-for="line in lines"
          :key="line.key"
          class="sheet-row"
          :class="{ 'is-blank': line.blank, 'is-group-end': line.groupEnd }"
        >
          <span class="cell-issue">
            <span class="issue-no">{{ line.period }}</span>
            <span v-if="line.date" class="issue-date">{{ line.date }}</span>
          </span>
          <span class="cell-sum">{{ line.sum }}</span>
          <span v-for="(value, index) in line.numbers" :key="`${line.key}-${index}`" class="cell-digit">
            {{ value }}
          </span>
        </div>
      </div>
    </template>

    <footer class="pager">
      <span class="page-info">第 {{ pageIndex }} / {{ totalPages }} 页 · {{ totalCount }} 期</span>
      <button type="button" class="chip-btn" :disabled="loading" @click="refresh">
        {{ loading ? '刷新中' : '刷新' }}
      </button>
      <button type="button" class="chip-btn" :disabled="!hasPrev || loading" @click="goPage(pageIndex - 1)">
        上一页
      </button>
      <button type="button" class="chip-btn" :disabled="!hasNext || loading" @click="goPage(pageIndex + 1)">
        下一页
      </button>
    </footer>
  </div>
</template>

<style scoped>
.draw-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--bg);
}

.latest {
  flex-shrink: 0;
  padding: 10px 12px 8px;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--surface);
}

.latest-main {
  display: flex;
  align-items: center;
  gap: 10px;
}

.latest-period {
  font-family: var(--font-mono);
  font-size: 13px;
  color: var(--text-muted);
}

.latest-balls {
  display: flex;
  gap: 6px;
}

.latest-balls i {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--inset);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 15px;
  font-style: normal;
  font-weight: 600;
}

.latest-next,
.warn,
.page-info {
  margin: 4px 0 0;
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--text-muted);
}

.warn {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 8px 12px;
  color: var(--accent);
}

.state-text {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--text-faint);
  font-size: 13px;
}

.sheet-head,
.sheet-row {
  display: grid;
  grid-template-columns: minmax(84px, 1.3fr) 32px repeat(5, minmax(0, 1fr));
  align-items: center;
  text-align: center;
}

.sheet-head {
  flex-shrink: 0;
  height: 34px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
}

.sheet-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.sheet-row {
  min-height: 42px;
  border-bottom: 1px solid var(--border-subtle);
}

.sheet-row.is-group-end {
  border-bottom: 2px solid var(--accent);
}

.sheet-row.is-blank {
  background: var(--surface);
}

.sheet-row.is-blank .cell-digit,
.sheet-row.is-blank .cell-sum,
.sheet-row.is-blank .issue-no {
  color: var(--text-faint);
}

.cell-issue {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  padding: 4px 8px;
  text-align: left;
}

.issue-no {
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
}

.issue-date {
  color: var(--text-muted);
  font-size: 11px;
}

.cell-sum {
  font-family: var(--font-mono);
  font-size: 14px;
  font-weight: 600;
  color: var(--accent);
}

.cell-digit {
  font-family: var(--font-mono);
  font-size: 18px;
  font-weight: 600;
}

.pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  padding: 8px 12px;
  border-top: 1px solid var(--border-subtle);
  background: var(--surface);
}

.page-info {
  flex: 1 1 140px;
  margin: 0;
}

.chip-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
</style>
