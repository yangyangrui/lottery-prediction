<script setup lang="ts">
import { computed, ref } from 'vue'

import PlaySetup from '@/components/PlaySetup.vue'
import { useLotteryData } from '@/composables/useLotteryData'
import { useSimLedger } from '@/composables/useSimLedger'
import { tierOf, type Tier } from '@/utils/fourDigitEngine'

const {
  records,
  loading,
  errorText,
  mask,
  evalWeeks,
  maxAvailableWeeks,
  unitPrice,
  odds,
  bankroll,
  nextPrediction,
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

function toggleDayCodes(period: string) {
  expandedDayPeriod.value = expandedDayPeriod.value === period ? null : period
}

async function copyList(codes: string[], label: string) {
  try {
    await navigator.clipboard.writeText(codes.join(' '))
    copyTip.value = `已复制${label}`
    window.setTimeout(() => {
      if (copyTip.value === `已复制${label}`) copyTip.value = ''
    }, 2000)
  } catch {
    copyTip.value = '浏览器不支持自动复制'
  }
}

const currentTier = computed<Tier>(() => tierOf(mask.value) as Tier)

const currentOdds = computed({
  get: () => odds.value[currentTier.value],
  set: (v: number) => setOdds(currentTier.value, Number(v) || odds.value[currentTier.value]),
})

const unitModel = computed({
  get: () => unitPrice.value,
  set: (v: number) => setUnitPrice(Number(v) || 2),
})

const weeksModel = computed({
  get: () => evalWeeks.value,
  set: (v: number) => setEvalWeeks(Number(v) || 1),
})

const bankrollModel = computed({
  get: () => bankroll.value,
  set: (v: number) => setBankroll(Number(v) || 2000),
})

/** 模型 vs 随机 双曲线 SVG 坐标 */
const curveGeo = computed(() => {
  const pts = simReport.value?.curve ?? []
  if (pts.length === 0) {
    return {
      modelPoly: '',
      randomPoly: '',
      zeroY: 80,
      minVal: 0,
      maxVal: 0,
      ticks: [] as Array<{ x: number; label: string }>,
    }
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

  const modelPoly = pts.map((p, i) => `${toX(i).toFixed(1)},${toY(p.model).toFixed(1)}`).join(' ')
  const randomPoly = pts.map((p, i) => `${toX(i).toFixed(1)},${toY(p.random).toFixed(1)}`).join(' ')
  const ticks = pts
    .map((p, i) => ({ x: toX(i), label: p.period.slice(-3), show: i % 7 === 0 || i === pts.length - 1 }))
    .filter((t) => t.show)

  return { modelPoly, randomPoly, zeroY: toY(0), minVal, maxVal, ticks }
})

function toggleWeek(wk: number) {
  expandedWeek.value = expandedWeek.value === wk ? null : wk
}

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
  <div class="page-scroll">
    <div class="page-inner">
      <section class="card head-bar">
        <div>
          <h2>7天周期平投盈亏（每期都打 · 不止盈 · 模型 vs 随机对照）</h2>
          <p class="sub-desc">
            严格按每期都打、平投 1 倍、中奖也不停手来核算真实盈亏，并带入虚拟本金检测会不会打穿（破产），与纯随机选号同场对比。
          </p>
        </div>

        <div class="mode-tabs">
          <button
            type="button"
            class="mode-btn"
            :class="{ 'is-on': viewMode === 'weekly' }"
            @click="viewMode = 'weekly'"
          >
            7天历史实测
          </button>
          <button
            type="button"
            class="mode-btn"
            :class="{ 'is-on': viewMode === 'mine' }"
            @click="viewMode = 'mine'"
          >
            我的模拟单 ({{ settledTickets.length }})
          </button>
        </div>
      </section>

      <div v-if="errorText" class="error-bar">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <template v-if="viewMode === 'weekly'">
        <!-- 参数设置区 -->
        <section class="card param-card">
          <PlaySetup />

          <div class="param-row border-t">
            <div class="p-group">
              <span class="p-lbl">测试周数</span>
              <div class="pill-row">
                <button
                  v-for="w in [1, 4, 8, 12, 20, 30]"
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
                <input
                  v-model.number="weeksModel"
                  type="number"
                  min="1"
                  :max="maxAvailableWeeks"
                  step="1"
                  class="field-input weeks-in"
                />
                <span>周 ({{ evalWeeks * 7 }}期)</span>
              </label>
            </div>

            <label class="num-field">
              <span>单注金额(元)</span>
              <input v-model.number="unitModel" type="number" min="0.5" step="0.5" class="field-input" />
            </label>

            <label class="num-field">
              <span>当前玩法赔率(1:X)</span>
              <input v-model.number="currentOdds" type="number" min="10" step="10" class="field-input" />
            </label>

            <label class="num-field">
              <span>虚拟本金(元)</span>
              <input v-model.number="bankrollModel" type="number" min="100" step="500" class="field-input" />
            </label>
          </div>
        </section>

        <div v-if="loading && !simReport" class="loading-box">正在运行历史每期平投对比…</div>

        <template v-if="simReport">
          <!-- 下期要打的号码（点击展开显示） -->
          <section v-if="nextPrediction" class="card next-codes-card">
            <button type="button" class="next-codes-head" @click="showNextCodes = !showNextCodes">
              <div class="nc-left">
                <span class="nc-tag">下期方案</span>
                <strong class="mono">
                  第 {{ nextPrediction.targetPeriod }} 期 · {{ nextPrediction.playLabel }} · 共 {{ nextPrediction.combos }} 注
                </strong>
                <small v-if="nextPrediction.fullCombos > nextPrediction.combos" class="muted">
                  （先整理 {{ nextPrediction.fullCombos }} 组核心组合，再按运气抽 {{ nextPrediction.combos }} 注）
                </small>
              </div>
              <span class="nc-toggle">{{ showNextCodes ? '收起号码 ▲' : '点击查看要打的号码 ▼' }}</span>
            </button>

            <div v-if="showNextCodes" class="next-codes-body">
              <div class="nc-toolbar">
                <span class="muted small">点击下方按钮可直接复制去打码：</span>
                <span v-if="copyTip" class="green small">{{ copyTip }}</span>
                <button
                  type="button"
                  class="chip-btn"
                  @click="copyList(nextPrediction.lines.map((l) => l.code5), `第 ${nextPrediction.targetPeriod} 期 ${nextPrediction.combos} 注`)"
                >
                  一键复制这 {{ nextPrediction.combos }} 注
                </button>
              </div>
              <div class="codes-wrap mono">
                <span v-for="l in nextPrediction.lines" :key="l.code5" class="code-pill is-gold">
                  {{ l.code5 }}
                </span>
              </div>
            </div>
          </section>

          <!-- 压力警示条（破产 / 最大连黑 / 回本门槛） -->
          <section
            class="pressure-bar"
            :class="simReport.model.bustPeriod ? 'is-bust' : simReport.model.net >= 0 ? 'is-ok' : 'is-warn'"
          >
            <div class="p-line">
              <strong>本金压力测试（初始 ¥{{ simReport.bankroll.toLocaleString() }}）：</strong>
              <template v-if="simReport.model.bustPeriod">
                <span class="red">
                  已在第 {{ simReport.model.bustPeriod }} 期本金不足破产！（最低余额 {{ money(simReport.model.minBalance) }}）
                </span>
              </template>
              <template v-else>
                <span>
                  未破产，期末余额 <b class="mono">{{ money(simReport.model.finalBalance) }}</b>（最低余额 {{ money(simReport.model.minBalance) }}）
                </span>
              </template>
            </div>
            <div class="p-meta mono">
              每期固定花 {{ money(simReport.costPerPeriod) }}（{{ simReport.combos }}注）·
              {{ simReport.totalPeriods }}期至少要中 <b>{{ simReport.breakEvenHits }}</b> 期才能回本（理论随机期望 {{ simReport.theoryExpectedHits }} 期）·
              模型最长连黑 <b>{{ simReport.model.longestLoseStreak }}</b> 期
            </div>
          </section>

          <!-- 模型 vs 随机 核心对比 KPI -->
          <section class="compare-grid">
            <div class="card side-card is-model">
              <div class="side-head">
                <span class="dot is-gold" />
                <h3>模型 + 运气选号</h3>
                <span class="mono" :class="simReport.model.net >= 0 ? 'green' : 'red'">
                  {{ money(simReport.model.net, true) }} ({{ pct(simReport.model.roi, true) }})
                </span>
              </div>
              <div class="side-stats mono">
                <div><span>命中期数</span><b>{{ simReport.model.hits }} / {{ simReport.totalPeriods }}</b></div>
                <div><span>盈利周数</span><b>{{ simReport.model.profitableWeeks }} / {{ simReport.totalWeeks }} 周</b></div>
                <div><span>最大回撤</span><b class="red">{{ money(simReport.model.maxDrawdown) }}</b></div>
                <div><span>最长连黑</span><b>{{ simReport.model.longestLoseStreak }} 期</b></div>
              </div>
            </div>

            <div class="card side-card is-random">
              <div class="side-head">
                <span class="dot is-gray" />
                <h3>纯随机对照组（同注数）</h3>
                <span class="mono" :class="simReport.random.net >= 0 ? 'green' : 'red'">
                  {{ money(simReport.random.net, true) }} ({{ pct(simReport.random.roi, true) }})
                </span>
              </div>
              <div class="side-stats mono">
                <div><span>命中期数</span><b>{{ simReport.random.hits }} / {{ simReport.totalPeriods }}</b></div>
                <div><span>盈利周数</span><b>{{ simReport.random.profitableWeeks }} / {{ simReport.totalWeeks }} 周</b></div>
                <div><span>最大回撤</span><b class="red">{{ money(simReport.random.maxDrawdown) }}</b></div>
                <div><span>最长连黑</span><b>{{ simReport.random.longestLoseStreak }} 期</b></div>
              </div>
            </div>
          </section>

          <!-- 模型 vs 随机 资金曲线 -->
          <section class="card">
            <div class="sec-head">
              <h3>累计净盈亏走势：模型 vs 随机对照（每期都打、平投 1 倍）</h3>
              <div class="legend">
                <span><i class="swatch is-gold" />模型+运气</span>
                <span><i class="swatch is-gray" />纯随机对照</span>
              </div>
            </div>

            <div class="curve-wrap">
              <svg class="curve-svg" viewBox="0 0 680 172">
                <line
                  x1="62"
                  :y1="curveGeo.zeroY"
                  x2="664"
                  :y2="curveGeo.zeroY"
                  stroke="#6e7681"
                  stroke-dasharray="4 4"
                />
                <text x="56" :y="curveGeo.zeroY + 3" text-anchor="end" fill="#8b949e" font-size="10">0</text>
                <text x="56" y="20" text-anchor="end" fill="#3fb950" font-size="9">
                  {{ Math.round(curveGeo.maxVal) }}
                </text>
                <text x="56" y="148" text-anchor="end" fill="#f85149" font-size="9">
                  {{ Math.round(curveGeo.minVal) }}
                </text>

                <polyline
                  :points="curveGeo.randomPoly"
                  fill="none"
                  stroke="#8b949e"
                  stroke-width="1.8"
                  stroke-dasharray="5 3"
                  stroke-linejoin="round"
                />
                <polyline
                  :points="curveGeo.modelPoly"
                  fill="none"
                  stroke="#f0a500"
                  stroke-width="2.3"
                  stroke-linejoin="round"
                />

                <text
                  v-for="t in curveGeo.ticks"
                  :key="t.x"
                  :x="t.x"
                  y="165"
                  text-anchor="middle"
                  fill="#6e7681"
                  font-size="9"
                >
                  {{ t.label }}
                </text>
              </svg>
            </div>
          </section>

          <!-- 逐周 7 天明细 -->
          <section class="card">
            <h3 class="tbl-h3">逐周（每 7 期打满）盈亏对比（点击展开 7 天明细）</h3>
            <div class="week-list">
              <div
                v-for="wk in simReport.weeksNewestFirst"
                :key="wk.weekIndex"
                class="week-box"
                :class="{ 'is-win': wk.modelProfit > 0 }"
              >
                <button type="button" class="week-summary" @click="toggleWeek(wk.weekIndex)">
                  <div class="wk-col">
                    <strong class="mono">{{ wk.label }}</strong>
                    <small class="muted">{{ wk.startPeriod }} ~ {{ wk.endPeriod }}</small>
                  </div>

                  <div class="wk-mid mono">
                    <span>周投入 {{ money(wk.cost) }}</span>
                    <span>模型中 <b>{{ wk.modelHits }}</b> 期</span>
                    <span class="muted">随机中 {{ wk.randomHits }} 期</span>
                  </div>

                  <div class="wk-right mono">
                    <strong :class="wk.modelProfit >= 0 ? 'green' : 'red'">
                      模型 {{ money(wk.modelProfit, true) }}
                    </strong>
                    <small class="muted">随机 {{ money(wk.randomProfit, true) }}</small>
                  </div>
                </button>

                <div v-if="expandedWeek === wk.weekIndex" class="week-detail">
                  <table class="day-table mono">
                    <thead>
                      <tr>
                        <th>周进度</th>
                        <th>期号</th>
                        <th>开奖号</th>
                        <th>当期成本</th>
                        <th>模型命中</th>
                        <th>随机命中</th>
                        <th>模型本周累计</th>
                        <th>当期号码</th>
                      </tr>
                    </thead>
                    <tbody>
                      <template v-for="d in wk.days" :key="d.period">
                        <tr
                          class="clickable-row"
                          :class="{ 'is-hit': d.modelHit }"
                          @click="toggleDayCodes(d.period)"
                        >
                          <td>第{{ d.dayIndex }}天</td>
                          <td>{{ d.period }}</td>
                          <td class="gold">{{ d.actual4Str }}</td>
                          <td>{{ money(d.cost) }}</td>
                          <td :class="d.modelHit ? 'green' : 'muted'">
                            {{ d.modelHit ? `中 ${money(d.modelPrize)}` : '未中' }}
                          </td>
                          <td :class="d.randomHit ? 'cyan' : 'muted'">
                            {{ d.randomHit ? `中 ${money(d.randomPrize)}` : '未中' }}
                          </td>
                          <td :class="d.modelWeekCum >= 0 ? 'green' : 'red'">
                            {{ money(d.modelWeekCum, true) }}
                          </td>
                          <td>
                            <span class="look-btn">
                              {{ expandedDayPeriod === d.period ? '收起' : `看${d.modelCodes5.length}注` }}
                            </span>
                          </td>
                        </tr>
                        <tr v-if="expandedDayPeriod === d.period" class="codes-expand-row">
                          <td colspan="8">
                            <div class="day-codes-panel">
                              <div class="dc-head">
                                <span class="gold">模型当期所打（{{ d.modelCodes5.length }}注）：</span>
                                <span v-if="d.matchedModelCode5" class="green">命中 {{ d.matchedModelCode5 }}</span>
                              </div>
                              <div class="codes-wrap mono">
                                <span
                                  v-for="c in d.modelCodes5"
                                  :key="'m-' + c"
                                  class="code-pill"
                                  :class="{ 'is-exact': c === d.matchedModelCode5 }"
                                >
                                  {{ c }}
                                </span>
                              </div>
                              <div class="dc-head mt-8">
                                <span class="muted">纯随机对照当期所打（{{ d.randomCodes5.length }}注）：</span>
                                <span v-if="d.matchedRandomCode5" class="cyan">命中 {{ d.matchedRandomCode5 }}</span>
                              </div>
                              <div class="codes-wrap mono">
                                <span
                                  v-for="c in d.randomCodes5"
                                  :key="'r-' + c"
                                  class="code-pill is-dim"
                                  :class="{ 'is-rand-exact': c === d.matchedRandomCode5 }"
                                >
                                  {{ c }}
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

      <!-- ==================== 我的手动模拟单 ==================== -->
      <template v-else>
        <section class="compare-grid">
          <div class="card side-card">
            <div class="side-head">
              <h3>我的模拟单汇总</h3>
              <span class="mono" :class="mySummary.net >= 0 ? 'green' : 'red'">
                {{ money(mySummary.net, true) }} ({{ pct(mySummary.roi, true) }})
              </span>
            </div>
            <div class="side-stats mono">
              <div><span>总单数</span><b>{{ mySummary.total }}（待开 {{ mySummary.pending }}）</b></div>
              <div><span>命中单数</span><b class="green">{{ mySummary.wins }} / {{ mySummary.settled }}</b></div>
              <div><span>累计投入</span><b>{{ money(mySummary.totalCost) }}</b></div>
              <div><span>累计奖金</span><b class="gold">{{ money(mySummary.totalPrize) }}</b></div>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="sec-head">
            <h3>我的模拟打码记录</h3>
            <button v-if="settledTickets.length > 0" type="button" class="chip-btn" @click="clearTickets">
              清空记录
            </button>
          </div>

          <div v-if="settledTickets.length === 0" class="empty-box">
            还没有记录。在「选号预测」页点「记入模拟单」，开奖后这里会自动结算盈亏。
          </div>

          <div v-else class="ticket-list">
            <div v-for="t in settledTickets" :key="t.id" class="ticket-item">
              <div class="t-head">
                <div>
                  <strong class="mono">第 {{ t.targetPeriod }} 期</strong>
                  <span class="t-lbl">{{ t.playLabel }}</span>
                  <small class="muted">{{ t.createdAt }}</small>
                </div>
                <div class="t-right">
                  <span
                    class="status-pill"
                    :class="t.status === 'won' ? 'is-won' : t.status === 'lost' ? 'is-lost' : 'is-pending'"
                  >
                    {{ t.status === 'won' ? '中奖' : t.status === 'lost' ? '未中' : '待开奖' }}
                  </span>
                  <button type="button" class="del-btn" @click="removeTicket(t.id)">删除</button>
                </div>
              </div>

              <div class="t-body mono">
                选号：
                <span v-for="(arr, p) in t.picks" :key="p" class="pick-seg">
                  {{ ['万', '千', '百', '十', '个'][p] }}:{{ t.mask[p] ? arr.join('') : 'X' }}
                </span>
                <div v-if="t.actual4Str" class="muted">实际开奖：<b>{{ t.actual4Str }}</b></div>
              </div>

              <div class="t-foot mono">
                <span>{{ t.combos }}注 × ¥{{ t.unitPrice }} = 成本 {{ money(t.cost) }}</span>
                <span v-if="t.status !== 'pending'">
                  奖金 {{ money(t.prize) }} · 盈亏
                  <b :class="t.profit >= 0 ? 'green' : 'red'">{{ money(t.profit, true) }}</b>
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
.param-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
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
  gap: 6px;
}
.num-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-secondary);
}
.num-field input {
  width: 84px;
  padding: 5px 8px;
  font-size: 13px;
}
.num-field input.weeks-in {
  width: 62px;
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
.day-table tr.is-hit {
  background: color-mix(in srgb, var(--success) 10%, transparent);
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
.next-codes-head:hover {
  background: rgba(255, 255, 255, 0.02);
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
.codes-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  max-height: 180px;
  overflow-y: auto;
}
.code-pill {
  padding: 3px 7px;
  border-radius: 4px;
  background: var(--surface);
  border: 1px solid var(--border);
  font-size: 12px;
  color: var(--text);
}
.code-pill.is-gold {
  color: var(--accent);
  border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
}
.code-pill.is-dim {
  color: var(--text-muted);
}
.code-pill.is-exact {
  background: color-mix(in srgb, var(--success) 22%, transparent);
  border-color: var(--success);
  color: var(--success);
  font-weight: 700;
}
.code-pill.is-rand-exact {
  background: color-mix(in srgb, var(--info) 22%, transparent);
  border-color: var(--info);
  color: var(--info);
  font-weight: 700;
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
}
.pick-seg {
  margin-right: 10px;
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
