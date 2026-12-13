<script setup lang="ts">
import { computed, ref } from 'vue'

import PlaySetup from '@/components/PlaySetup.vue'
import { useLotteryData } from '@/composables/useLotteryData'
import { FIVE_POSITIONS } from '@/utils/fourDigitEngine'

const { loading, errorText, evalWeeks, maxAvailableWeeks, backtestRows, setEvalWeeks, refresh } = useLotteryData()

const weeksModel = computed({
  get: () => evalWeeks.value,
  set: (v: number) => setEvalWeeks(Number(v) || 1),
})

const onlyHits = ref(false)
const searchQuery = ref('')

const newestFirst = computed(() => [...backtestRows.value].reverse())

const filteredRows = computed(() => {
  const q = searchQuery.value.trim()
  return newestFirst.value.filter((r) => {
    if (q && !r.period.includes(q) && !r.day.includes(q)) return false
    if (onlyHits.value) return r.modelHit || r.randomHit
    return true
  })
})

const stats = computed(() => {
  const rows = backtestRows.value
  const total = rows.length
  const modelHits = rows.filter((r) => r.modelHit).length
  const randomHits = rows.filter((r) => r.randomHit).length
  return {
    total,
    modelHits,
    randomHits,
    modelRate: total > 0 ? (modelHits / total) * 100 : 0,
    randomRate: total > 0 ? (randomHits / total) * 100 : 0,
  }
})
</script>

<template>
  <div class="page-scroll">
    <div class="page-inner">
      <section class="card">
        <div class="top-head">
          <div>
            <h2>往期逐期命中对照（模型+运气 vs 纯随机）</h2>
            <p class="sub-desc">每期只用当期之前的历史数据算出复式号码，与同码数的纯随机对照直接对比。</p>
          </div>
          <div class="weeks-ctrl">
            <div class="seg">
              <button
                v-for="w in [1, 4, 8, 12, 20, 30]"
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
              <input
                v-model.number="weeksModel"
                type="number"
                min="1"
                :max="maxAvailableWeeks"
                step="1"
                class="field-input w-in"
              />
              周({{ evalWeeks * 7 }}期)
            </label>
          </div>
        </div>
        <div class="mt">
          <PlaySetup />
        </div>
      </section>

      <div v-if="errorText" class="error-bar">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <div v-if="loading && backtestRows.length === 0" class="loading-box">正在核对历史期次…</div>

      <template v-if="backtestRows.length > 0">
        <section class="kpi-row mono">
          <div class="kpi-card">
            <span class="muted small">模型+运气命中</span>
            <strong class="gold">{{ stats.modelHits }} / {{ stats.total }} 期 ({{ stats.modelRate.toFixed(1) }}%)</strong>
          </div>
          <div class="kpi-card">
            <span class="muted small">纯随机对照命中</span>
            <strong class="cyan">{{ stats.randomHits }} / {{ stats.total }} 期 ({{ stats.randomRate.toFixed(1) }}%)</strong>
          </div>
        </section>

        <section class="card">
          <div class="filter-bar">
            <div class="chips">
              <button type="button" class="chip-btn" :class="{ 'is-on': !onlyHits }" @click="onlyHits = false">
                全部 ({{ stats.total }})
              </button>
              <button type="button" class="chip-btn" :class="{ 'is-on': onlyHits }" @click="onlyHits = true">
                仅看任一命中
              </button>
            </div>
            <input v-model="searchQuery" type="search" class="field-input search-in" placeholder="搜期号或日期" />
          </div>

          <div class="row-list">
            <div v-for="r in filteredRows" :key="r.period" class="h-row" :class="{ 'is-hit': r.modelHit }">
              <div class="c-period">
                <strong class="mono">{{ r.period }}</strong>
                <small class="muted">{{ r.day }}</small>
              </div>

              <div class="c-open mono">
                <span
                  v-for="(d, idx) in r.actual5"
                  :key="idx"
                  class="ball"
                  :class="{
                    'is-hit': r.posHits[idx] === true,
                    'is-off': r.posHits[idx] === null,
                  }"
                >
                  {{ d }}
                </span>
              </div>

              <div class="c-picks mono small">
                <div>
                  <span class="gold">模型：</span>
                  <span v-for="(arr, p) in r.model.picks" :key="'m' + p" class="p-seg">
                    {{ FIVE_POSITIONS[p] }}{{ r.model.mask[p] ? arr.join('') : 'X' }}
                  </span>
                </div>
                <div class="muted">
                  <span>随机：</span>
                  <span v-for="(arr, p) in r.randomPicks" :key="'r' + p" class="p-seg">
                    {{ FIVE_POSITIONS[p] }}{{ r.model.mask[p] ? arr.join('') : 'X' }}
                  </span>
                </div>
              </div>

              <div class="c-badges">
                <span class="badge" :class="r.modelHit ? 'is-green' : 'is-dim'">
                  {{ r.modelHit ? '模型中' : '模型未中' }}
                </span>
                <span class="badge" :class="r.randomHit ? 'is-cyan' : 'is-dim'">
                  {{ r.randomHit ? '随机中' : '随机未中' }}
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
  padding: 10px 12px;
  display: grid;
  grid-template-columns: 105px 155px 1fr 130px;
  align-items: center;
  gap: 10px;
}
.h-row.is-hit {
  border-color: color-mix(in srgb, var(--success) 55%, var(--border-subtle));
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
  background: var(--inset);
  color: var(--text);
}
.ball.is-hit {
  background: var(--success);
  color: #08150c;
}
.ball.is-off {
  opacity: 0.35;
}
.c-picks {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.p-seg {
  margin-right: 8px;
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
.badge.is-cyan {
  background: color-mix(in srgb, var(--info) 18%, transparent);
  color: var(--info);
}
.badge.is-dim {
  background: var(--inset);
  color: var(--text-muted);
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
.cyan {
  color: var(--info);
}
@media (max-width: 820px) {
  .kpi-row {
    grid-template-columns: 1fr;
  }
  .h-row {
    grid-template-columns: 1fr 1fr;
  }
  .c-picks {
    grid-column: 1 / -1;
  }
}
</style>
