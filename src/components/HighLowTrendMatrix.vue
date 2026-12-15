<script setup lang="ts">
import { useLotteryData } from '@/composables/useLotteryData'
import type { PosZonePref } from '@/utils/fourDigitEngine'

const { highLowReview, posZones, cyclePosZone } = useLotteryData()

function zoneLabel(z: PosZonePref): string {
  if (z === 'high') return '高'
  if (z === 'low') return '低'
  return '混'
}
</script>

<template>
  <div v-if="highLowReview" class="matrix-box">
    <div class="hl-box-head">
      <b>近 15 期万 / 千 / 百 / 十 高低概率走势图</b>
      <span class="muted small">
        金格 = 落在高概率区(1~5名) · 蓝格 = 落在低概率区(6~10名) · 点击左侧位置名可直接切换「用高/用低/混」
      </span>
    </div>
    <div class="hl-matrix-scroll">
      <table class="hl-matrix mono">
        <thead>
          <tr>
            <th class="pos-th">位(当前)</th>
            <th v-for="col in highLowReview.recentMatrix" :key="col.period">{{ col.shortPeriod }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(posName, pIdx) in ['万', '千', '百', '十']" :key="posName">
            <th class="pos-th">
              <button
                type="button"
                class="pos-pick-btn"
                :class="`is-${posZones[pIdx]}`"
                title="点击切换该位：高低混 -> 用高 -> 用低"
                @click="cyclePosZone(pIdx)"
              >
                {{ posName }}<small>{{ zoneLabel(posZones[pIdx]) }}</small>
              </button>
            </th>
            <td
              v-for="col in highLowReview.recentMatrix"
              :key="col.period + posName"
              :class="col.flags[pIdx] ? 'cell-high' : 'cell-low'"
            >
              {{ col.flags[pIdx] ? '高' : '低' }}
            </td>
          </tr>
          <tr class="ratio-sum-row">
            <th class="pos-th">高低比</th>
            <td v-for="col in highLowReview.recentMatrix" :key="'r' + col.period">
              {{ col.highCount }}:{{ 4 - col.highCount }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.matrix-box {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 10px 12px;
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
.hl-matrix-scroll {
  overflow-x: auto;
}
.hl-matrix {
  width: 100%;
  border-collapse: separate;
  border-spacing: 3px;
  font-size: 11px;
  min-width: 500px;
}
.hl-matrix th {
  color: var(--text-muted);
  font-weight: 600;
  padding: 4px 2px;
  text-align: center;
}
.pos-th {
  width: 58px;
  white-space: nowrap;
}
.pos-pick-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 700;
}
.pos-pick-btn small {
  font-size: 9px;
  opacity: 0.9;
}
.pos-pick-btn.is-high {
  border-color: var(--accent);
  color: var(--accent);
}
.pos-pick-btn.is-low {
  border-color: var(--info);
  color: var(--info);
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
.mono {
  font-family: var(--font-mono);
}
.muted {
  color: var(--text-muted);
}
.small {
  font-size: 11px;
}
</style>
