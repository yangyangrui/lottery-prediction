<script setup lang="ts">
import { ref } from 'vue'

import AnalyticsView from '@/components/AnalyticsView.vue'
import DrawPage from '@/components/DrawPage.vue'

const sub = ref<'analytics' | 'draw'>('analytics')
const drawLoaded = ref(false)

function openSub(next: 'analytics' | 'draw') {
  if (next === 'draw') drawLoaded.value = true
  sub.value = next
}
</script>

<template>
  <div class="hub-wrap">
    <div class="hub-bar">
      <div class="seg">
        <button type="button" class="seg-btn" :class="{ 'is-on': sub === 'analytics' }" @click="openSub('analytics')">
          📊 历史冷热与形态分析
        </button>
        <button type="button" class="seg-btn" :class="{ 'is-on': sub === 'draw' }" @click="openSub('draw')">
          🎱 官方开奖历史档案
        </button>
      </div>
    </div>
    <div class="hub-stage">
      <AnalyticsView v-show="sub === 'analytics'" />
      <DrawPage v-if="drawLoaded" v-show="sub === 'draw'" />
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
  padding: 12px 20px 0;
  flex-shrink: 0;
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
  padding: 6px 14px;
  font-size: 12px;
  border-radius: 4px;
  color: var(--text-secondary);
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
</style>
