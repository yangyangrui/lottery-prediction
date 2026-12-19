<script setup lang="ts">
import { computed, ref } from 'vue'

import RadialGauge from '@/components/RadialGauge.vue'
import { useLotteryData } from '@/composables/useLotteryData'
import { DAILY_PROFILES, TIER_NAMES, type Tier } from '@/utils/fourDigitEngine'

const {
  loading,
  dailyLedger,
  dailyLedgerLookback,
  dailyProfileId,
  setDailyProfile,
  setDailyLedgerLookback,
} = useLotteryData()

const filterMode = ref<'all' | 'win' | 'big'>('all')
const search = ref('')
const expandedPeriod = ref<string | null>(null)

const filteredRows = computed(() => {
  const rows = dailyLedger.value?.rowsNewestFirst ?? []
  const q = search.value.trim()
  return rows.filter((r) => {
    if (q && !r.period.includes(q) && !r.day.includes(q) && !r.actual5Str.includes(q)) return false
    if (filterMode.value === 'win') return r.matchedLines.length > 0
    if (filterMode.value === 'big') return r.matchedLines.some((l) => l.tier >= 3)
    return true
  })
})

const bigWinCount = computed(
  () => (dailyLedger.value?.rowsNewestFirst ?? []).filter((r) => r.matchedLines.some((l) => l.tier >= 3)).length,
)

const curveGeo = computed(() => {
  const pts = dailyLedger.value?.curve ?? []
  if (pts.length === 0) return { line: '', area: '', zeroY: 70 }
  const vals = [0, ...pts.map((p) => p.cum)]
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const span = Math.max(100, max - min)
  const W = 760
  const H = 140
  const pL = 12
  const pR = 12
  const pT = 12
  const pB = 12
  const iw = W - pL - pR
  const ih = H - pT - pB
  const toX = (i: number) => pL + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw)
  const toY = (v: number) => pT + ((max - v) / span) * ih
  const coords = pts.map((p, i) => `${toX(i).toFixed(1)},${toY(p.cum).toFixed(1)}`)
  const zeroY = toY(0)
  const line = coords.join(' ')
  const area = `${toX(0).toFixed(1)},${zeroY.toFixed(1)} ${line} ${toX(pts.length - 1).toFixed(1)},${zeroY.toFixed(1)}`
  return { line, area, zeroY }
})

function toggleExpand(period: string) {
  expandedPeriod.value = expandedPeriod.value === period ? null : period
}

function fmtCode(line: { tier: Tier; code4: string; code5: string; mult?: number }) {
  const base = line.tier === 5 ? line.code5 : line.code4
  return `${base} x${line.mult || 1}`
}

function fmtMatchedTag(line: { tier: Tier; code4: string; code5: string; mult?: number }) {
  const base = line.tier === 5 ? line.code5 : line.code4
  return `${TIER_NAMES[line.tier].slice(0, 2)} ${base} x${line.mult || 1}`
}

function signedMoney(v: number) {
  const abs = Math.abs(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  if (v > 0) return `+¥${abs}`
  if (v < 0) return `-¥${abs}`
  return `¥0`
}
</script>

<template>
  <div class="page-scroll">
    <div class="page-inner">
      <section class="panel top-bar">
        <div>
          <div class="eyebrow">DAILY RECOMMENDATION LEDGER · 每日推荐历史回放</div>
          <h2>纯逻辑正交覆盖 · 逐期模拟账本</h2>
          <p class="sub">
            无随机种子、无八卦噪声。自由切换配比策略，对比「理论有奖率」与「历史实测有奖率」，点开任意期查看当时完整的 20 注打法。
          </p>
        </div>

        <div class="ctrl-group">
          <div class="seg">
            <button
              v-for="pf in DAILY_PROFILES"
              :key="pf.id"
              type="button"
              class="seg-btn"
              :class="{ 'is-on': dailyProfileId === pf.id }"
              @click="setDailyProfile(pf.id)"
            >
              {{ pf.shortLabel }}
            </button>
          </div>
          <div class="seg">
            <button
              v-for="n in [14, 30, 60, 100]"
              :key="n"
              type="button"
              class="seg-btn"
              :class="{ 'is-on': dailyLedgerLookback === n }"
              @click="setDailyLedgerLookback(n)"
            >
              {{ n }}期
            </button>
          </div>
        </div>
      </section>

      <div v-if="loading && !dailyLedger" class="loading-box">正在回放每日推荐历史账本…</div>

      <template v-if="dailyLedger">
        <section class="kpi-strip">
          <RadialGauge
            :value="dailyLedger.winRatePct"
            :max="25"
            :display="`${dailyLedger.winRatePct}%`"
            label="实测有奖期率"
            :sub="`${dailyLedger.winDraws} / ${dailyLedger.sampleDraws} 期命中`"
            color="#f59e0b"
          />
          <RadialGauge
            :value="dailyLedger.theoryHitRatePct"
            :max="25"
            :display="`${dailyLedger.theoryHitRatePct}%`"
            label="理论有奖期率"
            :sub="`平均 ${dailyLedger.avgDrawsPerHit} 期中1次`"
            color="#38bdf8"
          />
          <div class="kpi-card mono">
            <span>累计净盈亏 / ROI</span>
            <strong :class="dailyLedger.netProfit >= 0 ? 'green' : 'red'">
              {{ signedMoney(dailyLedger.netProfit) }}
              <small>({{ dailyLedger.roi >= 0 ? '+' : '' }}{{ (dailyLedger.roi * 100).toFixed(1) }}%)</small>
            </strong>
            <small class="muted">投 ¥{{ dailyLedger.totalCost.toLocaleString() }} · 奖 ¥{{ dailyLedger.totalPrize.toLocaleString() }}</small>
          </div>
          <div class="kpi-card mono">
            <span>各档命中注数</span>
            <strong class="gold">
              二{{ dailyLedger.hitsByTier[2] }} · 三{{ dailyLedger.hitsByTier[3] }} · 四{{ dailyLedger.hitsByTier[4] }}
            </strong>
            <small class="muted">{{ dailyLedger.startPeriod }} ~ {{ dailyLedger.endPeriod }}（¥{{ dailyLedger.costPerDraw }}/期）</small>
          </div>
        </section>

        <section class="panel">
          <div class="eyebrow">CUMULATIVE P&amp;L · 累计盈亏走势（{{ dailyLedger.profileName }}）</div>
          <svg viewBox="0 0 760 140" class="curve-svg">
            <defs>
              <linearGradient id="dlFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.28" />
                <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.0" />
              </linearGradient>
            </defs>
            <line x1="12" :y1="curveGeo.zeroY" x2="748" :y2="curveGeo.zeroY" stroke="rgba(148,163,184,0.28)" stroke-dasharray="4 4" />
            <polygon v-if="curveGeo.area" :points="curveGeo.area" fill="url(#dlFill)" />
            <polyline v-if="curveGeo.line" :points="curveGeo.line" fill="none" stroke="#38bdf8" stroke-width="2.2" stroke-linejoin="round" />
          </svg>
        </section>

        <section class="panel">
          <div class="filter-bar">
            <div class="filter-chips">
              <button type="button" class="chip-btn" :class="{ 'is-on': filterMode === 'all' }" @click="filterMode = 'all'">
                全部 ({{ dailyLedger.sampleDraws }})
              </button>
              <button type="button" class="chip-btn" :class="{ 'is-on': filterMode === 'win' }" @click="filterMode = 'win'">
                中奖期 ({{ dailyLedger.winDraws }})
              </button>
              <button type="button" class="chip-btn" :class="{ 'is-on': filterMode === 'big' }" @click="filterMode = 'big'">
                三/四字 ({{ bigWinCount }})
              </button>
            </div>
            <input v-model="search" type="search" class="field-input search-in" placeholder="搜期号 / 日期 / 号码" />
          </div>

          <div class="ledger-list">
            <div
              v-for="r in filteredRows"
              :key="r.period"
              class="l-row"
              :class="{ 'is-win': r.matchedLines.length > 0, 'is-big': r.matchedLines.some((l) => l.tier >= 3) }"
            >
              <button type="button" class="l-summary" @click="toggleExpand(r.period)">
                <div class="col-period mono">
                  <strong>{{ r.period }}</strong>
                  <small class="muted">{{ r.day }}</small>
                </div>

                <div class="col-open mono">
                  <span v-for="(d, idx) in r.actual5" :key="idx" class="mini-ball" :class="{ 'is-fifth': idx === 4 }">
                    {{ d }}
                  </span>
                </div>

                <div class="col-how">
                  <div class="how-top mono">
                    <span class="how-tag">{{ r.zoneSummary }}</span>
                    <span class="how-tag">核心4码 · 正交去重</span>
                  </div>
                  <div class="how-sub muted">{{ r.runsReason }}</div>
                </div>

                <div class="col-hit mono">
                  <template v-if="r.matchedLines.length > 0">
                    <span v-for="ml in r.matchedLines" :key="ml.code5" class="hit-pill" :class="`is-t${ml.tier}`">
                      {{ fmtMatchedTag(ml) }}
                    </span>
                  </template>
                  <span v-else class="muted">未中</span>
                </div>

                <div class="col-pnl mono">
                  <strong :class="r.profit >= 0 ? 'green' : 'red'">{{ signedMoney(r.profit) }}</strong>
                  <small class="muted">累计 {{ signedMoney(r.cumProfit) }}</small>
                </div>

                <div class="col-act">
                  <span class="look-btn">{{ expandedPeriod === r.period ? '收起' : '看明细' }}</span>
                </div>
              </button>

              <div v-if="expandedPeriod === r.period" class="l-detail mono">
                <div class="det-head">
                  <span>第 {{ r.period }} 期完整 {{ r.lines.length }} 注（成本 ¥{{ r.cost }}）</span>
                  <span v-if="r.prize > 0" class="green">奖金 ¥{{ r.prize.toLocaleString() }}</span>
                </div>
                <div class="det-codes">
                  <span
                    v-for="l in r.lines"
                    :key="l.code5"
                    class="d-pill"
                    :class="[`is-t${l.tier}`, { 'is-exact': r.matchedLines.some((m) => m.code5 === l.code5) }]"
                    :title="`${TIER_NAMES[l.tier]} · ${l.posLabel}`"
                  >
                    {{ fmtCode(l) }}
                  </span>
                </div>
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
  overflow-x: hidden;
  padding: 16px 18px 28px;
}
.page-inner {
  max-width: 1240px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.panel {
  background: var(--surface-glass);
  backdrop-filter: blur(12px);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 15px 16px;
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 11px;
}
.eyebrow {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}
.top-bar {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
}
.top-bar h2 {
  margin: 4px 0 0;
  font-size: 17px;
}
.sub {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-secondary);
}
.ctrl-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.seg {
  display: inline-flex;
  background: rgba(7, 11, 20, 0.7);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 3px;
  gap: 3px;
}
.seg-btn {
  padding: 5px 10px;
  font-size: 12px;
  border-radius: 4px;
  color: var(--text-secondary);
  white-space: nowrap;
}
.seg-btn.is-on {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 700;
}
.kpi-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.kpi-card {
  background: var(--surface-glass);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
}
.kpi-card span {
  font-size: 11px;
  color: var(--text-muted);
}
.kpi-card strong {
  font-size: 17px;
}
.curve-svg {
  width: 100%;
  height: 140px;
  display: block;
  background: rgba(7, 11, 20, 0.55);
  border-radius: var(--radius-md);
}
.filter-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.filter-chips {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.search-in {
  padding: 6px 10px;
  font-size: 12px;
  width: 200px;
}
.ledger-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.l-row {
  background: rgba(7, 11, 20, 0.55);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.l-row.is-win {
  border-color: rgba(16, 185, 129, 0.45);
}
.l-row.is-big {
  border-color: rgba(245, 158, 11, 0.65);
  background: linear-gradient(90deg, rgba(245, 158, 11, 0.08), rgba(7, 11, 20, 0.65));
}
.l-summary {
  width: 100%;
  text-align: left;
  padding: 10px 12px;
  display: grid;
  grid-template-columns: 92px 142px 1.5fr 155px 110px 58px;
  align-items: center;
  gap: 10px;
}
.col-period {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.col-open {
  display: flex;
  gap: 4px;
}
.mini-ball {
  width: 23px;
  height: 23px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 800;
  background: linear-gradient(180deg, #fbbf24, #d97706);
  color: #0b1120;
}
.mini-ball.is-fifth {
  background: var(--inset);
  color: var(--text-muted);
}
.col-how {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.how-top {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.how-tag {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--surface);
  border: 1px solid var(--border-subtle);
  color: var(--text-secondary);
}
.how-sub {
  font-size: 11px;
}
.col-hit {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  font-size: 11px;
}
.hit-pill {
  padding: 2px 6px;
  border-radius: 4px;
  font-weight: 700;
}
.hit-pill.is-t2 {
  background: rgba(16, 185, 129, 0.18);
  color: var(--success);
}
.hit-pill.is-t3 {
  background: rgba(245, 158, 11, 0.22);
  color: var(--accent);
}
.hit-pill.is-t4 {
  background: rgba(56, 189, 248, 0.22);
  color: var(--info);
}
.col-pnl {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-size: 13px;
  white-space: nowrap;
}
.col-act {
  text-align: right;
}
.look-btn {
  font-size: 11px;
  padding: 3px 7px;
  border-radius: 4px;
  border: 1px solid var(--border);
  color: var(--accent);
  white-space: nowrap;
}
.l-detail {
  padding: 10px 12px 12px;
  border-top: 1px solid var(--border-subtle);
  background: rgba(17, 24, 39, 0.65);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.det-head {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--text-secondary);
  flex-wrap: wrap;
  gap: 8px;
}
.det-codes {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.d-pill {
  padding: 3px 7px;
  border-radius: 4px;
  font-size: 12px;
  background: var(--bg);
  border: 1px solid var(--border);
}
.d-pill.is-t2 {
  color: var(--success);
}
.d-pill.is-t3 {
  color: var(--accent);
}
.d-pill.is-t4 {
  color: var(--info);
}
.d-pill.is-exact {
  background: rgba(16, 185, 129, 0.24);
  border-color: var(--success);
  color: #ecfdf5;
  font-weight: 800;
}
.loading-box {
  padding: 40px;
  text-align: center;
  color: var(--text-muted);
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
@media (max-width: 1020px) {
  .kpi-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .l-summary {
    grid-template-columns: 88px 1fr auto;
  }
  .col-how,
  .col-hit {
    grid-column: 1 / -1;
  }
}
@media (max-width: 640px) {
  .page-scroll {
    padding: 10px 10px 24px;
  }
  .panel {
    padding: 12px;
  }
  .kpi-strip {
    grid-template-columns: 1fr;
  }
  .search-in {
    width: 100%;
  }
  .l-summary {
    grid-template-columns: 1fr auto;
    gap: 8px;
  }
  .col-open {
    grid-column: 1 / -1;
  }
  .col-act {
    display: none;
  }
  .seg {
    max-width: 100%;
    overflow-x: auto;
  }
}
</style>
