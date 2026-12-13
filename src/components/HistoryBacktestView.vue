<script setup lang="ts">
import { computed, ref } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import { STRATEGY_METAS, type BudgetStrategy } from '@/utils/fourDigitEngine'

const {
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

const filterOnlyHits = ref(false)
const searchQuery = ref('')
const expandedPeriod = ref<string | null>(null)

const filteredRows = computed(() => {
  const rows = historyEval.value?.rowsNewestFirst ?? []
  const q = searchQuery.value.trim()
  return rows.filter((r) => {
    if (q && !r.period.includes(q) && !r.day.includes(q)) return false
    if (filterOnlyHits.value) return r.hitP3InActive || r.hitP4InActive || r.hitP3Pool || r.hitP4Pool
    return true
  })
})

function toggleExpand(period: string) {
  expandedPeriod.value = expandedPeriod.value === period ? null : period
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`
}
</script>

<template>
  <div class="page-scroll">
    <div class="page-inner">
      <section class="card top-bar">
        <div>
          <h2>往期 ≤30 组缩水命中对比</h2>
          <p class="sub-desc">逐期检验「七维容错缩水 + 旋转覆盖分散」在严格 ≤30 组限制下的杀号准确率与命中记录。</p>
        </div>

        <div class="controls">
          <div class="seg">
            <button
              v-for="k in ['hybrid_weekly', 'p3_wheel', 'p4_sniper'] as BudgetStrategy[]"
              :key="k"
              type="button"
              class="seg-btn"
              :class="{ 'is-on': strategy === k }"
              @click="setStrategy(k)"
            >
              {{ STRATEGY_METAS[k].name.split('（')[0] }}
            </button>
          </div>
          <div class="seg">
            <button
              v-for="n in [15, 20, 25, 30]"
              :key="n"
              type="button"
              class="seg-btn"
              :class="{ 'is-on': maxLines === n }"
              @click="setMaxLines(n)"
            >
              {{ n }}组
            </button>
          </div>
          <div class="seg">
            <button
              v-for="w in [8, 12, 20]"
              :key="w"
              type="button"
              class="seg-btn"
              :class="{ 'is-on': evalWeeks === w }"
              @click="setEvalWeeks(w)"
            >
              {{ w * 7 }}期
            </button>
          </div>
        </div>
      </section>

      <div v-if="errorText" class="error-bar">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <div v-if="loading && !historyEval" class="loading-box">正在回测往期 ≤30 组缩水命中情况…</div>

      <template v-if="historyEval">
        <section class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-lbl">出单直接命中期数</span>
            <strong class="kpi-val mono is-green">
              {{ historyEval.anyWinCount }} / {{ historyEval.total }} 期
            </strong>
            <span class="kpi-sub">排三中 {{ historyEval.p3ActiveHits }} 次 · 前四中 {{ historyEval.p4ActiveHits }} 次</span>
          </div>

          <div class="kpi-card">
            <span class="kpi-lbl">排三缩水池({{ historyEval.maxLines }}组)命中</span>
            <strong class="kpi-val mono is-gold">{{ historyEval.p3PoolHits }} 次</strong>
            <span class="kpi-sub">对比随机 {{ historyEval.maxLines }} 组期望 {{ ((historyEval.total * historyEval.maxLines) / 1000).toFixed(1) }} 次</span>
          </div>

          <div class="kpi-card">
            <span class="kpi-lbl">前四缩水池({{ historyEval.maxLines }}组)命中</span>
            <strong class="kpi-val mono is-cyan">{{ historyEval.p4PoolHits }} 次</strong>
            <span class="kpi-sub">每期仅用 {{ historyEval.maxLines }} / 10000 组</span>
          </div>

          <div class="kpi-card">
            <span class="kpi-lbl">分位杀2码准确率</span>
            <div class="kill-grid mono">
              <span>万 {{ pct(historyEval.killAccuracy[0]) }}</span>
              <span>千 {{ pct(historyEval.killAccuracy[1]) }}</span>
              <span>百 {{ pct(historyEval.killAccuracy[2]) }}</span>
              <span>十 {{ pct(historyEval.killAccuracy[3]) }}</span>
            </div>
            <span class="kpi-sub">随机杀2码基准准确率为 80.0%</span>
          </div>
        </section>

        <section class="card">
          <div class="filter-bar">
            <div class="left-chips">
              <button
                type="button"
                class="chip-btn"
                :class="{ 'is-on': !filterOnlyHits }"
                @click="filterOnlyHits = false"
              >
                全部 ({{ historyEval.total }})
              </button>
              <button
                type="button"
                class="chip-btn"
                :class="{ 'is-on': filterOnlyHits }"
                @click="filterOnlyHits = true"
              >
                仅看命中期次
              </button>
            </div>

            <input
              v-model="searchQuery"
              type="search"
              class="field-input search-in"
              placeholder="搜期号或日期"
            />
          </div>

          <div class="row-list">
            <div
              v-for="r in filteredRows"
              :key="r.period"
              class="h-row"
              :class="{ 'is-hit': r.hitP3InActive || r.hitP4InActive }"
            >
              <button type="button" class="h-summary" @click="toggleExpand(r.period)">
                <div class="c-period">
                  <strong class="mono">{{ r.period }}</strong>
                  <small class="muted">{{ r.day }}</small>
                </div>

                <div class="c-open">
                  <span class="small muted">实际前四</span>
                  <div class="balls">
                    <span
                      v-for="(ch, idx) in r.actual4.split('')"
                      :key="idx"
                      class="b"
                      :class="{ 'is-core': r.coreHits[idx] }"
                    >
                      {{ ch }}
                    </span>
                  </div>
                </div>

                <div class="c-kills mono small">
                  <span v-for="(ok, idx) in r.killSuccess" :key="idx" :class="ok ? 'ok' : 'bad'">
                    {{ ['万', '千', '百', '十'][idx] }}杀{{ ok ? '对' : '错' }}
                  </span>
                </div>

                <div class="c-status">
                  <span v-if="r.hitP4InActive" class="badge is-cyan">中前四直选!</span>
                  <span v-else-if="r.hitP3InActive" class="badge is-gold">中排三直选!</span>
                  <span v-else-if="r.hitP3Pool" class="badge is-soft">排三池命中</span>
                  <span v-else class="badge is-dim">未中</span>
                  <small class="muted">{{ expandedPeriod === r.period ? '收起' : '看当时30组' }}</small>
                </div>
              </button>

              <div v-if="expandedPeriod === r.period" class="h-detail mono">
                <div class="d-title">
                  当时系统实际出单（共 {{ r.prediction.activeLines.length }} 组）：
                </div>
                <div class="d-codes">
                  <span
                    v-for="l in r.prediction.activeLines"
                    :key="l.kind + '-' + l.code"
                    class="d-chip"
                    :class="{
                      'is-exact': (l.kind === 'p3' && l.code === r.actual3) || (l.kind === 'p4' && l.code === r.actual4),
                    }"
                  >
                    {{ l.code }}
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

.top-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.top-bar h2 {
  margin: 0;
  font-size: 18px;
}

.sub-desc {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}

.controls {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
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
.is-green {
  color: var(--success);
}
.is-gold {
  color: var(--accent);
}
.is-cyan {
  color: var(--info);
}

.kpi-sub {
  font-size: 11px;
  color: var(--text-muted);
}

.kill-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3px 8px;
  font-size: 12px;
  font-weight: 600;
}

.filter-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 12px;
}

.left-chips {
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

.h-summary {
  width: 100%;
  text-align: left;
  padding: 10px 12px;
  display: grid;
  grid-template-columns: 110px 160px 1fr 130px;
  align-items: center;
  gap: 10px;
}

.c-period,
.c-status {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.c-status {
  align-items: flex-end;
}

.balls {
  display: flex;
  gap: 5px;
  margin-top: 3px;
}

.b {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 700;
  background: var(--inset);
  color: var(--text-secondary);
}

.b.is-core {
  background: var(--success);
  color: #09180e;
}

.c-kills {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.c-kills .ok {
  color: var(--text-secondary);
}
.c-kills .bad {
  color: var(--danger);
}

.badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
}
.badge.is-gold {
  background: color-mix(in srgb, var(--accent) 20%, transparent);
  color: var(--accent);
}
.badge.is-cyan {
  background: color-mix(in srgb, var(--info) 20%, transparent);
  color: var(--info);
}
.badge.is-soft {
  background: color-mix(in srgb, var(--success) 15%, transparent);
  color: var(--success);
}
.badge.is-dim {
  background: var(--inset);
  color: var(--text-muted);
}

.h-detail {
  padding: 12px;
  border-top: 1px solid var(--border-subtle);
  background: var(--surface-raised);
}

.d-title {
  font-size: 11px;
  color: var(--text-muted);
  margin-bottom: 8px;
}

.d-codes {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.d-chip {
  padding: 3px 8px;
  border-radius: 4px;
  background: var(--bg);
  border: 1px solid var(--border);
  font-size: 13px;
}

.d-chip.is-exact {
  border-color: var(--success);
  background: color-mix(in srgb, var(--success) 20%, transparent);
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
  font-size: 11px;
}

@media (max-width: 900px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .h-summary {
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
