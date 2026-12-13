<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import { useSimLedger } from '@/composables/useSimLedger'
import {
  defaultPrizeForUnit,
  PLAY_PRESETS,
  type BetPlayType,
} from '@/utils/betSimulator'

const emit = defineEmits<{
  (e: 'go-sim'): void
}>()

const {
  records,
  latestRecord,
  loading,
  errorText,
  topK,
  nextPrediction,
  setTopK,
  refresh,
} = useLotteryData()

const { addTicket } = useSimLedger(() => records.value)

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const
const POS_META = [
  { index: 0, name: '万位', sub: '第1位' },
  { index: 1, name: '千位', sub: '第2位' },
  { index: 2, name: '百位', sub: '第3位' },
  { index: 3, name: '十位', sub: '第4位' },
] as const

type BoardPlay = 'four_duplex' | 'three_duplex' | 'pos_dan'

const playType = ref<BoardPlay>('four_duplex')
const unitPrice = ref<number>(2)
const selected = ref<[number[], number[], number[], number[]]>([[], [], [], []])
const hasUserEdited = ref(false)
const toastText = ref('')
const showToastLink = ref(false)

/** 当系统预测首次算出或切换胆码个数时，自动把系统推荐填进选号盘 */
watch(
  () => [nextPrediction.value?.targetPeriod, topK.value] as const,
  () => {
    if (!nextPrediction.value) return
    if (!hasUserEdited.value) {
      applySystemPicks()
    }
  },
  { immediate: true },
)

function showToast(msg: string, withLink = false) {
  toastText.value = msg
  showToastLink.value = withLink
  window.setTimeout(() => {
    if (toastText.value === msg) {
      toastText.value = ''
      showToastLink.value = false
    }
  }, 3200)
}

function applySystemPicks() {
  if (!nextPrediction.value) return
  const d = nextPrediction.value.final.duplex
  selected.value = [
    [...d[0]].sort((a, b) => a - b),
    [...d[1]].sort((a, b) => a - b),
    [...d[2]].sort((a, b) => a - b),
    [...d[3]].sort((a, b) => a - b),
  ]
  hasUserEdited.value = false
}

function chooseTopK(k: number) {
  setTopK(k)
  hasUserEdited.value = false
  if (nextPrediction.value) {
    // watch 会同步填入
  }
}

function isRecommended(posIdx: number, digit: number): boolean {
  if (!nextPrediction.value) return false
  return nextPrediction.value.final.duplex[posIdx].includes(digit)
}

function isPicked(posIdx: number, digit: number): boolean {
  return selected.value[posIdx].includes(digit)
}

function toggleDigit(posIdx: number, digit: number) {
  hasUserEdited.value = true
  const next = selected.value.map((arr) => [...arr]) as [number[], number[], number[], number[]]
  const list = next[posIdx]
  const i = list.indexOf(digit)
  if (i >= 0) list.splice(i, 1)
  else {
    list.push(digit)
    list.sort((a, b) => a - b)
  }
  selected.value = next
}

function quickSelect(posIdx: number, mode: 'all' | 'big' | 'small' | 'odd' | 'even' | 'clear') {
  hasUserEdited.value = true
  const next = selected.value.map((arr) => [...arr]) as [number[], number[], number[], number[]]
  if (mode === 'all') next[posIdx] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
  else if (mode === 'big') next[posIdx] = [5, 6, 7, 8, 9]
  else if (mode === 'small') next[posIdx] = [0, 1, 2, 3, 4]
  else if (mode === 'odd') next[posIdx] = [1, 3, 5, 7, 9]
  else if (mode === 'even') next[posIdx] = [0, 2, 4, 6, 8]
  else next[posIdx] = []
  selected.value = next
}

function clearAll() {
  hasUserEdited.value = true
  selected.value = [[], [], [], []]
}

/** 点击第一步某个前三位精选，直接填入万千百位 */
function fillStage1Combo(digits: readonly [number, number, number]) {
  hasUserEdited.value = true
  const next = selected.value.map((arr) => [...arr]) as [number[], number[], number[], number[]]
  next[0] = [digits[0]]
  next[1] = [digits[1]]
  next[2] = [digits[2]]
  selected.value = next
  showToast(`已将前三位 ${digits.join('')} 填入选号盘`)
}

/** 当前选号盘计算出的注数 */
const currentBets = computed(() => {
  const s = selected.value
  if (playType.value === 'four_duplex') {
    return s[0].length * s[1].length * s[2].length * s[3].length
  }
  if (playType.value === 'three_duplex') {
    return s[0].length * s[1].length * s[2].length
  }
  return s[0].length + s[1].length + s[2].length + s[3].length
})

const currentCost = computed(() => Number((currentBets.value * unitPrice.value).toFixed(2)))
const currentPrize = computed(() => defaultPrizeForUnit(playType.value, unitPrice.value))

function submitBoardSimBet() {
  if (!nextPrediction.value) return
  if (currentBets.value <= 0) {
    showToast('请先在选号盘选择号码（前四复式需四位都至少选1个号）')
    return
  }
  const posCopy = selected.value.map((a) => [...a]) as [number[], number[], number[], number[]]
  if (playType.value === 'three_duplex') {
    posCopy[3] = []
  }
  addTicket({
    targetPeriod: nextPrediction.value.targetPeriod,
    playType: playType.value,
    positions: posCopy,
    bets: currentBets.value,
    unitPrice: unitPrice.value,
    prizePerBet: currentPrize.value,
    note: `${PLAY_PRESETS[playType.value].shortName} · ${hasUserEdited.value ? '手动选号' : `系统${topK.value}码推荐`}`,
  })
  showToast(`已记录第 ${nextPrediction.value.targetPeriod} 期模拟打码（${currentBets.value}注 / ¥${currentCost.value}）`, true)
}

/** 一键模拟打系统精选直选 Top 10 */
function submitDirectTop10() {
  if (!nextPrediction.value) return
  const codes = nextPrediction.value.final.directCombos.map((c) => c.code)
  const prize = defaultPrizeForUnit('four_direct', unitPrice.value)
  addTicket({
    targetPeriod: nextPrediction.value.targetPeriod,
    playType: 'four_direct' as BetPlayType,
    directCodes: codes,
    bets: codes.length,
    unitPrice: unitPrice.value,
    prizePerBet: prize,
    note: `系统精选直选 Top ${codes.length}`,
  })
  showToast(`已记录第 ${nextPrediction.value.targetPeriod} 期精选直选 ${codes.length} 注（¥${codes.length * unitPrice.value}）`, true)
}

async function copySelected() {
  if (!nextPrediction.value) return
  const s = selected.value
  const lines =
    playType.value === 'three_duplex'
      ? `第${nextPrediction.value.targetPeriod}期 前三位(排三)\n万:${s[0].join('')} 千:${s[1].join('')} 百:${s[2].join('')} (${currentBets.value}注)`
      : `第${nextPrediction.value.targetPeriod}期 ${PLAY_PRESETS[playType.value].shortName}\n万:${s[0].join('')} 千:${s[1].join('')} 百:${s[2].join('')} 十:${s[3].join('')} (${currentBets.value}注)`
  try {
    await navigator.clipboard.writeText(lines)
    showToast('已复制当前选号方案')
  } catch {
    showToast('浏览器不支持自动复制')
  }
}

async function copyDirectTop10() {
  if (!nextPrediction.value) return
  const codes = nextPrediction.value.final.directCombos.map((c) => c.code).join('  ')
  try {
    await navigator.clipboard.writeText(`第${nextPrediction.value.targetPeriod}期 前四位精选直选\n${codes}`)
    showToast('已复制前四位精选直选 Top 10')
  } catch {
    showToast('浏览器不支持自动复制')
  }
}

function formatNextTime(raw: string | undefined): string {
  if (!raw) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(raw)
  if (!m) return raw
  return `${Number(m[2])}/${Number(m[3])} ${m[4]}:${m[5]}`
}
</script>

<template>
  <div class="page-scroll">
    <div class="page-inner">
      <!-- 1. 顶部开奖与期号条 -->
      <section class="card top-strip">
        <div class="draw-block">
          <div class="strip-label">上期开奖（第 {{ latestRecord?.period ?? '—' }} 期）</div>
          <div v-if="latestRecord" class="open-balls">
            <span v-for="(d, idx) in latestRecord.digits.slice(0, 4)" :key="idx" class="open-ball">
              {{ d }}
            </span>
            <span class="open-ball is-fifth" title="第五位（个位不参与预测）">{{ latestRecord.digits[4] }}</span>
            <span class="fifth-note">仅看前4位</span>
          </div>
          <div v-else class="muted">加载中…</div>
        </div>

        <div class="next-block">
          <div class="strip-label">当前预测期号</div>
          <div class="next-row">
            <strong class="next-period mono">第 {{ nextPrediction?.targetPeriod ?? '—' }} 期</strong>
            <span v-if="latestRecord?.nextOpenTime" class="next-time">
              开奖 {{ formatNextTime(latestRecord.nextOpenTime) }}
            </span>
            <button type="button" class="chip-btn" :disabled="loading" @click="refresh">
              {{ loading ? '刷新中…' : '刷新开奖' }}
            </button>
          </div>
        </div>
      </section>

      <div v-if="errorText" class="error-bar">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <div v-if="loading && !nextPrediction" class="loading-box">正在拉取历史开奖并推算号码…</div>

      <template v-if="nextPrediction">
        <!-- 2. 常规风格：互动选号打码盘 -->
        <section class="card bet-card">
          <div class="bet-header">
            <div class="play-tabs">
              <button
                type="button"
                class="play-tab"
                :class="{ 'is-on': playType === 'four_duplex' }"
                @click="playType = 'four_duplex'"
              >
                前四复式
              </button>
              <button
                type="button"
                class="play-tab"
                :class="{ 'is-on': playType === 'three_duplex' }"
                @click="playType = 'three_duplex'"
              >
                前三复式（排三）
              </button>
              <button
                type="button"
                class="play-tab"
                :class="{ 'is-on': playType === 'pos_dan' }"
                @click="playType = 'pos_dan'"
              >
                定位胆
              </button>
            </div>

            <div class="auto-fill-bar">
              <span class="muted small">一键填入系统推荐：</span>
              <button
                v-for="k in [3, 4, 5]"
                :key="k"
                type="button"
                class="chip-btn mini-chip"
                :class="{ 'is-on': !hasUserEdited && topK === k }"
                @click="chooseTopK(k)"
              >
                {{ k }}码
              </button>
              <button type="button" class="chip-btn mini-chip" @click="clearAll">全清</button>
            </div>
          </div>

          <div class="play-tip">
            <span>{{ PLAY_PRESETS[playType].desc }}</span>
            <span class="rec-legend"><i class="rec-dot" />角标「荐」为系统两步推算的推荐号</span>
          </div>

          <!-- 万 / 千 / 百 / 十 选号行 -->
          <div class="board-rows">
            <div
              v-for="pos in POS_META"
              :key="pos.index"
              class="board-row"
              :class="{ 'is-disabled': playType === 'three_duplex' && pos.index === 3 }"
            >
              <div class="pos-col">
                <strong>{{ pos.name }}</strong>
                <small>{{ pos.index === 3 ? '第二步定' : '排三' }}</small>
              </div>

              <div class="balls-col">
                <button
                  v-for="d in DIGITS"
                  :key="d"
                  type="button"
                  class="pick-ball"
                  :class="{
                    'is-picked': isPicked(pos.index, d),
                    'is-fourth-ball': pos.index === 3,
                    'is-rec': isRecommended(pos.index, d),
                  }"
                  :disabled="playType === 'three_duplex' && pos.index === 3"
                  @click="toggleDigit(pos.index, d)"
                >
                  {{ d }}
                  <span v-if="isRecommended(pos.index, d)" class="rec-badge">荐</span>
                </button>
              </div>

              <div class="quick-col">
                <button
                  v-for="q in [
                    { id: 'all', lbl: '全' },
                    { id: 'big', lbl: '大' },
                    { id: 'small', lbl: '小' },
                    { id: 'odd', lbl: '奇' },
                    { id: 'even', lbl: '偶' },
                    { id: 'clear', lbl: '清' },
                  ] as const"
                  :key="q.id"
                  type="button"
                  class="q-btn"
                  :disabled="playType === 'three_duplex' && pos.index === 3"
                  @click="quickSelect(pos.index, q.id)"
                >
                  {{ q.lbl }}
                </button>
              </div>
            </div>
          </div>

          <!-- 底部模拟打码结算条 -->
          <div class="checkout-bar">
            <div class="checkout-stats">
              <div class="stat-item">
                <span class="muted">已选注数</span>
                <strong class="mono accent">{{ currentBets }} 注</strong>
              </div>

              <div class="stat-item">
                <span class="muted">单注金额</span>
                <div class="unit-pills">
                  <button
                    v-for="u in [1, 2, 5, 10]"
                    :key="u"
                    type="button"
                    class="unit-btn"
                    :class="{ 'is-on': unitPrice === u }"
                    @click="unitPrice = u"
                  >
                    {{ u }}元
                  </button>
                </div>
              </div>

              <div class="stat-item">
                <span class="muted">模拟投入</span>
                <strong class="mono">¥{{ currentCost }}</strong>
              </div>

              <div class="stat-item">
                <span class="muted">单注奖金</span>
                <strong class="mono green">¥{{ currentPrize }}</strong>
              </div>
            </div>

            <div class="checkout-actions">
              <button type="button" class="chip-btn" @click="copySelected">复制号码</button>
              <button type="button" class="primary-btn" @click="submitBoardSimBet">
                模拟打码下单
              </button>
            </div>
          </div>

          <div v-if="toastText" class="toast-bar">
            <span>{{ toastText }}</span>
            <button v-if="showToastLink" type="button" class="link-btn" @click="emit('go-sim')">
              去查看模拟盈亏 →
            </button>
          </div>
        </section>

        <!-- 3. 两步推算直白说明：先排三 -> 再定第四位 -> 精选直选Top10 -->
        <section class="two-col">
          <!-- 第一步：先定前三位（排列三） -->
          <div class="card">
            <div class="step-head">
              <span class="step-tag is-gold">第一步</span>
              <h3>先推前三位（排列三）</h3>
              <span class="muted small">点击组合可直接填入上方选号盘</span>
            </div>

            <div class="summary-line">
              <span>万位荐 <strong class="gold mono">{{ nextPrediction.final.duplex[0].join(' ') }}</strong></span>
              <span>千位荐 <strong class="gold mono">{{ nextPrediction.final.duplex[1].join(' ') }}</strong></span>
              <span>百位荐 <strong class="gold mono">{{ nextPrediction.final.duplex[2].join(' ') }}</strong></span>
            </div>

            <div class="s1-grid">
              <button
                v-for="(c, idx) in nextPrediction.stage1.topCombos"
                :key="c.code"
                type="button"
                class="s1-pill"
                :class="{ 'is-hot': idx < 3 }"
                @click="fillStage1Combo(c.digits)"
              >
                <strong class="mono gold">{{ c.digits.join(' ') }}</strong>
                <small>和{{ c.sum }} 跨{{ c.span }}</small>
              </button>
            </div>
          </div>

          <!-- 第二步：再定第四位 & 前四位精选直选 Top 10 -->
          <div class="card">
            <div class="step-head">
              <span class="step-tag is-cyan">第二步</span>
              <h3>再定第四位 → 精选直选 Top 10</h3>
              <div class="step-actions">
                <button type="button" class="chip-btn mini-chip" @click="copyDirectTop10">复制10注</button>
                <button type="button" class="chip-btn mini-chip is-on" @click="submitDirectTop10">
                  一键模拟打这10注
                </button>
              </div>
            </div>

            <div class="summary-line">
              <span>
                第四位（十位）重点推荐：
                <strong class="cyan mono">{{ nextPrediction.stage2.picks.join('  ') }}</strong>
              </span>
              <span class="muted small">金色=前三位，蓝色=第四位</span>
            </div>

            <div class="direct-grid">
              <div
                v-for="(c, idx) in nextPrediction.final.directCombos"
                :key="c.code"
                class="direct-chip"
                :class="{ 'is-top': idx < 3 }"
              >
                <span class="rank mono">#{{ idx + 1 }}</span>
                <span class="code mono">
                  <em class="gold">{{ c.stage1Code }}</em><em class="cyan">{{ c.fourthDigit }}</em>
                </span>
                <span class="muted small">和{{ c.sum4 }}</span>
              </div>
            </div>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<style scoped>
.page-scroll {
  height: 100%;
  overflow-y: auto;
  padding: 14px;
}

.page-inner {
  max-width: 1120px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-bottom: 24px;
}

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 16px;
}

.top-strip {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  background: linear-gradient(135deg, var(--surface) 0%, #1a2232 100%);
}

.strip-label {
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 6px;
}

.open-balls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.open-ball {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 17px;
  font-weight: 700;
  background: linear-gradient(180deg, #f5b935 0%, #d98200 100%);
  color: #111;
}

.open-ball.is-fifth {
  background: var(--inset);
  color: var(--text-muted);
  border: 1px dashed var(--border);
  opacity: 0.55;
}

.fifth-note {
  font-size: 11px;
  color: var(--text-muted);
}

.next-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.next-period {
  font-size: 18px;
  color: var(--accent);
}

.next-time {
  font-size: 12px;
  color: var(--text-secondary);
}

.bet-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-subtle);
}

.play-tabs {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.play-tab {
  padding: 7px 14px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
  background: var(--bg);
  border: 1px solid var(--border);
  color: var(--text-secondary);
}

.play-tab.is-on {
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  border-color: var(--accent);
  color: var(--accent);
}

.auto-fill-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.mini-chip {
  min-height: 30px;
  padding: 4px 10px;
  font-size: 12px;
}

.play-tip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 10px 0 12px;
  font-size: 12px;
  color: var(--text-secondary);
}

.rec-legend {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text-muted);
}

.rec-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--danger);
  display: inline-block;
}

.board-rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.board-row {
  display: grid;
  grid-template-columns: 64px 1fr auto;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--bg);
  border: 1px solid var(--border-subtle);
}

.board-row.is-disabled {
  opacity: 0.35;
}

.pos-col {
  display: flex;
  flex-direction: column;
}

.pos-col strong {
  font-size: 14px;
}

.pos-col small {
  font-size: 10px;
  color: var(--text-muted);
}

.balls-col {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.pick-ball {
  position: relative;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  font-family: var(--font-mono);
  font-size: 16px;
  font-weight: 700;
  background: var(--surface-raised);
  border: 1px solid var(--border);
  color: var(--text);
  transition: transform 0.08s ease;
}

.pick-ball:hover:not(:disabled) {
  border-color: var(--accent);
  transform: translateY(-1px);
}

.pick-ball.is-picked {
  background: linear-gradient(180deg, #f5b935 0%, #d98200 100%);
  border-color: #f5b935;
  color: #111;
}

.pick-ball.is-picked.is-fourth-ball {
  background: linear-gradient(180deg, #58a6ff 0%, #1f6feb 100%);
  border-color: #58a6ff;
  color: #fff;
}

.rec-badge {
  position: absolute;
  top: -5px;
  right: -5px;
  font-size: 9px;
  line-height: 1;
  padding: 2px 3px;
  border-radius: 4px;
  background: #f85149;
  color: #fff;
  font-weight: 700;
}

.quick-col {
  display: flex;
  gap: 4px;
}

.q-btn {
  width: 28px;
  height: 28px;
  border-radius: 4px;
  font-size: 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--text-secondary);
}

.q-btn:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.checkout-bar {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.checkout-stats {
  display: flex;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
}

.stat-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}

.unit-pills {
  display: inline-flex;
  gap: 4px;
}

.unit-btn {
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 12px;
  background: var(--bg);
  border: 1px solid var(--border);
  color: var(--text-secondary);
}

.unit-btn.is-on {
  border-color: var(--accent);
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
}

.checkout-actions {
  display: flex;
  gap: 8px;
}

.primary-btn {
  padding: 8px 18px;
  border-radius: 6px;
  font-size: 14px;
  font-weight: 700;
  background: linear-gradient(180deg, #f5b935 0%, #d98200 100%);
  color: #111;
}

.primary-btn:hover {
  filter: brightness(1.06);
}

.toast-bar {
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--success) 14%, var(--bg));
  border: 1px solid color-mix(in srgb, var(--success) 45%, transparent);
  color: var(--text);
  font-size: 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.link-btn {
  color: var(--accent);
  font-weight: 600;
  text-decoration: underline;
}

.two-col {
  display: grid;
  grid-template-columns: 1fr 1.25fr;
  gap: 14px;
}

.step-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.step-head h3 {
  margin: 0;
  font-size: 15px;
}

.step-actions {
  margin-left: auto;
  display: flex;
  gap: 6px;
}

.step-tag {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 4px;
}

.step-tag.is-gold {
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--accent);
}

.step-tag.is-cyan {
  background: color-mix(in srgb, var(--info) 18%, transparent);
  color: var(--info);
}

.summary-line {
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
  font-size: 13px;
  margin-bottom: 12px;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--bg);
}

.s1-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}

.s1-pill {
  padding: 10px 8px;
  border-radius: 8px;
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.s1-pill:hover {
  border-color: var(--accent);
}

.s1-pill.is-hot {
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
}

.s1-pill strong {
  font-size: 17px;
}

.s1-pill small {
  font-size: 11px;
  color: var(--text-muted);
}

.direct-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.direct-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--bg);
  border: 1px solid var(--border-subtle);
}

.direct-chip.is-top {
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
}

.rank {
  font-size: 11px;
  color: var(--text-muted);
}

.code {
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.14em;
}

.code em {
  font-style: normal;
}

.error-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid var(--danger);
  background: color-mix(in srgb, var(--danger) 12%, transparent);
}

.loading-box {
  padding: 36px;
  text-align: center;
  color: var(--text-muted);
}

.mono {
  font-family: var(--font-mono);
}
.muted {
  color: var(--text-muted);
}
.small {
  font-size: 11px;
}
.accent,
.gold {
  color: var(--accent);
}
.cyan {
  color: var(--info);
}
.green {
  color: var(--success);
}

@media (max-width: 900px) {
  .board-row {
    grid-template-columns: 52px 1fr;
  }
  .quick-col {
    grid-column: 1 / -1;
  }
  .two-col {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .page-scroll {
    padding: 10px;
  }
  .pick-ball {
    width: 34px;
    height: 34px;
    font-size: 15px;
  }
  .s1-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
