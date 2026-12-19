<script setup lang="ts">
import { computed, ref } from 'vue'

import BigTierScanList from '@/components/BigTierScanList.vue'
import PlaySetup from '@/components/PlaySetup.vue'
import { useLotteryData } from '@/composables/useLotteryData'
import { TIER_NAMES, type Tier } from '@/utils/fourDigitEngine'

const props = withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false })
const { loading, errorText, evalWeeks, maxAvailableWeeks, backtestRows, setEvalWeeks, refresh } = useLotteryData()

function fmtCode(line: { tier: number; code4: string; code5: string; mult?: number }) {
  const base = line.tier === 5 ? line.code5 : line.code4
  return `${base} x${line.mult || 1}`
}

function fmtTierCode(line: { tier: Tier; code4: string; code5: string; mult?: number }) {
  const base = line.tier === 5 ? line.code5 : line.code4
  return `${TIER_NAMES[line.tier].slice(0, 2)} ${base} x${line.mult || 1}`
}

const filterMode = ref<'all' | 'hits' | 'big'>('all')
const searchQuery = ref('')
const expandedPeriod = ref<string | null>(null)

const weeksModel = computed({
  get: () => evalWeeks.value,
  set: (v: number) => setEvalWeeks(Number(v) || 1),
})

const newestFirst = computed(() => [...backtestRows.value].reverse())

function hasBigHit(r: (typeof newestFirst.value)[number]) {
  return (
    r.modelMatched.some((m) => m.tier >= 4) ||
    r.randomMatched.some((m) => m.tier >= 4)
  )
}

const filteredRows = computed(() => {
  const q = searchQuery.value.trim()
  return newestFirst.value.filter((r) => {
    if (q && !r.period.includes(q) && !r.day.includes(q)) return false
    if (filterMode.value === 'hits') return r.modelMatched.length > 0 || r.randomMatched.length > 0
    if (filterMode.value === 'big') return hasBigHit(r)
    return true
  })
})

const stats = computed(() => {
  const rows = backtestRows.value
  const total = rows.length
  const modelWinPeriods = rows.filter((r) => r.modelMatched.length > 0).length
  const randomWinPeriods = rows.filter((r) => r.randomMatched.length > 0).length
  const bigHitPeriods = rows.filter((r) => hasBigHit(r)).length
  return {
    total,
    modelWinPeriods,
    randomWinPeriods,
    bigHitPeriods,
    modelRate: total > 0 ? (modelWinPeriods / total) * 100 : 0,
    randomRate: total > 0 ? (randomWinPeriods / total) * 100 : 0,
  }
})

function toggleExpand(period: string) {
  expandedPeriod.value = expandedPeriod.value === period ? null : period
}
</script>

<template>
  <div :class="props.embedded ? 'embedded-wrap' : 'page-scroll'">
    <div :class="props.embedded ? 'embedded-inner' : 'page-inner'">
      <section v-if="!props.embedded" class="card">
        <div class="top-head">
          <div>
            <h2>往期逐期命中对照（混合打法 vs 纯随机）</h2>
            <p class="sub-desc">每期动态选位并从组合池抽样，点击任意一期可查看当期全部混合号码单。</p>
          </div>
          <div class="weeks-ctrl">
            <div class="seg">
              <button
                v-for="w in [1, 3, 8, 12, 20, 30]"
                :key="w"
                type="button"
                class="seg-btn"
                :class="{ 'is-on': evalWeeks === w }"
                :disabled="w > maxAvailableWeeks"
                @click="setEvalWeeks(w)"
              >
                {{ w }}周
              </button>
            </div>
            <label class="w-custom mono small">
              <input v-model.number="weeksModel" type="number" min="1" :max="maxAvailableWeeks" class="field-input w-in" />
              周({{ evalWeeks * 7 }}期)
            </label>
          </div>
        </div>
        <div class="mt">
          <PlaySetup />
        </div>
      </section>

      <div v-if="!props.embedded && errorText" class="error-bar">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <div v-if="loading && backtestRows.length === 0" class="loading-box">正在核对历史期次…</div>

      <template v-if="backtestRows.length > 0">
        <section class="kpi-row mono">
          <div class="kpi-card">
            <span class="muted small">混合模型有奖期数</span>
            <strong class="gold">{{ stats.modelWinPeriods }} / {{ stats.total }} 期 ({{ stats.modelRate.toFixed(1) }}%)</strong>
          </div>
          <div class="kpi-card">
            <span class="muted small">纯随机对照有奖期数</span>
            <strong class="cyan">{{ stats.randomWinPeriods }} / {{ stats.total }} 期 ({{ stats.randomRate.toFixed(1) }}%)</strong>
          </div>
        </section>

        <section class="card">
          <BigTierScanList />

          <div class="filter-bar">
            <div class="chips">
              <button type="button" class="chip-btn" :class="{ 'is-on': filterMode === 'all' }" @click="filterMode = 'all'">
                全部 ({{ stats.total }})
              </button>
              <button type="button" class="chip-btn" :class="{ 'is-on': filterMode === 'hits' }" @click="filterMode = 'hits'">
                仅看任一中奖
              </button>
              <button type="button" class="chip-btn" :class="{ 'is-on': filterMode === 'big' }" @click="filterMode = 'big'">
                仅看四/五字定 ({{ stats.bigHitPeriods }})
              </button>
            </div>
            <input v-model="searchQuery" type="search" class="field-input search-in" placeholder="搜期号或日期" />
          </div>

          <div class="row-list">
            <div
              v-for="r in filteredRows"
              :key="r.period"
              class="h-row"
              :class="{ 'is-hit': r.modelMatched.length > 0, 'is-big': hasBigHit(r) }"
            >
              <button type="button" class="h-summary" @click="toggleExpand(r.period)">
                <div class="c-period">
                  <strong class="mono">{{ r.period }}</strong>
                  <small class="muted">{{ r.day }}</small>
                </div>

                <div class="c-open mono">
                  <span v-for="(d, idx) in r.actual5" :key="idx" class="ball">{{ d }}</span>
                </div>

                <div class="c-focus mono small">
                  <div>当期定位：{{ r.model.focusSummary }}</div>
                  <div v-if="r.modelMatched.length > 0" class="hit-line">
                    <span class="green">模型中：</span>
                    <span
                      v-for="ml in r.modelMatched"
                      :key="`hm-${ml.code5}`"
                      class="row-hit-tag"
                      :class="`is-t${ml.tier}`"
                    >
                      {{ fmtTierCode(ml) }}
                    </span>
                  </div>
                  <div v-if="r.randomMatched.length > 0" class="hit-line">
                    <span class="cyan">随机中：</span>
                    <span
                      v-for="rl in r.randomMatched"
                      :key="`hr-${rl.code5}`"
                      class="row-hit-tag"
                      :class="`is-t${rl.tier}`"
                    >
                      {{ fmtTierCode(rl) }}
                    </span>
                  </div>
                </div>

                <div class="c-badges">
                  <span class="badge" :class="r.modelMatched.length > 0 ? 'is-green' : 'is-dim'">
                    {{ r.modelMatched.length > 0 ? `模型中${r.modelMatched.length}注` : '模型未中' }}
                  </span>
                  <small class="muted">{{ expandedPeriod === r.period ? '收起' : `看${r.model.totalCombos}注` }}</small>
                </div>
              </button>

              <div v-if="expandedPeriod === r.period" class="h-detail mono">
                <div class="d-sub muted">模型当期所打（{{ r.model.lines.length }}注）：</div>
                <div class="d-codes">
                  <span
                    v-for="l in r.model.lines"
                    :key="'m-' + l.code5"
                    class="d-chip"
                    :class="[`is-t${l.tier}`, { 'is-exact': r.modelMatched.some((m) => m.code5 === l.code5) }]"
                  >
                    {{ fmtCode(l) }}
                  </span>
                </div>
                <div class="d-sub muted mt-sub">随机对照当期所打（{{ r.randomLines.length }}注）：</div>
                <div class="d-codes">
                  <span
                    v-for="l in r.randomLines"
                    :key="'r-' + l.code5"
                    class="d-chip is-dim-chip"
                    :class="{ 'is-rand-exact': r.randomMatched.some((m) => m.code5 === l.code5) }"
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
.top-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 10px;
}
.top-head h2 {
  margin: 0;
  font-size: 17px;
}
.sub-desc {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}
.mt {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border-subtle);
}
.weeks-ctrl {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.w-custom {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text-secondary);
}
.w-in {
  width: 58px;
  padding: 4px 6px;
  font-size: 12px;
}
.seg {
  display: inline-flex;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 2px;
}
.seg-btn {
  padding: 5px 9px;
  font-size: 12px;
  border-radius: 4px;
  color: var(--text-secondary);
}
.seg-btn.is-on {
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--accent);
  font-weight: 700;
}
.kpi-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.kpi-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.kpi-card strong {
  font-size: 19px;
}
.filter-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 12px;
}
.chips {
  display: flex;
  gap: 6px;
}
.search-in {
  padding: 6px 10px;
  font-size: 12px;
  width: 200px;
}
.row-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.h-row {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  overflow: hidden;
}
.h-row.is-hit {
  border-color: color-mix(in srgb, var(--success) 55%, var(--border-subtle));
}
.h-row.is-big {
  border-color: color-mix(in srgb, var(--info) 70%, var(--border-subtle));
}
.hit-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
}
.row-hit-tag {
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  background: var(--inset);
  color: var(--success);
}
.row-hit-tag.is-t3 {
  color: var(--accent);
}
.row-hit-tag.is-t4 {
  background: color-mix(in srgb, var(--info) 20%, transparent);
  color: var(--info);
  font-weight: 700;
}
.row-hit-tag.is-t5 {
  background: rgba(188, 140, 255, 0.24);
  color: #bc8cff;
  font-weight: 700;
}
.d-sub {
  font-size: 11px;
  margin-bottom: 5px;
}
.mt-sub {
  margin-top: 8px;
}
.d-chip.is-dim-chip {
  color: var(--text-muted);
}
.d-chip.is-rand-exact {
  border-color: var(--info);
  background: color-mix(in srgb, var(--info) 22%, transparent);
  color: var(--info);
  font-weight: 700;
}
.h-summary {
  width: 100%;
  text-align: left;
  padding: 10px 12px;
  display: grid;
  grid-template-columns: 105px 155px 1fr 120px;
  align-items: center;
  gap: 10px;
}
.c-period {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.c-open {
  display: flex;
  gap: 5px;
}
.ball {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 700;
  background: var(--accent);
  color: #111;
}
.c-focus {
  color: var(--text-secondary);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.c-badges {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}
.badge {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  font-weight: 700;
}
.badge.is-green {
  background: color-mix(in srgb, var(--success) 18%, transparent);
  color: var(--success);
}
.badge.is-dim {
  background: var(--inset);
  color: var(--text-muted);
}
.h-detail {
  padding: 10px 12px;
  border-top: 1px solid var(--border-subtle);
  background: var(--surface-raised);
}
.d-codes {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.d-chip {
  padding: 3px 7px;
  border-radius: 4px;
  background: var(--bg);
  border: 1px solid var(--border);
  font-size: 12px;
}
.d-chip.is-t2 {
  color: var(--success);
}
.d-chip.is-t3 {
  color: var(--accent);
}
.d-chip.is-t4 {
  color: var(--info);
}
.d-chip.is-t5 {
  color: #bc8cff;
}
.d-chip.is-exact {
  border-color: var(--success);
  background: color-mix(in srgb, var(--success) 24%, transparent);
  color: var(--success);
  font-weight: 700;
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
.gold {
  color: var(--accent);
}
.green {
  color: var(--success);
}
.cyan {
  color: var(--info);
}
@media (max-width: 820px) {
  .kpi-row {
    grid-template-columns: 1fr;
  }
  .h-summary {
    grid-template-columns: 1fr 1fr;
  }
  .c-focus {
    grid-column: 1 / -1;
  }
}
</style>
