<script setup lang="ts">
import { computed, ref } from 'vue'

import PlaySetup from '@/components/PlaySetup.vue'
import { useLotteryData } from '@/composables/useLotteryData'
import { useSimLedger } from '@/composables/useSimLedger'
import { ALL_TIERS, FIVE_POSITIONS, TIER_NAMES, type Tier } from '@/utils/fourDigitEngine'

const emit = defineEmits<{ (e: 'go-sim'): void }>()

const {
  records,
  latestRecord,
  loading,
  errorText,
  tiers,
  highLowMode,
  posZones,
  allowedHighCounts,
  unitPrice,
  odds,
  highLowReview,
  nextDetails,
  nextPrediction,
  cyclePosZone,
  applyPatternToZones,
  toggleAllowedHighCount,
  setUnitPrice,
  refresh,
} = useLotteryData()
const { addTicket } = useSimLedger(() => records.value)

const copySep = ref<'space' | 'newline'>('space')
const toast = ref('')

const totalCombos = computed(() => nextPrediction.value?.totalCombos ?? 0)
const cost = computed(() => {
  if (!nextPrediction.value) return 0
  return Number(
    nextPrediction.value.lines.reduce((s, l) => s + (l.mult || 1) * unitPrice.value, 0).toFixed(2),
  )
})
const theoryExpected = computed(() => {
  if (!nextPrediction.value) return 0
  let ret = 0
  for (const t of ALL_TIERS) {
    const multSum = nextPrediction.value.byTier[t].reduce((s, l) => s + (l.mult || 1), 0)
    ret += (multSum / Math.pow(10, t)) * odds.value[t] * unitPrice.value
  }
  return Number((ret - cost.value).toFixed(2))
})

function fmtCode(line: { tier: number; code4: string; code5: string; mult?: number }) {
  const base = line.tier === 5 ? line.code5 : line.code4
  return `${base} x${line.mult || 1}`
}

const copyText = computed(() => {
  if (!nextPrediction.value) return ''
  const sep = copySep.value === 'space' ? ' ' : '\n'
  return nextPrediction.value.lines.map(fmtCode).join(sep)
})

function isHighPick(pos: number, d: number) {
  return nextPrediction.value?.highPicks[pos].includes(d) ?? false
}

function isLowPick(pos: number, d: number) {
  return nextPrediction.value?.lowPicks[pos].includes(d) ?? false
}

function maxProb(pos: number) {
  return Math.max(...(nextDetails.value?.[pos].probs ?? [0.1]))
}

function flash(msg: string) {
  toast.value = msg
  window.setTimeout(() => {
    if (toast.value === msg) toast.value = ''
  }, 3500)
}

async function copyCodes(onlyTier?: Tier) {
  if (!nextPrediction.value) return
  const sep = copySep.value === 'space' ? ' ' : '\n'
  const list = onlyTier ? nextPrediction.value.byTier[onlyTier] : nextPrediction.value.lines
  try {
    await navigator.clipboard.writeText(list.map(fmtCode).join(sep))
    flash(`已复制 ${onlyTier ? TIER_NAMES[onlyTier] : '全部'} ${list.length} 注`)
  } catch {
    flash('浏览器不支持自动复制，请手动复制下方文本框')
  }
}

function record() {
  const p = nextPrediction.value
  if (!p || p.lines.length === 0) return
  addTicket({
    targetPeriod: p.targetPeriod,
    summaryLabel: p.summaryLabel,
    lines: p.lines,
    unitPrice: unitPrice.value,
    odds: odds.value,
  })
  flash(`已记入第 ${p.targetPeriod} 期模拟单（${p.totalCombos} 注，¥${cost.value}）`)
}

function money(v: number, sign = false) {
  const abs = Math.abs(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  if (sign && v > 0) return `+¥${abs}`
  return v < 0 ? `-¥${abs}` : `¥${abs}`
}
</script>

<template>
  <div class="page-scroll">
    <div class="page-inner">
      <section class="card top-strip">
        <div>
          <div class="muted small">上期开奖（第 {{ latestRecord?.period ?? '—' }} 期）</div>
          <div v-if="latestRecord" class="open-balls">
            <span v-for="(d, i) in latestRecord.digits.slice(0, 4)" :key="i" class="open-ball">{{ d }}</span>
            <span class="open-ball" :class="{ 'is-fifth': !tiers[5].enabled }">{{ latestRecord.digits[4] }}</span>
            <span class="next-tag">下期 <b class="mono accent">{{ nextPrediction?.targetPeriod ?? '—' }}</b></span>
          </div>
        </div>
        <button type="button" class="chip-btn" :disabled="loading" @click="refresh">
          {{ loading ? '刷新中…' : '刷新开奖' }}
        </button>
      </section>

      <div v-if="errorText" class="error-bar">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <section class="card">
        <h3 class="h3">混合打法设置（每期动态切换定位 + 组合池内抽样）</h3>
        <PlaySetup />
        <div class="row-inline">
          <span class="muted small">单注金额</span>
          <div class="seg">
            <button
              v-for="u in [1, 2, 5]"
              :key="u"
              type="button"
              class="seg-btn"
              :class="{ 'is-on': unitPrice === u }"
              @click="setUnitPrice(u)"
            >
              {{ u }}元
            </button>
          </div>
        </div>

        <div v-if="nextPrediction" class="summary">
          <div><span>本期混合注数</span><b class="mono">{{ totalCombos }} 注</b></div>
          <div><span>本期投入</span><b class="mono">{{ money(cost) }}</b></div>
          <div><span>本期动态主攻位</span><b class="gold small-b">{{ nextPrediction.focusSummary }}</b></div>
          <div>
            <span>每期理论期望</span>
            <b class="mono" :class="theoryExpected >= 0 ? 'green' : 'red'">{{ money(theoryExpected, true) }}</b>
          </div>
        </div>
      </section>

      <div v-if="loading && !nextPrediction" class="loading-box">正在计算各位核心池并生成混合方案…</div>

      <template v-if="nextPrediction && nextDetails">
        <!-- 上期高低概率复盘对照 + 近30期高低配比统计 -->
        <section v-if="highLowReview" class="card review-card">
          <div class="rev-head">
            <div>
              <h3 class="h3 mb-0">
                上期（第 {{ highLowReview.prevPeriod }} 期）高低概率复盘对照
                <span class="rev-ratio-pill mono">前四位：{{ highLowReview.prevRatio4 }}</span>
              </h3>
              <p class="muted small mt-2">
                对比上期开奖号在「开奖前」的算法概率排名（1~5名为高概率区，6~10名为低概率区），下方同步展示近 {{ highLowReview.samplePeriods }} 期前四位真实高低配比。
              </p>
            </div>
          </div>

          <div class="rev-pos-grid">
            <div v-for="item in highLowReview.positions" :key="item.label" class="rev-pos-box">
              <div class="rp-top">
                <b>{{ item.label }}位</b>
                <span class="rp-ball mono">{{ item.actualDigit }}</span>
              </div>
              <div class="rp-rank mono" :class="item.rank <= 5 ? 'gold' : 'cyan'">
                开奖前排第 {{ item.rank }} 名 · {{ item.rank <= 5 ? '高概率' : '低概率' }}
              </div>
              <div class="rp-stat muted">
                近{{ item.recentTotal }}期高区出 {{ item.recentHighHits }} 次 ({{ Math.round((item.recentHighHits / Math.max(1, item.recentTotal)) * 100) }}%)
              </div>
            </div>
          </div>

          <div class="hl-visual-grid">
            <!-- 左：近 60 期前四位高低配比柱状占比（可直接点击勾选/取消过滤） -->
            <div class="hl-box">
              <div class="hl-box-head">
                <b>近 {{ highLowReview.samplePeriods }} 期前四位高低配比分布</b>
                <span class="muted small">点击配比卡片可直接加入/移出筛选</span>
              </div>
              <div class="ratio-bars">
                <button
                  v-for="r in highLowReview.ratioDist4"
                  :key="r.label"
                  type="button"
                  class="rb-row"
                  :class="{ 'is-selected': highLowMode === 'balanced_hl' && allowedHighCounts.includes(r.highCount) }"
                  @click="toggleAllowedHighCount(r.highCount)"
                >
                  <span class="rb-lbl mono">{{ r.label }}</span>
                  <div class="rb-track">
                    <div class="rb-fill" :style="{ width: `${Math.min(100, r.rate * 220)}%` }" />
                  </div>
                  <span class="rb-val mono">
                    <b>{{ r.count }}期</b> ({{ Math.round(r.rate * 100) }}%) · 漏{{ r.currentOmit }}
                  </span>
                </button>
              </div>
            </div>

            <!-- 右：16 种具体位置高低形态二阶推荐 Top 6（点击直接套用到万千百十） -->
            <div class="hl-box">
              <div class="hl-box-head">
                <b>16 种高低位置形态 · 二阶预测 Top 6</b>
                <span class="muted small">点击某形态可直接套用到万千百十</span>
              </div>
              <div class="pat16-grid mono">
                <button
                  v-for="(p, idx) in highLowReview.topPatterns16"
                  :key="p.key"
                  type="button"
                  class="pat16-card"
                  :class="{ 'is-top': idx < 2 }"
                  @click="applyPatternToZones(p.key)"
                >
                  <div class="p16-top">
                    <span class="p16-chars">
                      <em v-for="(ch, ci) in p.label.split('')" :key="ci" :class="ch === '高' ? 'gold' : 'cyan'">{{ ch }}</em>
                    </span>
                    <span class="p16-score">{{ p.score }}分</span>
                  </div>
                  <div class="p16-meta muted">
                    出{{ p.count }}次 · 漏{{ p.currentOmit }}期
                  </div>
                </button>
              </div>
            </div>
          </div>

          <!-- 近 15 期万/千/百/十 高低走势可视化矩阵 -->
          <div class="matrix-box">
            <div class="hl-box-head">
              <b>近 15 期万 / 千 / 百 / 十 高低概率走势图</b>
              <span class="muted small">金格 = 落在高概率区(1~5名) · 蓝格 = 落在低概率区(6~10名)</span>
            </div>
            <div class="hl-matrix-scroll">
              <table class="hl-matrix mono">
                <thead>
                  <tr>
                    <th>位\\期</th>
                    <th v-for="col in highLowReview.recentMatrix" :key="col.period">{{ col.shortPeriod }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(posName, pIdx) in ['万', '千', '百', '十']" :key="posName">
                    <th>{{ posName }}</th>
                    <td
                      v-for="col in highLowReview.recentMatrix"
                      :key="col.period + posName"
                      :class="col.flags[pIdx] ? 'cell-high' : 'cell-low'"
                    >
                      {{ col.flags[pIdx] ? '高' : '低' }}
                    </td>
                  </tr>
                  <tr class="ratio-sum-row">
                    <th>比</th>
                    <td v-for="col in highLowReview.recentMatrix" :key="'r' + col.period">
                      {{ col.highCount }}:{{ 4 - col.highCount }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- 5 个位置核心号分布（区分金色=高概率入选，蓝色=低概率搭配入选） -->
        <section class="pos-grid">
          <div
            v-for="(det, pos) in nextDetails"
            :key="det.label"
            class="card pos-card"
            :class="{ 'is-off': pos === 4 && !tiers[5].enabled }"
          >
            <div class="pos-head">
              <div class="pos-title-wrap">
                <b>{{ FIVE_POSITIONS[pos] }}位</b>
                <button
                  type="button"
                  class="mini-zone-btn"
                  :class="`is-${posZones[pos]}`"
                  title="点击切换该位：自动 / 用高 / 用低"
                  @click="cyclePosZone(pos)"
                >
                  {{ posZones[pos] === 'high' ? '用高' : posZones[pos] === 'low' ? '用低' : '自动' }}
                </button>
              </div>
              <div class="pick-tags mono">
                <span v-if="nextPrediction.highPicks[pos].length > 0" class="gold">
                  高 {{ nextPrediction.highPicks[pos].join('') }}
                </span>
                <span v-if="nextPrediction.lowPicks[pos].length > 0" class="cyan">
                  低 {{ nextPrediction.lowPicks[pos].join('') }}
                </span>
              </div>
            </div>
            <div class="bars">
              <div v-for="d in 10" :key="d - 1" class="bar-col">
                <span class="pct mono">{{ Math.round(det.probs[d - 1] * 100) }}</span>
                <div class="track">
                  <div
                    class="fill"
                    :class="{
                      'is-pick-high': isHighPick(pos, d - 1),
                      'is-pick-low': isLowPick(pos, d - 1),
                    }"
                    :style="{ height: `${(det.probs[d - 1] / maxProb(pos)) * 100}%` }"
                  />
                </div>
                <span
                  class="digit mono"
                  :class="{
                    'is-pick-high': isHighPick(pos, d - 1),
                    'is-pick-low': isLowPick(pos, d - 1),
                  }"
                >
                  {{ d - 1 }}
                </span>
              </div>
            </div>
          </div>
        </section>

        <!-- 按 2/3/4/5 字定分档展示当期混合号码 -->
        <section class="card">
          <div class="combo-head">
            <div>
              <h3 class="h3">第 {{ nextPrediction.targetPeriod }} 期混合打码单 · {{ nextPrediction.summaryLabel }}</h3>
            </div>
            <div class="actions">
              <div class="seg">
                <button type="button" class="seg-btn" :class="{ 'is-on': copySep === 'space' }" @click="copySep = 'space'">空格</button>
                <button type="button" class="seg-btn" :class="{ 'is-on': copySep === 'newline' }" @click="copySep = 'newline'">换行</button>
              </div>
              <button type="button" class="chip-btn" @click="copyCodes()">复制全部</button>
              <button type="button" class="primary-btn" @click="record">记入模拟单</button>
            </div>
          </div>

          <div v-if="toast" class="toast-bar">
            <span>{{ toast }}</span>
            <button type="button" class="link-btn" @click="emit('go-sim')">去看 7 天盈亏 →</button>
          </div>

          <div v-for="t in ALL_TIERS" :key="t" class="tier-block">
            <template v-if="nextPrediction.byTier[t].length > 0">
              <div class="tier-head">
                <span class="tier-pill" :class="`is-t${t}`">
                  {{ TIER_NAMES[t] }} · {{ nextPrediction.byTier[t].length }} 注 × {{ tiers[t].mult }}倍（单注中 ¥{{ (odds[t] * unitPrice * tiers[t].mult).toLocaleString() }}）
                </span>
                <button type="button" class="mini-copy" @click="copyCodes(t)">仅复制{{ TIER_NAMES[t] }}</button>
              </div>
              <div class="code-grid">
                <div v-for="l in nextPrediction.byTier[t]" :key="l.code5" class="code-chip mono" :class="`is-t${t}`">
                  <strong>{{ fmtCode(l) }}</strong>
                  <small>{{ l.posLabel }}</small>
                </div>
              </div>
            </template>
          </div>

          <textarea readonly class="fast-textarea mono" rows="3" :value="copyText" />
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
.h3 {
  margin: 0 0 12px;
  font-size: 15px;
}
.top-strip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.open-balls {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 6px;
  flex-wrap: wrap;
}
.open-ball {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 16px;
  font-weight: 700;
  background: linear-gradient(180deg, #f5b935 0%, #d98200 100%);
  color: #111;
}
.open-ball.is-fifth {
  background: var(--inset);
  color: var(--text-muted);
  border: 1px dashed var(--border);
  opacity: 0.45;
}
.next-tag {
  margin-left: 6px;
  font-size: 13px;
  color: var(--text-secondary);
}
.row-inline {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}
.row-inline .small {
  min-width: 112px;
}
.seg {
  display: inline-flex;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 2px;
}
.seg-btn {
  padding: 5px 10px;
  font-size: 12px;
  border-radius: 4px;
  color: var(--text-secondary);
}
.seg-btn.is-on {
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--accent);
  font-weight: 700;
}
.summary {
  margin-top: 14px;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.summary > div {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.summary span {
  font-size: 11px;
  color: var(--text-muted);
}
.summary b {
  font-size: 15px;
}
.small-b {
  font-size: 12px !important;
}
.pos-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
.pos-card {
  padding: 12px;
}
.pos-card.is-off {
  opacity: 0.4;
}
.pos-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}
.pos-title-wrap {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.mini-zone-btn {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text-muted);
}
.mini-zone-btn.is-high {
  border-color: var(--accent);
  color: var(--accent);
}
.mini-zone-btn.is-low {
  border-color: var(--info);
  color: var(--info);
}
.bars {
  display: grid;
  grid-template-columns: repeat(10, minmax(0, 1fr));
  gap: 3px;
  height: 118px;
  align-items: end;
}
.bar-col {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}
.pct {
  font-size: 9px;
  color: var(--text-muted);
}
.track {
  flex: 1;
  width: 100%;
  background: var(--inset);
  border-radius: 3px;
  display: flex;
  align-items: flex-end;
  overflow: hidden;
}
.fill {
  width: 100%;
  background: #30363d;
  border-radius: 3px 3px 0 0;
}
.fill.is-pick-high {
  background: var(--accent);
}
.fill.is-pick-low {
  background: var(--info);
}
.digit {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-secondary);
}
.digit.is-pick-high {
  color: var(--accent);
}
.digit.is-pick-low {
  color: var(--info);
}
.pick-tags {
  display: inline-flex;
  gap: 6px;
  font-size: 11px;
  font-weight: 700;
}
.cyan {
  color: var(--info);
}
.mb-0 {
  margin-bottom: 0;
}
.mt-2 {
  margin: 4px 0 0;
}
.rev-ratio-pill {
  margin-left: 8px;
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--info) 16%, transparent);
  color: var(--info);
}
.rev-pos-grid {
  margin-top: 12px;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
.rev-pos-box {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.rp-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
}
.rp-ball {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  background: var(--accent);
  color: #111;
}
.rp-rank {
  font-size: 12px;
  font-weight: 700;
}
.rp-stat {
  font-size: 11px;
}
.hl-visual-grid {
  margin-top: 12px;
  display: grid;
  grid-template-columns: 1.1fr 1fr;
  gap: 10px;
}
.hl-box,
.matrix-box {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 10px 12px;
}
.matrix-box {
  margin-top: 10px;
}
.hl-box-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 12px;
  margin-bottom: 8px;
}
.ratio-bars {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.rb-row {
  width: 100%;
  display: grid;
  grid-template-columns: 52px 1fr 116px;
  align-items: center;
  gap: 8px;
  padding: 5px 8px;
  border-radius: 6px;
  border: 1px solid var(--border-subtle);
  background: var(--surface);
  text-align: left;
}
.rb-row.is-selected {
  border-color: color-mix(in srgb, var(--info) 60%, transparent);
  background: color-mix(in srgb, var(--info) 10%, var(--surface));
}
.rb-lbl {
  font-size: 12px;
  font-weight: 700;
}
.rb-track {
  height: 8px;
  border-radius: 99px;
  background: var(--inset);
  overflow: hidden;
}
.rb-fill {
  height: 100%;
  border-radius: 99px;
  background: linear-gradient(90deg, var(--accent), var(--info));
}
.rb-val {
  font-size: 11px;
  color: var(--text-secondary);
  text-align: right;
  white-space: nowrap;
}
.pat16-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.pat16-card {
  padding: 7px 9px;
  border-radius: 6px;
  background: var(--surface);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 4px;
  text-align: left;
}
.pat16-card:hover {
  border-color: var(--info);
}
.pat16-card.is-top {
  border-color: color-mix(in srgb, var(--accent) 50%, transparent);
}
.p16-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.p16-chars em {
  font-style: normal;
  font-weight: 700;
  font-size: 13px;
  margin-right: 2px;
}
.p16-score {
  font-size: 11px;
  color: var(--success);
  font-weight: 700;
}
.p16-meta {
  font-size: 10px;
}
.hl-matrix-scroll {
  overflow-x: auto;
}
.hl-matrix {
  width: 100%;
  border-collapse: separate;
  border-spacing: 3px;
  font-size: 11px;
  min-width: 480px;
}
.hl-matrix th {
  color: var(--text-muted);
  font-weight: 600;
  padding: 4px 2px;
  text-align: center;
}
.hl-matrix td {
  text-align: center;
  padding: 4px 2px;
  border-radius: 4px;
  font-weight: 700;
}
.cell-high {
  background: color-mix(in srgb, var(--accent) 20%, transparent);
  color: var(--accent);
}
.cell-low {
  background: color-mix(in srgb, var(--info) 18%, transparent);
  color: var(--info);
}
.ratio-sum-row td {
  color: var(--text-secondary);
  font-weight: 500;
  font-size: 10px;
}
.combo-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.combo-head .h3 {
  margin: 0;
}
.actions {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.primary-btn {
  padding: 7px 14px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 700;
  background: linear-gradient(180deg, #f5b935 0%, #d98200 100%);
  color: #111;
}
.toast-bar {
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--success) 14%, var(--bg));
  border: 1px solid color-mix(in srgb, var(--success) 45%, transparent);
  font-size: 12px;
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
.link-btn {
  color: var(--accent);
  font-weight: 700;
  text-decoration: underline;
  font-size: 12px;
}
.tier-block {
  margin-top: 12px;
}
.tier-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}
.tier-pill {
  font-size: 12px;
  font-weight: 700;
  padding: 3px 9px;
  border-radius: 4px;
}
.tier-pill.is-t2 {
  background: color-mix(in srgb, var(--success) 16%, transparent);
  color: var(--success);
}
.tier-pill.is-t3 {
  background: color-mix(in srgb, var(--accent) 16%, transparent);
  color: var(--accent);
}
.tier-pill.is-t4 {
  background: color-mix(in srgb, var(--info) 16%, transparent);
  color: var(--info);
}
.tier-pill.is-t5 {
  background: rgba(188, 140, 255, 0.16);
  color: #bc8cff;
}
.mini-copy {
  font-size: 11px;
  color: var(--text-secondary);
  text-decoration: underline;
}
.code-grid {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 6px;
}
.code-chip {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  padding: 6px 4px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.code-chip strong {
  font-size: 14px;
  letter-spacing: 0.08em;
}
.code-chip small {
  font-size: 10px;
  color: var(--text-muted);
}
.code-chip.is-t2 strong {
  color: var(--success);
}
.code-chip.is-t3 strong {
  color: var(--accent);
}
.code-chip.is-t4 strong {
  color: var(--info);
}
.code-chip.is-t5 strong {
  color: #bc8cff;
}
.fast-textarea {
  margin-top: 12px;
  width: 100%;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  color: var(--text);
  padding: 8px 10px;
  font-size: 12px;
  resize: vertical;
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
  font-size: 12px;
}
.accent,
.gold {
  color: var(--accent);
}
.green {
  color: var(--success);
}
.red {
  color: var(--danger);
}
@media (max-width: 900px) {
  .pos-grid,
  .rev-pos-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .hl-visual-grid {
    grid-template-columns: 1fr;
  }
  .summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .code-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
</style>
