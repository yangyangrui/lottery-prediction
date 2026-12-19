<script setup lang="ts">
import { ref } from 'vue'

import DailyLedgerView from '@/components/DailyLedgerView.vue'
import MultiSimLedgerView from '@/components/MultiSimLedgerView.vue'

const sub = ref<'multi' | 'daily'>('multi')
</script>

<template>
  <div class="hub-wrap">
    <div class="hub-bar">
      <div class="hub-head">
        <div>
          <div class="eyebrow">SIMULATION LEDGER · 模拟单管理中心</div>
          <h2>多人模拟单排行 &amp; 每日推荐历史账本</h2>
        </div>
        <div class="seg">
          <button type="button" class="seg-btn" :class="{ 'is-on': sub === 'multi' }" @click="sub = 'multi'">
            多人模拟单大厅
          </button>
          <button type="button" class="seg-btn" :class="{ 'is-on': sub === 'daily' }" @click="sub = 'daily'">
            每日推荐历史账本
          </button>
        </div>
      </div>
    </div>

    <div class="hub-stage">
      <MultiSimLedgerView v-show="sub === 'multi'" />
      <DailyLedgerView v-show="sub === 'daily'" />
    </div>
  </div>
</template>

<style scoped>
.hub-wrap {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.hub-bar {
  padding: 14px 18px 10px;
  flex-shrink: 0;
  border-bottom: 1px solid var(--border-subtle);
  background: rgba(11, 17, 32, 0.55);
}
.hub-head {
  max-width: 1240px;
  margin: 0 auto;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.eyebrow {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}
.hub-head h2 {
  margin: 3px 0 0;
  font-size: 16px;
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
  padding: 6px 12px;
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
.hub-stage {
  flex: 1;
  min-height: 0;
}
.hub-stage > :deep(*) {
  height: 100%;
}
@media (max-width: 640px) {
  .hub-bar {
    padding: 10px 12px;
  }
}
</style>
