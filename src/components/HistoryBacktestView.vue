<script setup lang="ts">
import { computed, ref } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import { isLineHit, PORTFOLIO_METAS, type ComboPortfolioMode } from '@/utils/fourDigitEngine'

const {
  loading,
  errorText,
  maxLines,
  portfolioMode,
  evalWeeks,
  historyEval,
  setMaxLines,
  setPortfolioMode,
  setEvalWeeks,
  refresh,
} = useLotteryData()

const onlyHits = ref(false)
const searchQuery = ref('')
const expandedPeriod = ref<string | null>(null)

const filteredRows = computed(() => {
  const rows = historyEval.value?.rowsNewestFirst ?? []
  const q = searchQuery.value.trim()
  return rows.filter((r) => {
    if (q && !r.period.includes(q) && !r.day.includes(q)) return false
    if (onlyHits.value) return r.hit2Count > 0 || r.hit3Count > 0 || r.hit4Count > 0
    return true
  })
})

function toggleExpand(period: string) {
  expandedPeriod.value = expandedPeriod.value === period ? null : period
}
</script>

<template>
  <div class="page-scroll">
    <div class="page-inner">
      <section class="card top-bar">
        <div>
          <h2>往期二字定 / 三字定 / 四字定命中记录</h2>
          <p class="sub-desc">逐期检验每期 ≤30 组金字塔方案在真实历史开奖中的命中期次与中奖快译码。</p>
        </div>

        <div class="controls">
          <div class="seg">
            <button
              v-for="k in ['pyramid_22_5_3', 'steady_24_4_2', 'dual_20_6_4'] as ComboPortfolioMode[]"
              :key="k"
              type="button"
              class="seg-btn"
              :class="{ 'is-on': portfolioMode === k }"
              @click="setPortfolioMode(k)"
            >
              {{ PORTFOLIO_METAS[k].name.split('（')[0] }}
            </button>
          </div>
          <div class="seg">
            <button
              v-for="n in [20, 25, 30]"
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

      <div v-if="loading && !historyEval" class="loading-box">正在核对往期二/三/四字定命中情况…</div>

      <template v-if="historyEval">
        <section class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-lbl">二字定命中期数</span>
            <strong class="kpi-val mono is-green">
              {{ historyEval.periodsWithHit2 }} / {{ historyEval.total }} 期
            </strong>
            <span class="kpi-sub">
              单期触发率 {{ ((historyEval.periodsWithHit2 / Math.max(1, historyEval.total)) * 100).toFixed(1) }}%（共中 {{ historyEval.totalHit2Bets }} 注）
            </span>
          </div>

          <div class="kpi-card">
            <span class="kpi-lbl">三字定命中期数</span>
            <strong class="kpi-val mono is-gold">{{ historyEval.periodsWithHit3 }} 期</strong>
            <span class="kpi-sub">共命中 {{ historyEval.totalHit3Bets }} 注（1:950 高倍放大）</span>
          </div>

          <div class="kpi-card">
            <span class="kpi-lbl">四字定命中期数</span>
            <strong class="kpi-val mono is-cyan">{{ historyEval.periodsWithHit4 }} 期</strong>
            <span class="kpi-sub">共命中 {{ historyEval.totalHit4Bets }} 注（1:9500 大奖暴击）</span>
          </div>

          <div class="kpi-card">
            <span class="kpi-lbl">平均几期见一次回头钱</span>
            <strong class="kpi-val mono">
              {{
                historyEval.periodsWithHit2 > 0
                  ? (historyEval.total / historyEval.periodsWithHit2).toFixed(1)
                  : '—'
              }}
              期
            </strong>
            <span class="kpi-sub">远短于 7 天周期上限，保障周内回血</span>
          </div>
        </section>

        <section class="card">
          <div class="filter-bar">
            <div class="left-chips">
              <button
                type="button"
                class="chip-btn"
                :class="{ 'is-on': !onlyHits }"
                @click="onlyHits = false"
              >
                全部 ({{ historyEval.total }})
              </button>
              <button
                type="button"
                class="chip-btn"
                :class="{ 'is-on': onlyHits }"
                @click="onlyHits = true"
              >
                仅看中奖期 ({{ historyEval.periodsWithHit2 }})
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
              :class="{ 'is-hit': r.hit2Count > 0 || r.hit3Count > 0 || r.hit4Count > 0 }"
            >
              <button type="button" class="h-summary" @click="toggleExpand(r.period)">
                <div class="c-period">
                  <strong class="mono">{{ r.period }}</strong>
                  <small class="muted">{{ r.day }}</small>
                </div>

                <div class="c-open">
                  <span class="small muted">实际开奖</span>
                  <div class="balls mono">
                    <span v-for="(d, idx) in r.actualDigits4" :key="idx" class="b">{{ d }}</span>
                    <span class="b is-fifth">{{ r.actual5th }}</span>
                  </div>
                </div>

                <div class="c-focus mono small">
                  主攻：{{ r.prediction.focusPairLabel }}
                  <span v-if="r.matchedCodes5.length > 0" class="matched-inline">
                    · 命中 {{ r.matchedCodes5.join(' ') }}
                  </span>
                </div>

                <div class="c-status">
                  <span v-if="r.hit4Count > 0" class="badge is-cyan">中四字定!</span>
                  <span v-else-if="r.hit3Count > 0" class="badge is-gold">中三字定!</span>
                  <span v-else-if="r.hit2Count > 0" class="badge is-green">中二字定 ({{ r.hit2Count }}注)</span>
                  <span v-else class="badge is-dim">未中</span>
                  <small class="muted">{{ expandedPeriod === r.period ? '收起' : '看当时30组' }}</small>
                </div>
              </button>

              <div v-if="expandedPeriod === r.period" class="h-detail mono">
                <div class="d-title">
                  当时推算的全部 {{ r.prediction.allLines.length }} 组快译码（绿色高亮为当期实际命中注）：
                </div>
                <div class="d-codes">
                  <span
                    v-for="l in r.prediction.allLines"
                    :key="l.tier + '-' + l.code5"
                    class="d-chip"
                    :class="{ 'is-exact': isLineHit(l, r.actualDigits4) }"
                  >
                    {{ l.code5 }}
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
  grid-template-columns: 110px 165px 1fr 140px;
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
  font-size: 13px;
  font-weight: 700;
  background: var(--accent);
  color: #111;
}

.b.is-fifth {
  background: var(--inset);
  color: var(--text-muted);
  opacity: 0.45;
}

.c-focus {
  color: var(--text-secondary);
}

.matched-inline {
  color: var(--success);
  font-weight: 700;
}

.badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
}
.badge.is-green {
  background: color-mix(in srgb, var(--success) 20%, transparent);
  color: var(--success);
}
.badge.is-gold {
  background: color-mix(in srgb, var(--accent) 20%, transparent);
  color: var(--accent);
}
.badge.is-cyan {
  background: color-mix(in srgb, var(--info) 20%, transparent);
  color: var(--info);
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
  background: color-mix(in srgb, var(--success) 22%, transparent);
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
