<script setup lang="ts">
import { computed, ref } from 'vue'

import BigTierScanList from '@/components/BigTierScanList.vue'
import DailyRecommendCard from '@/components/DailyRecommendCard.vue'
import HighLowTrendMatrix from '@/components/HighLowTrendMatrix.vue'
import PlaySetup from '@/components/PlaySetup.vue'
import { useLotteryData } from '@/composables/useLotteryData'
import { useSimLedger } from '@/composables/useSimLedger'
import { ALL_TIERS, TIER_NAMES, type Tier } from '@/utils/fourDigitEngine'

const props = withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false })

const {
  records,
  loading,
  errorText,
  evalWeeks,
  maxAvailableWeeks,
  unitPrice,
  odds,
  bankroll,
  highLowReview,
  nextPrediction,
  nextRandomLines,
  simReport,
  setEvalWeeks,
  setUnitPrice,
  setOdds,
  setBankroll,
  refresh,
} = useLotteryData()

const {
  settledTickets,
  summary: mySummary,
  removeTicket,
  clearTickets,
} = useSimLedger(() => records.value)

const viewMode = ref<'weekly' | 'mine'>('weekly')
const expandedWeek = ref<number | null>(null)
const expandedDayPeriod = ref<string | null>(null)
const showNextCodes = ref(false)
const copyTip = ref('')

const weeksModel = computed({
  get: () => evalWeeks.value,
  set: (v: number) => setEvalWeeks(Number(v) || 1),
})
const unitModel = computed({
  get: () => unitPrice.value,
  set: (v: number) => setUnitPrice(Number(v) || 2),
})
const bankrollModel = computed({
  get: () => bankroll.value,
  set: (v: number) => setBankroll(Number(v) || 2000),
})

function fmtCode(line: { tier: number; code4: string; code5: string; mult?: number }) {
  const base = line.tier === 5 ? line.code5 : line.code4
  return `${base} x${line.mult || 1}`
}

function fmtCodeStr(code5: string) {
  return code5.endsWith('X') ? code5.slice(0, 4) : code5
}

function onOddsChange(t: Tier, event: Event) {
  const val = Number((event.target as HTMLInputElement).value)
  if (val > 0) setOdds(t, val)
}

function toggleWeek(wk: number) {
  expandedWeek.value = expandedWeek.value === wk ? null : wk
}
function toggleDayCodes(period: string) {
  expandedDayPeriod.value = expandedDayPeriod.value === period ? null : period
}
function jumpToBigHit(weekIndex: number, period: string) {
  expandedWeek.value = weekIndex
  expandedDayPeriod.value = period
}
function fmtMatchedLine(line: { tier: Tier; code4: string; code5: string; mult?: number }) {
  const base = line.tier === 5 ? line.code5 : line.code4
  return `${TIER_NAMES[line.tier].slice(0, 1)}:${base}`
}

function formatGroupedCopyText(lines: ReadonlyArray<{ tier: Tier; code4: string; code5: string; mult?: number }>) {
  const rows: string[] = []
  for (const tier of ALL_TIERS) {
    const group = lines.filter((l) => l.tier === tier)
    if (group.length === 0) continue
    const byMult = new Map<number, string[]>()
    for (const line of group) {
      const mult = line.mult || 1
      const code = line.tier === 5 ? line.code5 : line.code4
      const bucket = byMult.get(mult)
      if (bucket) bucket.push(code)
      else byMult.set(mult, [code])
    }
    for (const [mult, codes] of byMult) {
      rows.push(`${TIER_NAMES[tier]} x${mult} ${codes.join(' ')}`)
    }
  }
  return rows.join('\n')
}

async function copyLines(
  lines: ReadonlyArray<{ tier: Tier; code4: string; code5: string; mult?: number }>,
  label: string,
) {
  try {
    await navigator.clipboard.writeText(formatGroupedCopyText(lines))
    copyTip.value = `已复制${label}`
    window.setTimeout(() => {
      if (copyTip.value === `已复制${label}`) copyTip.value = ''
    }, 2000)
  } catch {
    copyTip.value = '浏览器不支持自动复制'
  }
}

const curveGeo = computed(() => {
  const pts = simReport.value?.curve ?? []
  if (pts.length === 0) {
    return { modelPoly: '', randomPoly: '', zeroY: 80, minVal: 0, maxVal: 0, ticks: [] as Array<{ x: number; label: string }> }
  }
  const allVals = [0, ...pts.map((p) => p.model), ...pts.map((p) => p.random)]
  const minVal = Math.min(...allVals)
  const maxVal = Math.max(...allVals)
  const span = Math.max(10, maxVal - minVal)

  const padL = 62
  const padR = 16
  const padT = 16
  const padB = 24
  const width = 680
  const height = 172
  const innerW = width - padL - padR
  const innerH = height - padT - padB

  const toX = (idx: number) => padL + (pts.length === 1 ? innerW / 2 : (idx / (pts.length - 1)) * innerW)
  const toY = (v: number) => padT + ((maxVal - v) / span) * innerH

  return {
    modelPoly: pts.map((p, i) => `${toX(i).toFixed(1)},${toY(p.model).toFixed(1)}`).join(' '),
    randomPoly: pts.map((p, i) => `${toX(i).toFixed(1)},${toY(p.random).toFixed(1)}`).join(' '),
    zeroY: toY(0),
    minVal,
    maxVal,
    ticks: pts
      .map((p, i) => ({ x: toX(i), label: p.period.slice(-3), show: i % 7 === 0 || i === pts.length - 1 }))
      .filter((t) => t.show),
  }
})

function money(v: number, sign = false) {
  const abs = Math.abs(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  if (sign && v > 0) return `+¥${abs}`
  return v < 0 ? `-¥${abs}` : `¥${abs}`
}

function pct(r: number, sign = false) {
  return `${sign && r > 0 ? '+' : ''}${(r * 100).toFixed(1)}%`
}
</script>

<template>
  <div :class="props.embedded ? 'embedded-wrap' : 'page-scroll'">
    <div :class="props.embedded ? 'embedded-inner' : 'page-inner'">
      <section v-if="!props.embedded" class="card head-bar">
        <div>
          <h2>混合打法 · 7天周期平投盈亏（每期动态换位 · 模型 vs 随机对照）</h2>
          <p class="sub-desc">
            支持 2/3/4/5 字定自由混搭，每期动态轮换定位与组合池内抽样，严格按每期都打、平投 1 倍核算真实盈亏。
          </p>
        </div>

        <div class="mode-tabs">
          <button type="button" class="mode-btn" :class="{ 'is-on': viewMode === 'weekly' }" @click="viewMode = 'weekly'">
            7天历史实测
          </button>
          <button type="button" class="mode-btn" :class="{ 'is-on': viewMode === 'mine' }" @click="viewMode = 'mine'">
            我的模拟单 ({{ settledTickets.length }})
          </button>
        </div>
      </section>

      <div v-if="!props.embedded && errorText" class="error-bar">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <template v-if="props.embedded || viewMode === 'weekly'">
        <DailyRecommendCard v-if="!props.embedded" />

        <section class="card param-card">
          <PlaySetup v-if="!props.embedded" />

          <div class="param-row" :class="{ 'border-t': !props.embedded }">
            <div class="p-group">
              <span class="p-lbl">测试周数</span>
              <div class="pill-row">
                <button
                  v-for="w in [1, 3, 8, 12, 20, 30]"
                  :key="w"
                  type="button"
                  class="chip-btn"
                  :class="{ 'is-on': evalWeeks === w }"
                  :disabled="w > maxAvailableWeeks"
                  @click="setEvalWeeks(w)"
                >
                  {{ w }}周
                </button>
              </div>
              <label class="num-field">
                <span>自定义</span>
                <input v-model.number="weeksModel" type="number" min="1" :max="maxAvailableWeeks" class="field-input w-in" />
                <span>周(实测{{ simReport?.totalPeriods ?? evalWeeks * 7 }}期)</span>
              </label>
            </div>

            <label class="num-field">
              <span>单注(元)</span>
              <input v-model.number="unitModel" type="number" min="0.5" step="0.5" class="field-input w-in" />
            </label>
            <label class="num-field">
              <span>虚拟本金(元)</span>
              <input v-model.number="bankrollModel" type="number" min="100" step="500" class="field-input" />
            </label>
          </div>

          <div class="param-row border-t">
            <span class="p-lbl">各档赔率(1:X)</span>
            <label v-for="t in ALL_TIERS" :key="t" class="num-field">
              <span>{{ TIER_NAMES[t] }}</span>
              <input
                type="number"
                min="10"
                class="field-input odds-in"
                :value="odds[t]"
                @input="onOddsChange(t, $event)"
              />
            </label>
          </div>
        </section>

        <!-- 近 15 期万/千/百/十 高低概率走势图（仅独立模式显示，嵌入式已在选号页展示避免重复） -->
        <section v-if="!props.embedded && highLowReview" class="card matrix-card">
          <HighLowTrendMatrix />
        </section>

        <div v-if="loading && !simReport" class="loading-box">正在运行混合打法历史对比…</div>

        <template v-if="simReport">
          <!-- 下期混合号码点击展开 -->
          <section v-if="nextPrediction" class="card next-codes-card">
            <button type="button" class="next-codes-head" @click="showNextCodes = !showNextCodes">
              <div class="nc-left">
                <span class="nc-tag">下期混合单</span>
                <strong class="mono">第 {{ nextPrediction.targetPeriod }} 期 · {{ nextPrediction.summaryLabel }}</strong>
                <small class="muted">（动态主攻：{{ nextPrediction.focusSummary }}）</small>
              </div>
              <span class="nc-toggle">{{ showNextCodes ? '收起号码 ▲' : '点击查看要打的号码 ▼' }}</span>
            </button>

            <div v-if="showNextCodes" class="next-codes-body">
              <div class="nc-toolbar">
                <span class="gold small"><b>① 混合模型（左）</b> · 绿=二字 金=三字 蓝=四字 紫=五字</span>
                <div class="nc-btns">
                  <span v-if="copyTip" class="green small">{{ copyTip }}</span>
                  <button
                    type="button"
                    class="chip-btn is-on"
                    @click="copyLines(nextPrediction.lines, `混合模型 ${nextPrediction.totalCombos} 注`)"
                  >
                    复制混合模型 ({{ nextPrediction.totalCombos }}注)
                  </button>
                </div>
              </div>
              <div class="codes-wrap mono">
                <span v-for="l in nextPrediction.lines" :key="'nm-' + l.code5" class="code-pill" :class="`is-t${l.tier}`">
                  {{ fmtCode(l) }}
                </span>
              </div>

              <div class="nc-toolbar nc-sep">
                <span class="muted small"><b>② 纯随机对照（右）</b> · 同配比同倍数等概率机选</span>
                <button
                  type="button"
                  class="chip-btn"
                  @click="copyLines(nextRandomLines, `纯随机对照 ${nextRandomLines.length} 注`)"
                >
                  复制纯随机对照 ({{ nextRandomLines.length }}注)
                </button>
              </div>
              <div class="codes-wrap mono">
                <span v-for="l in nextRandomLines" :key="'nr-' + l.code5" class="code-pill is-dim">
                  {{ fmtCode(l) }}
                </span>
              </div>
            </div>
          </section>

          <!-- 本金压力测试条 -->
          <section
            class="pressure-bar"
            :class="simReport.model.bustPeriod ? 'is-bust' : simReport.model.net >= 0 ? 'is-ok' : 'is-warn'"
          >
            <div>
              <strong>本金压力测试（初始 ¥{{ simReport.bankroll.toLocaleString() }}）：</strong>
              <template v-if="simReport.model.bustPeriod">
                <span class="red">已在第 {{ simReport.model.bustPeriod }} 期破产！（最低余额 {{ money(simReport.model.minBalance) }}）</span>
              </template>
              <template v-else>
                <span>期末余额 <b class="mono">{{ money(simReport.model.finalBalance) }}</b>（最低余额 {{ money(simReport.model.minBalance) }}）</span>
              </template>
            </div>
            <div class="p-meta mono">
              每期投入 {{ money(simReport.costPerPeriod) }}（{{ simReport.combosPerPeriod }}注）·
              每期理论期望 {{ money(simReport.theoryExpectedPerPeriod, true) }} ·
              模型最长连黑 {{ simReport.model.longestLoseStreak }} 期
            </div>
          </section>

          <!-- 模型 vs 随机 对比 KPI -->
          <section class="compare-grid">
            <div class="card side-card">
              <div class="side-head">
                <span class="dot is-gold" />
                <h3>混合模型 + 动态选位</h3>
                <span class="mono" :class="simReport.model.net >= 0 ? 'green' : 'red'">
                  {{ money(simReport.model.net, true) }} ({{ pct(simReport.model.roi, true) }})
                </span>
              </div>
              <div class="side-stats mono">
                <div><span>有奖期数</span><b>{{ simReport.model.winPeriods }} / {{ simReport.totalPeriods }}</b></div>
                <div><span>盈利周数</span><b>{{ simReport.model.profitableWeeks }} / {{ simReport.totalWeeks }} 周</b></div>
                <div>
                  <span>各档命中注数</span>
                  <b class="small-b">
                    二{{ simReport.model.hitsByTier[2] }} 三{{ simReport.model.hitsByTier[3] }} 四{{ simReport.model.hitsByTier[4] }} 五{{ simReport.model.hitsByTier[5] }}
                  </b>
                </div>
                <div><span>最大回撤</span><b class="red">{{ money(simReport.model.maxDrawdown) }}</b></div>
              </div>
            </div>

            <div class="card side-card">
              <div class="side-head">
                <span class="dot is-gray" />
                <h3>纯随机混合对照（同配比）</h3>
                <span class="mono" :class="simReport.random.net >= 0 ? 'green' : 'red'">
                  {{ money(simReport.random.net, true) }} ({{ pct(simReport.random.roi, true) }})
                </span>
              </div>
              <div class="side-stats mono">
                <div><span>有奖期数</span><b>{{ simReport.random.winPeriods }} / {{ simReport.totalPeriods }}</b></div>
                <div><span>盈利周数</span><b>{{ simReport.random.profitableWeeks }} / {{ simReport.totalWeeks }} 周</b></div>
                <div>
                  <span>各档命中注数</span>
                  <b class="small-b">
                    二{{ simReport.random.hitsByTier[2] }} 三{{ simReport.random.hitsByTier[3] }} 四{{ simReport.random.hitsByTier[4] }} 五{{ simReport.random.hitsByTier[5] }}
                  </b>
                </div>
                <div><span>最大回撤</span><b class="red">{{ money(simReport.random.maxDrawdown) }}</b></div>
              </div>
            </div>
          </section>

          <!-- 双曲线 -->
          <section class="card">
            <div class="sec-head">
              <h3>累计净盈亏走势：混合模型 vs 纯随机对照</h3>
              <div class="legend">
                <span><i class="swatch is-gold" />混合模型</span>
                <span><i class="swatch is-gray" />纯随机对照</span>
              </div>
            </div>
            <div class="curve-wrap">
              <svg class="curve-svg" viewBox="0 0 680 172">
                <line x1="62" :y1="curveGeo.zeroY" x2="664" :y2="curveGeo.zeroY" stroke="#6e7681" stroke-dasharray="4 4" />
                <text x="56" :y="curveGeo.zeroY + 3" text-anchor="end" fill="#8b949e" font-size="10">0</text>
                <text x="56" y="20" text-anchor="end" fill="#3fb950" font-size="9">{{ Math.round(curveGeo.maxVal) }}</text>
                <text x="56" y="148" text-anchor="end" fill="#f85149" font-size="9">{{ Math.round(curveGeo.minVal) }}</text>
                <polyline :points="curveGeo.randomPoly" fill="none" stroke="#8b949e" stroke-width="1.8" stroke-dasharray="5 3" stroke-linejoin="round" />
                <polyline :points="curveGeo.modelPoly" fill="none" stroke="#f0a500" stroke-width="2.3" stroke-linejoin="round" />
                <text v-for="t in curveGeo.ticks" :key="t.x" :x="t.x" y="165" text-anchor="middle" fill="#6e7681" font-size="9">{{ t.label }}</text>
              </svg>
            </div>
          </section>

          <!-- 逐周（周一~周日）明细 + 点击某天展开当期混合号码 -->
          <section class="card">
            <h3 class="tbl-h3">逐周明细（按自然周周一~周日结算，点击任意一天查看当期号码）</h3>

            <!-- 当前回测期内四字定 / 五字定命中组合明细 -->
            <div class="big-hits-strip mono">
              <div class="bh-head">
                <b>当前回测四/五字定命中组合（共 {{ simReport.bigHits.length }} 注）</b>
                <span class="muted small">点击任意命中项自动展开对应周与当期详情</span>
              </div>
              <div v-if="simReport.bigHits.length > 0" class="bh-list">
                <button
                  v-for="bh in simReport.bigHits"
                  :key="`${bh.period}-${bh.source}-${bh.tier}-${bh.code}`"
                  type="button"
                  class="bh-pill"
                  :class="`is-t${bh.tier}`"
                  @click="jumpToBigHit(bh.weekIndex, bh.period)"
                >
                  <span class="bh-src">{{ bh.source === 'model' ? '模型' : '随机' }}</span>
                  <span>第{{ bh.period }}期</span>
                  <b>{{ bh.tier === 5 ? '五字' : '四字' }} {{ bh.code }} x{{ bh.mult }}</b>
                  <span class="green">+{{ money(bh.prize) }}</span>
                </button>
              </div>
              <div v-else class="muted small">
                当前测试周数与设置下暂无四字定 / 五字定命中（可勾选五字定、调大测试周数，或点下方按钮反查近 45 期中过四/五字定的组合）。
              </div>
            </div>

            <BigTierScanList />

            <div class="week-list">
              <div
                v-for="wk in simReport.weeksNewestFirst"
                :key="wk.weekIndex"
                class="week-box"
                :class="{ 'is-win': wk.modelProfit > 0, 'is-rand-win': wk.modelProfit <= 0 && wk.randomProfit > 0 }"
              >
                <button type="button" class="week-summary" @click="toggleWeek(wk.weekIndex)">
                  <div class="wk-col">
                    <strong class="mono">{{ wk.label }} <span v-if="wk.dateRange" class="wk-date">{{ wk.dateRange }}</span></strong>
                    <small class="muted">{{ wk.startPeriod }} ~ {{ wk.endPeriod }}（{{ wk.days.length }}期）</small>
                  </div>
                  <div class="wk-mid mono">
                    <span>周投入 {{ money(wk.cost) }}</span>
                    <span :class="wk.modelWinDays > 0 ? 'green' : 'muted'">模型有奖 <b>{{ wk.modelWinDays }}</b> 天</span>
                    <span :class="wk.randomWinDays > 0 ? 'cyan' : 'muted'">随机有奖 <b>{{ wk.randomWinDays }}</b> 天</span>
                    <span
                      v-for="bh in wk.bigHits"
                      :key="`wb-${bh.period}-${bh.source}-${bh.code}`"
                      class="wk-big-badge"
                      :class="`is-t${bh.tier}`"
                    >
                      {{ bh.source === 'random' ? '随机' : '' }}{{ bh.tier === 5 ? '五字' : '四字' }} {{ bh.code }} x{{ bh.mult }}
                    </span>
                  </div>
                  <div class="wk-right mono">
                    <strong :class="wk.modelProfit >= 0 ? 'green' : 'red'">模型 {{ money(wk.modelProfit, true) }}</strong>
                    <strong class="rand-wk-val" :class="wk.randomProfit >= 0 ? 'cyan' : 'red'">
                      随机 {{ money(wk.randomProfit, true) }}
                    </strong>
                  </div>
                </button>

                <div v-if="expandedWeek === wk.weekIndex" class="week-detail">
                  <table class="day-table mono">
                    <thead>
                      <tr>
                        <th>星期</th>
                        <th>期号</th>
                        <th>开奖号</th>
                        <th>当期动态定位</th>
                        <th>模型中奖</th>
                        <th>随机中奖</th>
                        <th>模型周累计</th>
                        <th>随机周累计</th>
                        <th>号码</th>
                      </tr>
                    </thead>
                    <tbody>
                      <template v-for="d in wk.days" :key="d.period">
                        <tr
                          class="clickable-row"
                          :class="{ 'is-hit': d.modelHit, 'is-rand-hit': !d.modelHit && d.randomHit }"
                          @click="toggleDayCodes(d.period)"
                        >
                          <td>{{ d.weekdayLabel }}</td>
                          <td>{{ d.period }}</td>
                          <td class="gold">{{ d.actual5Str }}</td>
                          <td class="focus-td">{{ d.focusSummary }}</td>
                          <td :class="d.modelHit ? 'green' : 'muted'">
                            <template v-if="d.modelHit">
                              {{ money(d.modelPrize) }}
                              <span
                                v-for="ml in d.matchedModelLines"
                                :key="`mm-${ml.code5}`"
                                class="hit-mini-tag"
                                :class="`is-t${ml.tier}`"
                              >
                                {{ fmtMatchedLine(ml) }}
                              </span>
                            </template>
                            <template v-else>—</template>
                          </td>
                          <td :class="d.randomHit ? 'cyan' : 'muted'">
                            <template v-if="d.randomHit">
                              {{ money(d.randomPrize) }}
                              <span
                                v-for="rl in d.matchedRandomLines"
                                :key="`rm-${rl.code5}`"
                                class="hit-mini-tag"
                                :class="`is-t${rl.tier}`"
                              >
                                {{ fmtMatchedLine(rl) }}
                              </span>
                            </template>
                            <template v-else>—</template>
                          </td>
                          <td :class="d.modelWeekCum >= 0 ? 'green' : 'red'">{{ money(d.modelWeekCum, true) }}</td>
                          <td :class="d.randomWeekCum >= 0 ? 'cyan' : 'red'">{{ money(d.randomWeekCum, true) }}</td>
                          <td>
                            <span class="look-btn">{{ expandedDayPeriod === d.period ? '收起' : `看${d.modelLines.length}注` }}</span>
                          </td>
                        </tr>
                        <tr v-if="expandedDayPeriod === d.period" class="codes-expand-row">
                          <td colspan="9">
                            <div class="day-codes-panel">
                              <div class="dc-head">
                                <span class="gold">模型当期混合所打（{{ d.modelLines.length }}注）：</span>
                                <span v-if="d.matchedModelCodes5.length > 0" class="green">
                                  命中 {{ d.matchedModelCodes5.map(fmtCodeStr).join(' ') }}
                                </span>
                              </div>
                              <div class="codes-wrap mono">
                                <span
                                  v-for="l in d.modelLines"
                                  :key="'m-' + l.code5"
                                  class="code-pill"
                                  :class="[`is-t${l.tier}`, { 'is-exact': d.matchedModelCodes5.includes(l.code5) }]"
                                >
                                  {{ fmtCode(l) }}
                                </span>
                              </div>

                              <div class="dc-head mt-8">
                                <span class="muted">纯随机对照当期所打（{{ d.randomLines.length }}注）：</span>
                                <span v-if="d.matchedRandomCodes5.length > 0" class="cyan">
                                  命中 {{ d.matchedRandomCodes5.map(fmtCodeStr).join(' ') }}
                                </span>
                              </div>
                              <div class="codes-wrap mono">
                                <span
                                  v-for="l in d.randomLines"
                                  :key="'r-' + l.code5"
                                  class="code-pill is-dim"
                                  :class="{ 'is-rand-exact': d.matchedRandomCodes5.includes(l.code5) }"
                                >
                                  {{ fmtCode(l) }}
                                </span>
                              </div>
                            </div>
                          </td>
                        </tr>
                      </template>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        </template>
      </template>

      <!-- 我的手动模拟单 -->
      <template v-else>
        <section class="compare-grid">
          <div class="card side-card">
            <div class="side-head">
              <h3>我的混合模拟单汇总</h3>
              <span class="mono" :class="mySummary.net >= 0 ? 'green' : 'red'">
                {{ money(mySummary.net, true) }} ({{ pct(mySummary.roi, true) }})
              </span>
            </div>
            <div class="side-stats mono">
              <div><span>总单数</span><b>{{ mySummary.total }}（待开 {{ mySummary.pending }}）</b></div>
              <div><span>有奖单数</span><b class="green">{{ mySummary.wins }} / {{ mySummary.settled }}</b></div>
              <div><span>累计投入</span><b>{{ money(mySummary.totalCost) }}</b></div>
              <div><span>累计奖金</span><b class="gold">{{ money(mySummary.totalPrize) }}</b></div>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="sec-head">
            <h3>我的模拟记录</h3>
            <button v-if="settledTickets.length > 0" type="button" class="chip-btn" @click="clearTickets()">清空记录</button>
          </div>
          <div v-if="settledTickets.length === 0" class="empty-box">
            还没有记录。在「选号预测」页点「记入模拟单」，开奖后这里会自动按各档赔率结算盈亏。
          </div>
          <div v-else class="ticket-list">
            <div v-for="t in settledTickets" :key="t.id" class="ticket-item">
              <div class="t-head">
                <div>
                  <strong class="mono">第 {{ t.targetPeriod }} 期</strong>
                  <span class="t-lbl">{{ t.summaryLabel }}</span>
                  <small class="muted">{{ t.createdAt }}</small>
                </div>
                <div class="t-right">
                  <span class="status-pill" :class="t.status === 'won' ? 'is-won' : t.status === 'lost' ? 'is-lost' : 'is-pending'">
                    {{ t.status === 'won' ? '中奖' : t.status === 'lost' ? '未中' : '待开奖' }}
                  </span>
                  <button type="button" class="del-btn" @click="removeTicket(t.id)">删除</button>
                </div>
              </div>
              <div class="t-body mono">
                号码：{{ t.lines.map((l) => `${l.pattern[4] !== null ? l.code5 : l.code4} x${l.mult || 1}`).join('  ') }}
                <div v-if="t.actual5Str" class="muted">
                  开奖：<b>{{ t.actual5Str }}</b>
                  <span v-if="t.matchedCodes5.length > 0" class="green">
                    · 命中 {{ t.matchedCodes5.map(fmtCodeStr).join(' ') }}
                  </span>
                </div>
              </div>
              <div class="t-foot mono">
                <span>{{ t.totalCombos }}注 × ¥{{ t.unitPrice }} = 成本 {{ money(t.cost) }}</span>
                <span v-if="t.status !== 'pending'">
                  奖金 {{ money(t.prize) }} · 盈亏 <b :class="t.profit >= 0 ? 'green' : 'red'">{{ money(t.profit, true) }}</b>
                </span>
              </div>
            </div>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<style scoped>
.embedded-wrap {
  width: 100%;
}
.embedded-inner {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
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
.head-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.head-bar h2 {
  margin: 0;
  font-size: 17px;
}
.sub-desc {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}
.mode-tabs {
  display: inline-flex;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 3px;
  gap: 4px;
}
.mode-btn {
  padding: 7px 14px;
  border-radius: 6px;
  font-size: 13px;
  color: var(--text-secondary);
}
.mode-btn.is-on {
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--accent);
  font-weight: 700;
}
.param-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.matrix-card {
  padding: 10px 12px;
}
.param-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.border-t {
  padding-top: 12px;
  border-top: 1px solid var(--border-subtle);
}
.p-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.p-lbl {
  font-size: 12px;
  color: var(--text-secondary);
}
.pill-row {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
}
.num-field {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--text-secondary);
}
.num-field input {
  width: 82px;
  padding: 4px 7px;
  font-size: 12px;
}
.num-field input.w-in {
  width: 58px;
}
.num-field input.odds-in {
  width: 72px;
}
.next-codes-card {
  padding: 0;
  overflow: hidden;
}
.next-codes-head {
  width: 100%;
  padding: 12px 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  text-align: left;
}
.nc-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.nc-tag {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--accent);
}
.nc-toggle {
  font-size: 12px;
  color: var(--accent);
  font-weight: 600;
}
.next-codes-body {
  padding: 0 16px 14px;
  border-top: 1px solid var(--border-subtle);
}
.nc-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin: 10px 0 8px;
}
.nc-btns {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.nc-sep {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--border-subtle);
}
.codes-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  max-height: 190px;
  overflow-y: auto;
}
.code-pill {
  padding: 3px 7px;
  border-radius: 4px;
  background: var(--surface);
  border: 1px solid var(--border);
  font-size: 12px;
}
.code-pill.is-t2 {
  color: var(--success);
  border-color: color-mix(in srgb, var(--success) 35%, var(--border));
}
.code-pill.is-t3 {
  color: var(--accent);
  border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
}
.code-pill.is-t4 {
  color: var(--info);
  border-color: color-mix(in srgb, var(--info) 35%, var(--border));
}
.code-pill.is-t5 {
  color: #bc8cff;
  border-color: rgba(188, 140, 255, 0.4);
}
.code-pill.is-dim {
  color: var(--text-muted);
}
.code-pill.is-exact {
  background: color-mix(in srgb, var(--success) 24%, transparent);
  border-color: var(--success);
  color: var(--success);
  font-weight: 700;
}
.code-pill.is-rand-exact {
  background: color-mix(in srgb, var(--info) 24%, transparent);
  border-color: var(--info);
  color: var(--info);
  font-weight: 700;
}
.pressure-bar {
  border-radius: 10px;
  padding: 12px 16px;
  border: 1px solid var(--border);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 13px;
}
.pressure-bar.is-bust {
  border-color: var(--danger);
  background: color-mix(in srgb, var(--danger) 12%, var(--surface));
}
.pressure-bar.is-warn {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
}
.pressure-bar.is-ok {
  border-color: color-mix(in srgb, var(--success) 55%, var(--border));
}
.p-meta {
  font-size: 12px;
  color: var(--text-secondary);
}
.compare-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.side-head {
  display: flex;
  align-items: center;
  gap: 8px;
  justify-content: space-between;
  margin-bottom: 12px;
}
.side-head h3 {
  margin: 0;
  font-size: 15px;
  margin-right: auto;
}
.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.dot.is-gold {
  background: var(--accent);
}
.dot.is-gray {
  background: #8b949e;
}
.side-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.side-stats > div {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.side-stats span {
  font-size: 11px;
  color: var(--text-muted);
}
.side-stats b {
  font-size: 15px;
}
.small-b {
  font-size: 12px !important;
}
.sec-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}
.sec-head h3,
.tbl-h3 {
  margin: 0;
  font-size: 15px;
}
.tbl-h3 {
  margin-bottom: 10px;
}
.big-hits-strip {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 10px 12px;
  margin-bottom: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.bh-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 12px;
}
.bh-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.bh-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 12px;
  background: var(--surface);
  border: 1px solid var(--border);
}
.bh-pill.is-t4 {
  border-color: color-mix(in srgb, var(--info) 55%, transparent);
  color: var(--info);
}
.bh-pill.is-t5 {
  border-color: rgba(188, 140, 255, 0.65);
  color: #bc8cff;
}
.bh-src {
  font-size: 10px;
  padding: 1px 4px;
  border-radius: 3px;
  background: var(--inset);
  color: var(--text-secondary);
}
.wk-big-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
}
.wk-big-badge.is-t4 {
  background: color-mix(in srgb, var(--info) 18%, transparent);
  color: var(--info);
}
.wk-big-badge.is-t5 {
  background: rgba(188, 140, 255, 0.22);
  color: #bc8cff;
}
.hit-mini-tag {
  display: inline-block;
  margin-left: 4px;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 11px;
  background: var(--inset);
}
.hit-mini-tag.is-t4 {
  background: color-mix(in srgb, var(--info) 22%, transparent);
  color: var(--info);
  font-weight: 700;
}
.hit-mini-tag.is-t5 {
  background: rgba(188, 140, 255, 0.24);
  color: #bc8cff;
  font-weight: 700;
}
.legend {
  display: flex;
  gap: 14px;
  font-size: 12px;
  color: var(--text-secondary);
}
.swatch {
  display: inline-block;
  width: 14px;
  height: 3px;
  margin-right: 5px;
  vertical-align: middle;
}
.swatch.is-gold {
  background: var(--accent);
}
.swatch.is-gray {
  background: #8b949e;
}
.curve-wrap {
  overflow-x: auto;
}
.curve-svg {
  width: 100%;
  min-width: 500px;
  height: 172px;
  display: block;
}
.week-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.week-box {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  overflow: hidden;
}
.week-box.is-win {
  border-color: color-mix(in srgb, var(--success) 50%, var(--border-subtle));
}
.week-box.is-rand-win {
  border-color: color-mix(in srgb, var(--info) 50%, var(--border-subtle));
}
.rand-wk-val {
  font-size: 13px;
}
.week-summary {
  width: 100%;
  text-align: left;
  padding: 10px 14px;
  display: grid;
  grid-template-columns: 150px 1fr 160px;
  align-items: center;
  gap: 10px;
}
.wk-col,
.wk-right {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.wk-date {
  font-size: 11px;
  font-weight: 500;
  color: var(--accent);
  margin-left: 4px;
}
.wk-right {
  align-items: flex-end;
}
.wk-mid {
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
  font-size: 12px;
}
.week-detail {
  padding: 10px 12px;
  border-top: 1px solid var(--border-subtle);
  background: var(--surface-raised);
  overflow-x: auto;
}
.day-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
.day-table th,
.day-table td {
  padding: 6px 8px;
  text-align: left;
  border-bottom: 1px solid var(--border-subtle);
  white-space: nowrap;
}
.day-table th {
  color: var(--text-muted);
}
.focus-td {
  color: var(--text-secondary);
  font-size: 11px;
}
.day-table tr.is-hit {
  background: color-mix(in srgb, var(--success) 10%, transparent);
}
.day-table tr.is-rand-hit {
  background: color-mix(in srgb, var(--info) 10%, transparent);
}
.clickable-row {
  cursor: pointer;
}
.clickable-row:hover {
  background: rgba(255, 255, 255, 0.03);
}
.look-btn {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 4px;
  border: 1px solid var(--border);
  color: var(--accent);
}
.codes-expand-row td {
  white-space: normal;
  background: var(--bg);
  padding: 10px 12px;
}
.day-codes-panel {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dc-head {
  display: flex;
  gap: 10px;
  align-items: center;
  font-size: 11px;
}
.mt-8 {
  margin-top: 6px;
}
.ticket-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ticket-item {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.t-head,
.t-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.t-lbl {
  margin: 0 8px;
  font-size: 12px;
  color: var(--accent);
}
.t-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.status-pill {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  font-weight: 700;
}
.status-pill.is-won {
  background: color-mix(in srgb, var(--success) 18%, transparent);
  color: var(--success);
}
.status-pill.is-lost {
  background: color-mix(in srgb, var(--danger) 14%, transparent);
  color: var(--danger);
}
.status-pill.is-pending {
  background: color-mix(in srgb, var(--info) 16%, transparent);
  color: var(--info);
}
.del-btn {
  font-size: 11px;
  color: var(--text-muted);
}
.t-body {
  font-size: 12px;
  word-break: break-all;
  line-height: 1.5;
}
.t-foot {
  padding-top: 8px;
  border-top: 1px solid var(--border-subtle);
  font-size: 12px;
  color: var(--text-secondary);
}
.empty-box,
.loading-box {
  padding: 36px 16px;
  text-align: center;
  color: var(--text-muted);
  font-size: 13px;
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
.mono {
  font-family: var(--font-mono);
}
.muted {
  color: var(--text-muted);
}
.small {
  font-size: 12px;
}
.gold {
  color: var(--accent);
}
.green {
  color: var(--success);
}
.red {
  color: var(--danger);
}
.cyan {
  color: var(--info);
}
@media (max-width: 820px) {
  .compare-grid {
    grid-template-columns: 1fr;
  }
  .week-summary {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
