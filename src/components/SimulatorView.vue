<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import { useSimLedger } from '@/composables/useSimLedger'
import {
  defaultPrizesForUnit,
  runWeeklyCycleSim,
  STAKE_PACES,
  STRATEGY_METAS,
  type StakePace,
} from '@/utils/betSimulator'
import type { BudgetStrategy } from '@/utils/fourDigitEngine'

const {
  records,
  loading,
  errorText,
  maxLines,
  strategy,
  evalWeeks,
  historyEval,
  setMaxLines,
  setStrategy,
  setEvalWeeks,
  refresh,
} = useLotteryData()

const {
  settledTickets,
  summary: mySummary,
  removeTicket,
  clearTickets,
} = useSimLedger(() => records.value)

const mode = ref<'weekly' | 'mine'>('weekly')
const unitPrice = ref<number>(2)
const p3Prize = ref<number>(1040)
const p4Prize = ref<number>(10000)
const pace = ref<StakePace>('gentle_step')
const stopOnWeekProfit = ref<boolean>(true)
const expandedWeek = ref<number | null>(null)

watch(unitPrice, (u) => {
  const def = defaultPrizesForUnit(Math.max(0.5, Number(u) || 2))
  p3Prize.value = def.p3Prize
  p4Prize.value = def.p4Prize
})

const weeklyReport = computed(() => {
  if (!historyEval.value) return null
  return runWeeklyCycleSim(historyEval.value, {
    unitPrice: Math.max(0.5, Number(unitPrice.value) || 2),
    p3PrizePerUnit: Math.max(0, Number(p3Prize.value) || 1040),
    p4PrizePerUnit: Math.max(0, Number(p4Prize.value) || 10000),
    pace: pace.value,
    stopOnWeekProfit: stopOnWeekProfit.value,
  })
})

const curveGeo = computed(() => {
  const pts = weeklyReport.value?.curvePoints ?? []
  if (pts.length === 0) {
    return { poly: '', zeroY: 75, minVal: 0, maxVal: 0, dots: [] as Array<{ x: number; y: number; period: string; cumProfit: number; dayProfit: number }> }
  }
  const vals = pts.map((p) => p.cumProfit)
  const minVal = Math.min(0, ...vals)
  const maxVal = Math.max(0, ...vals)
  const span = Math.max(10, maxVal - minVal)

  const padL = 58
  const padR = 16
  const padT = 16
  const padB = 24
  const width = 660
  const height = 164
  const innerW = width - padL - padR
  const innerH = height - padT - padB

  const toY = (v: number) => padT + ((maxVal - v) / span) * innerH
  const zeroY = toY(0)

  const dots = pts.map((p, idx) => ({
    x: padL + (pts.length === 1 ? innerW / 2 : (idx / (pts.length - 1)) * innerW),
    y: toY(p.cumProfit),
    period: p.period,
    cumProfit: p.cumProfit,
    dayProfit: p.dayProfit,
  }))

  return {
    poly: dots.map((d) => `${d.x.toFixed(1)},${d.y.toFixed(1)}`).join(' '),
    zeroY,
    minVal,
    maxVal,
    dots,
  }
})

function toggleWeek(weekIdx: number) {
  expandedWeek.value = expandedWeek.value === weekIdx ? null : weekIdx
}

function money(v: number, sign = false): string {
  const abs = Math.abs(v).toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
  if (sign) {
    if (v > 0) return `+¥${abs}`
    if (v < 0) return `-¥${abs}`
  }
  return v < 0 ? `-¥${abs}` : `¥${abs}`
}

function pct(r: number, sign = false): string {
  const prefix = sign && r > 0 ? '+' : ''
  return `${prefix}${(r * 100).toFixed(1)}%`
}
</script>

<template>
  <div class="page-scroll">
    <div class="page-inner">
      <!-- 顶部切换 -->
      <section class="card head-bar">
        <div>
          <h2>7天（一周）周期低成本盈利实测</h2>
          <p class="sub-desc">
            严格按「每期 ≤30 组 + 7期为一周周期」核算真实历史账单；开启「周内盈利即止盈」可在中出后立即锁定当周利润、省去剩余天数成本。
          </p>
        </div>

        <div class="mode-tabs">
          <button
            type="button"
            class="mode-btn"
            :class="{ 'is-on': mode === 'weekly' }"
            @click="mode = 'weekly'"
          >
            7天周期历史实测
          </button>
          <button
            type="button"
            class="mode-btn"
            :class="{ 'is-on': mode === 'mine' }"
            @click="mode = 'mine'"
          >
            我的记账单 ({{ settledTickets.length }})
          </button>
        </div>
      </section>

      <div v-if="errorText" class="error-bar">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <!-- ==================== 模式 A：7天周期历史实测 ==================== -->
      <template v-if="mode === 'weekly'">
        <!-- 参数调节面板 -->
        <section class="card param-card">
          <div class="param-row">
            <div class="p-group">
              <span class="p-lbl">方案模式</span>
              <div class="pill-row">
                <button
                  v-for="k in ['hybrid_weekly', 'p3_wheel', 'p4_sniper'] as BudgetStrategy[]"
                  :key="k"
                  type="button"
                  class="chip-btn"
                  :class="{ 'is-on': strategy === k }"
                  @click="setStrategy(k)"
                >
                  {{ STRATEGY_METAS[k].name.split('（')[0] }}
                </button>
              </div>
            </div>

            <div class="p-group">
              <span class="p-lbl">每期组数(≤30)</span>
              <div class="pill-row">
                <button
                  v-for="n in [15, 20, 25, 30]"
                  :key="n"
                  type="button"
                  class="chip-btn"
                  :class="{ 'is-on': maxLines === n }"
                  @click="setMaxLines(n)"
                >
                  {{ n }}组
                </button>
              </div>
            </div>

            <div class="p-group">
              <span class="p-lbl">实测周期</span>
              <div class="pill-row">
                <button
                  v-for="w in [8, 12, 20]"
                  :key="w"
                  type="button"
                  class="chip-btn"
                  :class="{ 'is-on': evalWeeks === w }"
                  @click="setEvalWeeks(w)"
                >
                  近{{ w }}周({{ w * 7 }}期)
                </button>
              </div>
            </div>
          </div>

          <div class="param-row second-row">
            <div class="p-group">
              <span class="p-lbl">7天资金节奏</span>
              <div class="pill-row">
                <button
                  v-for="sp in Object.values(STAKE_PACES)"
                  :key="sp.id"
                  type="button"
                  class="chip-btn"
                  :class="{ 'is-on': pace === sp.id }"
                  @click="pace = sp.id"
                >
                  {{ sp.name }}
                </button>
              </div>
            </div>

            <label class="toggle-lbl">
              <input v-model="stopOnWeekProfit" type="checkbox" />
              <span>周内盈利即止盈休战（省成本）</span>
            </label>
          </div>

          <div class="param-row third-row">
            <label class="num-field">
              <span>单组金额(元)</span>
              <input v-model.number="unitPrice" type="number" min="0.5" step="0.5" class="field-input" />
            </label>
            <label class="num-field">
              <span>排三单注奖(元)</span>
              <input v-model.number="p3Prize" type="number" min="10" step="10" class="field-input" />
            </label>
            <label class="num-field">
              <span>前四单注奖(元)</span>
              <input v-model.number="p4Prize" type="number" min="100" step="100" class="field-input" />
            </label>
          </div>
        </section>

        <div v-if="loading && !weeklyReport" class="loading-box">正在按 7 天周期滚动核算历史盈亏…</div>

        <template v-if="weeklyReport">
          <!-- 4 张核心 KPI -->
          <section class="kpi-grid">
            <div class="kpi-card">
              <span class="kpi-lbl">总累计净盈亏</span>
              <strong
                class="kpi-val mono"
                :class="weeklyReport.netProfit >= 0 ? 'is-profit' : 'is-loss'"
              >
                {{ money(weeklyReport.netProfit, true) }}
              </strong>
              <span class="kpi-sub">
                总回报率 <b :class="weeklyReport.roi >= 0 ? 'is-profit' : 'is-loss'">{{ pct(weeklyReport.roi, true) }}</b>
              </span>
            </div>

            <div class="kpi-card">
              <span class="kpi-lbl">盈利周数 / 总周数</span>
              <strong class="kpi-val mono is-gold">
                {{ weeklyReport.profitableWeeks }} / {{ weeklyReport.totalWeeks }} 周
              </strong>
              <span class="kpi-sub">周盈利达成率 {{ pct(weeklyReport.weekWinRate) }}</span>
            </div>

            <div class="kpi-card">
              <span class="kpi-lbl">平均单周实际投入</span>
              <strong class="kpi-val mono is-cyan">{{ money(weeklyReport.avgWeekCost) }}</strong>
              <span class="kpi-sub">单周最低仅花 {{ money(weeklyReport.minWeekCost) }}（止盈即停）</span>
            </div>

            <div class="kpi-card">
              <span class="kpi-lbl">累计总投入 / 总奖金</span>
              <strong class="kpi-val mono small-val">
                {{ money(weeklyReport.totalCost) }} / <em class="is-gold">{{ money(weeklyReport.totalPrize) }}</em>
              </strong>
              <span class="kpi-sub">每期严格封顶 {{ weeklyReport.maxLines }} 组</span>
            </div>
          </section>

          <!-- 累计资金曲线 -->
          <section class="card">
            <div class="sec-head">
              <h3>累计净盈亏资金曲线（{{ weeklyReport.totalWeeks }} 周 = {{ weeklyReport.totalWeeks * 7 }} 期）</h3>
              <span class="muted small">虚线为 0 元成本平衡线</span>
            </div>

            <div class="curve-wrap">
              <svg class="curve-svg" viewBox="0 0 660 164">
                <line
                  x1="58"
                  :y1="curveGeo.zeroY"
                  x2="644"
                  :y2="curveGeo.zeroY"
                  stroke="#6e7681"
                  stroke-dasharray="4 4"
                />
                <text x="52" :y="curveGeo.zeroY + 3" text-anchor="end" fill="#8b949e" font-size="10">0</text>
                <text x="52" y="20" text-anchor="end" fill="#3fb950" font-size="9">
                  {{ Math.round(curveGeo.maxVal) }}
                </text>
                <text x="52" y="142" text-anchor="end" fill="#f85149" font-size="9">
                  {{ Math.round(curveGeo.minVal) }}
                </text>

                <polyline
                  :points="curveGeo.poly"
                  fill="none"
                  :stroke="weeklyReport.netProfit >= 0 ? '#3fb950' : '#f85149'"
                  stroke-width="2.2"
                  stroke-linejoin="round"
                />

                <g v-for="(pt, idx) in curveGeo.dots" :key="pt.period">
                  <circle
                    :cx="pt.x"
                    :cy="pt.y"
                    r="2.8"
                    :fill="pt.cumProfit >= 0 ? '#3fb950' : '#f85149'"
                  >
                    <title>第 {{ pt.period }} 期 | 当日 {{ money(pt.dayProfit, true) }} | 累计 {{ money(pt.cumProfit, true) }}</title>
                  </circle>
                  <text
                    v-if="idx % 7 === 0 || idx === curveGeo.dots.length - 1"
                    :x="pt.x"
                    y="157"
                    text-anchor="middle"
                    fill="#6e7681"
                    font-size="9"
                  >
                    {{ pt.period.slice(-3) }}
                  </text>
                </g>
              </svg>
            </div>
          </section>

          <!-- 逐周（7天一周期）账单列表 -->
          <section class="card">
            <div class="sec-head">
              <h3>逐周（每 7 期）实战盈亏账单（点击任意一周展开 7 天每日明细）</h3>
            </div>

            <div class="week-list">
              <div
                v-for="wk in weeklyReport.weeksNewestFirst"
                :key="wk.weekIndex"
                class="week-box"
                :class="{ 'is-win-week': wk.profitable }"
              >
                <button type="button" class="week-summary" @click="toggleWeek(wk.weekIndex)">
                  <div class="wk-title">
                    <strong class="mono">{{ wk.label }}</strong>
                    <small class="muted">{{ wk.startPeriod }} ~ {{ wk.endPeriod }}</small>
                  </div>

                  <div class="wk-pace">
                    <span v-if="wk.stoppedEarlyOnDay" class="stop-pill">
                      第 {{ wk.stoppedEarlyOnDay }} 天命中止盈（省 {{ 7 - wk.stoppedEarlyOnDay }} 天成本）
                    </span>
                    <span v-else class="muted small">打满 7 天</span>
                  </div>

                  <div class="wk-nums mono">
                    <span>成本 {{ money(wk.weekCost) }}</span>
                    <span>奖金 <b class="is-gold">{{ money(wk.weekPrize) }}</b></span>
                  </div>

                  <div class="wk-profit">
                    <strong class="mono" :class="wk.weekProfit >= 0 ? 'is-profit' : 'is-loss'">
                      {{ money(wk.weekProfit, true) }}
                    </strong>
                    <small class="muted">{{ expandedWeek === wk.weekIndex ? '收起' : '7天明细' }}</small>
                  </div>
                </button>

                <div v-if="expandedWeek === wk.weekIndex" class="week-detail">
                  <table class="day-table mono">
                    <thead>
                      <tr>
                        <th>周进度</th>
                        <th>期号</th>
                        <th>开奖前四</th>
                        <th>组数×倍数</th>
                        <th>当日成本</th>
                        <th>当日奖金</th>
                        <th>本周累计盈亏</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr
                        v-for="d in wk.days"
                        :key="d.period"
                        :class="{ 'is-rest': d.skippedByTakeProfit, 'is-hit': d.hitP3 || d.hitP4 }"
                      >
                        <td>第{{ d.dayIndex }}天</td>
                        <td>{{ d.period }}</td>
                        <td>{{ d.actual4 }}</td>
                        <td>
                          <template v-if="d.skippedByTakeProfit">已止盈休战</template>
                          <template v-else>{{ d.totalLines }}组 × {{ d.multiplier }}倍</template>
                        </td>
                        <td>{{ d.skippedByTakeProfit ? '¥0' : money(d.cost) }}</td>
                        <td :class="{ 'is-gold': d.prize > 0 }">
                          <template v-if="d.prize > 0">
                            {{ money(d.prize) }}
                            <small>({{ d.hitP4 ? '中前四!' : '中排三' }})</small>
                          </template>
                          <template v-else>—</template>
                        </td>
                        <td :class="d.weekCumProfit >= 0 ? 'is-profit' : 'is-loss'">
                          {{ money(d.weekCumProfit, true) }}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        </template>
      </template>

      <!-- ==================== 模式 B：我的手动记账单 ==================== -->
      <template v-else>
        <section class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-lbl">已开奖净盈亏</span>
            <strong class="kpi-val mono" :class="mySummary.netProfit >= 0 ? 'is-profit' : 'is-loss'">
              {{ money(mySummary.netProfit, true) }}
            </strong>
            <span class="kpi-sub">已结算 {{ mySummary.settledCount }} 期 · 待开奖 {{ mySummary.pendingCount }} 期</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-lbl">累计投入成本</span>
            <strong class="kpi-val mono">{{ money(mySummary.totalCost) }}</strong>
            <span class="kpi-sub">每单严控 ≤30 组</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-lbl">累计中奖金额</span>
            <strong class="kpi-val mono is-gold">{{ money(mySummary.totalPrize) }}</strong>
            <span class="kpi-sub">命中 {{ mySummary.winCount }} 单</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-lbl">已结算回报率</span>
            <strong class="kpi-val mono is-cyan">{{ pct(mySummary.roi, true) }}</strong>
            <span class="kpi-sub">数据保存在当前浏览器</span>
          </div>
        </section>

        <section class="card">
          <div class="sec-head">
            <h3>我的 ≤30 组模拟打码记录</h3>
            <button v-if="settledTickets.length > 0" type="button" class="chip-btn" @click="clearTickets">
              清空记录
            </button>
          </div>

          <div v-if="settledTickets.length === 0" class="empty-box">
            暂无记录。在「今日≤30组」页面点击「记入模拟打码单」，开奖后这里会自动核对排三与前四中奖盈亏。
          </div>

          <div v-else class="ticket-list">
            <div v-for="t in settledTickets" :key="t.id" class="ticket-item">
              <div class="t-head">
                <div>
                  <strong class="mono">第 {{ t.targetPeriod }} 期</strong>
                  <span class="t-strat">{{ t.strategyName }}</span>
                  <small class="muted">{{ t.createdAt }}</small>
                </div>
                <div class="t-right">
                  <span
                    class="status-pill"
                    :class="t.status === 'won' ? 'is-won' : t.status === 'lost' ? 'is-lost' : 'is-pending'"
                  >
                    {{ t.status === 'won' ? '已中奖' : t.status === 'lost' ? '未中' : '待开奖' }}
                  </span>
                  <button type="button" class="del-btn" @click="removeTicket(t.id)">删除</button>
                </div>
              </div>

              <div class="t-codes mono">
                <div v-if="t.p3Codes.length > 0">
                  <span class="is-gold">排三({{ t.p3Codes.length }}组)：</span>{{ t.p3Codes.join(' ') }}
                </div>
                <div v-if="t.p4Codes.length > 0">
                  <span class="is-cyan">前四({{ t.p4Codes.length }}组)：</span>{{ t.p4Codes.join(' ') }}
                </div>
                <div v-if="t.actual4" class="muted">
                  实际开奖前四位：<b>{{ t.actual4 }}</b>
                </div>
              </div>

              <div class="t-foot mono">
                <span>共 {{ t.totalLines }} 组 × ¥{{ t.unitPrice }} = 成本 {{ money(t.cost) }}</span>
                <span v-if="t.status !== 'pending'">
                  奖金 {{ money(t.prize) }} · 盈亏
                  <b :class="t.profit >= 0 ? 'is-profit' : 'is-loss'">{{ money(t.profit, true) }}</b>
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
  font-size: 18px;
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
  gap: 10px;
}

.param-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
}

.second-row,
.third-row {
  padding-top: 10px;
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
  flex-wrap: wrap;
}

.toggle-lbl {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--success);
  cursor: pointer;
  font-weight: 600;
}

.num-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-secondary);
}

.num-field input {
  width: 88px;
  padding: 5px 8px;
  font-size: 13px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.kpi-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.kpi-lbl {
  font-size: 12px;
  color: var(--text-secondary);
}

.kpi-val {
  font-size: 21px;
}

.kpi-val.small-val {
  font-size: 16px;
}

.kpi-val em {
  font-style: normal;
}

.kpi-sub {
  font-size: 11px;
  color: var(--text-muted);
}

.is-profit {
  color: var(--success);
}
.is-loss {
  color: var(--danger);
}
.is-gold {
  color: var(--accent);
}
.is-cyan {
  color: var(--info);
}

.sec-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}

.sec-head h3 {
  margin: 0;
  font-size: 15px;
}

.curve-wrap {
  overflow-x: auto;
}

.curve-svg {
  width: 100%;
  min-width: 500px;
  height: 164px;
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

.week-box.is-win-week {
  border-color: color-mix(in srgb, var(--success) 50%, var(--border-subtle));
}

.week-summary {
  width: 100%;
  text-align: left;
  padding: 11px 14px;
  display: grid;
  grid-template-columns: 150px 1fr 200px 110px;
  align-items: center;
  gap: 10px;
}

.week-summary:hover {
  background: rgba(255, 255, 255, 0.02);
}

.wk-title,
.wk-profit {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.wk-profit {
  align-items: flex-end;
}

.stop-pill {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--success) 16%, transparent);
  color: var(--success);
}

.wk-nums {
  display: flex;
  gap: 12px;
  font-size: 12px;
  color: var(--text-secondary);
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

.day-table tr.is-rest {
  opacity: 0.45;
}

.day-table tr.is-hit {
  background: color-mix(in srgb, var(--success) 10%, transparent);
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

.t-strat {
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

.t-codes {
  font-size: 12px;
  line-height: 1.6;
  word-break: break-all;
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
  font-size: 11px;
}

@media (max-width: 900px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .week-summary {
    grid-template-columns: 1fr 1fr;
  }
}

@media (max-width: 560px) {
  .page-scroll {
    padding: 10px;
  }
  .kpi-grid {
    grid-template-columns: 1fr;
  }
}
</style>
