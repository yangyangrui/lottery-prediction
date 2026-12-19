<script setup lang="ts">
import { ref } from 'vue'

import AnalyticsView from '@/components/AnalyticsView.vue'
import ExclusionQueueCard from '@/components/ExclusionQueueCard.vue'
import HighLowTrendMatrix from '@/components/HighLowTrendMatrix.vue'
import StrategyLabView from '@/components/StrategyLabView.vue'

const emit = defineEmits<{ (e: 'go-sim'): void }>()

const sub = ref<'queue' | 'lab' | 'trend' | 'cold'>('queue')
</script>

<template>
  <div class="hub-wrap">
    <div class="hub-bar">
      <div class="hub-head">
        <div>
          <div class="eyebrow">QUANT PROBABILITY &amp; BACKTEST · 概率缩水与算法回测中心</div>
          <h2>排除法队列 · 参数调优7天回测 · 高低矩阵 · 冷热统计</h2>
        </div>
        <div class="seg">
          <button type="button" class="seg-btn" :class="{ 'is-on': sub === 'queue' }" @click="sub = 'queue'">
            排除法混合队列
          </button>
          <button type="button" class="seg-btn" :class="{ 'is-on': sub === 'lab' }" @click="sub = 'lab'">
            算法调参 &amp; 7天回测
          </button>
          <button type="button" class="seg-btn" :class="{ 'is-on': sub === 'trend' }" @click="sub = 'trend'">
            近15期高低走势
          </button>
          <button type="button" class="seg-btn" :class="{ 'is-on': sub === 'cold' }" @click="sub = 'cold'">
            历史冷热统计
          </button>
        </div>
      </div>
    </div>

    <div class="hub-stage">
      <div v-show="sub === 'queue'" class="sub-scroll">
        <div class="sub-inner">
          <ExclusionQueueCard />
        </div>
      </div>

      <StrategyLabView v-show="sub === 'lab'" @go-multi="emit('go-sim')" />

      <div v-show="sub === 'trend'" class="sub-scroll">
        <div class="sub-inner">
          <div class="panel">
            <div class="eyebrow">HIGH / LOW TREND · 近15期万千百十高低概率落点矩阵</div>
            <p class="sub-note">金格 = 落在开奖前高概率区(1~5名)，蓝格 = 落在低概率区(6~10名)。点击左侧位置名可即时切换该位设定。</p>
            <HighLowTrendMatrix />
          </div>
        </div>
      </div>

      <AnalyticsView v-show="sub === 'cold'" />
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
  padding: 12px 18px 10px;
  flex-shrink: 0;
  border-bottom: 1px solid var(--border-subtle);
  background: rgba(11, 17, 32, 0.65);
}
.hub-head {
  max-width: 1260px;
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
  font-size: 15px;
}
.seg {
  display: inline-flex;
  background: rgba(7, 11, 20, 0.72);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 3px;
  gap: 3px;
  max-width: 100%;
  overflow-x: auto;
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
.sub-scroll {
  height: 100%;
  overflow-y: auto;
  padding: 16px 18px 28px;
}
.sub-inner {
  max-width: 1260px;
  margin: 0 auto;
}
.panel {
  background: var(--surface-glass);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 16px 18px;
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.sub-note {
  margin: 0;
  font-size: 12px;
  color: var(--text-secondary);
}
@media (max-width: 640px) {
  .hub-bar {
    padding: 10px 12px;
  }
  .sub-scroll {
    padding: 10px 10px 24px;
  }
}
</style>
