<script setup lang="ts">
import { ref } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import type { BigTierComboHit } from '@/utils/fourDigitEngine'

const { codesPerPos, luck, tiers, scanBigTierCombos, applyBigTierCombo } = useLotteryData()

const scanResult = ref<{
  scannedPeriods: number
  scannedCombos: number
  snapshotLabel: string
  hits: BigTierComboHit[]
} | null>(null)
const appliedKey = ref('')

function runScan() {
  const c4 = tiers.value[4].enabled && tiers.value[4].count > 0 ? tiers.value[4].count : 5
  const c5 = tiers.value[5].enabled && tiers.value[5].count > 0 ? tiers.value[5].count : 5
  const res = scanBigTierCombos(45, 80)
  scanResult.value = {
    ...res,
    snapshotLabel: `核心${codesPerPos.value}码 · 运气${Math.round(luck.value * 100)}% · 四字${c4}注 / 五字${c5}注`,
  }
  appliedKey.value = ''
}

function onApply(hit: BigTierComboHit) {
  applyBigTierCombo(hit)
  appliedKey.value = `${hit.period}-${hit.tier}-${hit.patternKey}-${hit.seed}`
}
</script>

<template>
  <div class="scan-wrap">
    <div class="scan-bar">
      <div class="scan-info">
        <b>历史四字定 / 五字定命中组合反查</b>
        <span class="muted small">按近 45 期开奖反查「万千百十高低组合 + 种子(1~80)」中出过四/五字定的组合</span>
      </div>
      <div class="scan-btns">
        <button type="button" class="scan-btn" @click="runScan">
          {{ scanResult ? '重新扫描近45期' : '🔍 查哪些组合中过四/五字定' }}
        </button>
        <button v-if="scanResult" type="button" class="close-btn" @click="scanResult = null">收起</button>
      </div>
    </div>

    <div v-if="scanResult" class="scan-body">
      <div class="scan-meta mono muted">
        本次按 <b class="gold">{{ scanResult.snapshotLabel }}</b> 扫描近 {{ scanResult.scannedPeriods }} 期（共 {{ scanResult.scannedCombos }} 组方案），
        找到 <b class="gold">{{ scanResult.hits.length }}</b> 条四/五字定命中记录（五字定优先）：
      </div>

      <div v-if="scanResult.hits.length === 0" class="scan-empty">
        近 {{ scanResult.scannedPeriods }} 期在当前核心池与 80 个种子内暂未扫到四/五字定命中（可切换核心5码或调高运气后再扫）。
      </div>

      <div v-else class="scan-table-wrap">
        <table class="scan-table mono">
          <thead>
            <tr>
              <th>期号</th>
              <th>开奖号</th>
              <th>档位</th>
              <th>命中组合</th>
              <th>打法组数</th>
              <th>核心 / 运气</th>
              <th>高低组合</th>
              <th>命中种子</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="h in scanResult.hits"
              :key="`${h.period}-${h.tier}-${h.patternKey}-${h.seed}-${h.code}`"
            >
              <td>{{ h.period }}</td>
              <td class="gold">{{ h.actual5Str }}</td>
              <td>
                <span class="tier-tag" :class="`is-t${h.tier}`">
                  {{ h.tier === 5 ? '五字定' : '四字定' }}
                </span>
              </td>
              <td>
                <b class="hit-code" :class="`is-t${h.tier}`">{{ h.code }} x{{ h.mult }}</b>
              </td>
              <td :title="`全档参考：${h.betPlanLabel}`">
                {{ h.tier === 5 ? '五字' : '四字' }}<b>{{ h.tierCount }}注</b>
                <small class="muted">(第{{ h.rankInTier }}注中)</small>
              </td>
              <td>核心{{ h.codesPerPos }}码 · <b class="gold">{{ h.luckPct }}%</b></td>
              <td>{{ h.patternLabel }}</td>
              <td>#{{ h.seed }}</td>
              <td>
                <button type="button" class="use-btn" @click="onApply(h)">
                  {{ appliedKey === `${h.period}-${h.tier}-${h.patternKey}-${h.seed}` ? '已套用 ✓' : '套用此组合' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<style scoped>
.scan-wrap {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 10px 12px;
  margin-bottom: 10px;
}
.scan-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.scan-info {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
}
.scan-btns {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.scan-btn {
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  border: 1px solid color-mix(in srgb, var(--info) 55%, transparent);
  background: color-mix(in srgb, var(--info) 16%, transparent);
  color: var(--info);
}
.close-btn {
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 11px;
  border: 1px solid var(--border);
  color: var(--text-muted);
}
.scan-body {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--border-subtle);
}
.scan-meta {
  font-size: 11px;
  margin-bottom: 8px;
}
.scan-empty {
  font-size: 12px;
  color: var(--text-muted);
  padding: 8px 0;
}
.scan-table-wrap {
  max-height: 240px;
  overflow: auto;
}
.scan-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
.scan-table th,
.scan-table td {
  padding: 5px 8px;
  text-align: left;
  border-bottom: 1px solid var(--border-subtle);
  white-space: nowrap;
}
.scan-table th {
  color: var(--text-muted);
  font-size: 11px;
}
.tier-tag {
  font-size: 11px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
}
.tier-tag.is-t4 {
  background: color-mix(in srgb, var(--info) 18%, transparent);
  color: var(--info);
}
.tier-tag.is-t5 {
  background: rgba(188, 140, 255, 0.2);
  color: #bc8cff;
}
.hit-code.is-t4 {
  color: var(--info);
}
.hit-code.is-t5 {
  color: #bc8cff;
}
.use-btn {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 4px;
  border: 1px solid color-mix(in srgb, var(--accent) 55%, transparent);
  color: var(--accent);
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
.gold {
  color: var(--accent);
}
</style>
