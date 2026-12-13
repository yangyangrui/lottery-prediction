<script setup lang="ts">
import { computed } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import { FOUR_POSITIONS, playLabelOf } from '@/utils/fourDigitEngine'

const { mask, codesPerPos, luck, seed, toggleMaskPos, setCodesPerPos, setLuck, reroll } = useLotteryData()

const luckPct = computed({
  get: () => Math.round(luck.value * 100),
  set: (v: number) => setLuck(v / 100),
})

const luckLabel = computed(() => {
  const v = luck.value
  if (v <= 0.05) return '纯算法'
  if (v < 0.45) return '算法为主 + 少量运气'
  if (v < 0.8) return '算法与运气各半'
  return '偏运气（接近随机）'
})
</script>

<template>
  <div class="setup">
    <div class="row">
      <span class="lbl">定位位置（选 2~4 个）</span>
      <div class="pos-toggles">
        <button
          v-for="(name, i) in FOUR_POSITIONS"
          :key="name"
          type="button"
          class="pos-btn"
          :class="{ 'is-on': mask[i] }"
          @click="toggleMaskPos(i)"
        >
          {{ name }}
        </button>
      </div>
      <span class="play-label">{{ playLabelOf(mask) }}</span>
    </div>

    <div class="row">
      <span class="lbl">每位选几个号</span>
      <div class="seg">
        <button
          v-for="n in [3, 4, 5]"
          :key="n"
          type="button"
          class="seg-btn"
          :class="{ 'is-on': codesPerPos === n }"
          @click="setCodesPerPos(n)"
        >
          {{ n }} 码
        </button>
      </div>
    </div>

    <div class="row">
      <span class="lbl">运气成分</span>
      <input v-model.number="luckPct" type="range" min="0" max="100" step="5" class="luck-range" />
      <span class="luck-val mono">{{ luckPct }}%</span>
      <span class="luck-txt">{{ luckLabel }}</span>
      <button type="button" class="shake-btn" @click="reroll">🎲 摇一摇（第 {{ seed }} 次）</button>
    </div>
  </div>
</template>

<style scoped>
.setup {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.lbl {
  font-size: 12px;
  color: var(--text-secondary);
  min-width: 112px;
}
.pos-toggles {
  display: flex;
  gap: 6px;
}
.pos-btn {
  width: 40px;
  height: 34px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text-secondary);
  font-weight: 700;
}
.pos-btn.is-on {
  background: color-mix(in srgb, var(--accent) 20%, transparent);
  border-color: var(--accent);
  color: var(--accent);
}
.play-label {
  font-size: 13px;
  font-weight: 700;
  color: var(--accent);
}
.seg {
  display: inline-flex;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 2px;
}
.seg-btn {
  padding: 5px 12px;
  font-size: 12px;
  border-radius: 4px;
  color: var(--text-secondary);
}
.seg-btn.is-on {
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--accent);
  font-weight: 700;
}
.luck-range {
  width: 160px;
  accent-color: var(--accent);
}
.luck-val {
  font-size: 13px;
  color: var(--accent);
  min-width: 36px;
}
.luck-txt {
  font-size: 12px;
  color: var(--text-muted);
}
.shake-btn {
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  background: color-mix(in srgb, var(--info) 18%, transparent);
  border: 1px solid color-mix(in srgb, var(--info) 50%, transparent);
  color: var(--info);
}
.mono {
  font-family: var(--font-mono);
}
</style>
