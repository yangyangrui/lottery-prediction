<script setup lang="ts">
import { ref } from 'vue'

import ForecastView from '@/components/ForecastView.vue'
import HistoryBacktestView from '@/components/HistoryBacktestView.vue'
import PlaySetup from '@/components/PlaySetup.vue'
import SimulatorView from '@/components/SimulatorView.vue'

const emit = defineEmits<{ (e: 'go-multi'): void }>()

const subTab = ref<'forecast' | 'weekly' | 'history'>('forecast')
const showParams = ref(true)
</script>

<template>
  <div class="lab-scroll">
    <div class="lab-inner">
      <section class="panel lab-head">
        <div>
          <div class="eyebrow">STRATEGY WORKBENCH · 统一策略实验室</div>
          <h2>一套参数，全局联动选号 / 7天盈亏 / 往期核对</h2>
          <p class="sub">所有自定义打法参数集中在这里调节，不再在多个页面重复出现。</p>
        </div>
        <div class="lab-ctrls">
          <div class="seg">
            <button type="button" class="seg-btn" :class="{ 'is-on': subTab === 'forecast' }" @click="subTab = 'forecast'">
              🎯 当期选号与走势
            </button>
            <button type="button" class="seg-btn" :class="{ 'is-on': subTab === 'weekly' }" @click="subTab = 'weekly'">
              📈 7天自然周盈亏
            </button>
            <button type="button" class="seg-btn" :class="{ 'is-on': subTab === 'history' }" @click="subTab = 'history'">
              📋 逐期命中核对
            </button>
          </div>
          <button type="button" class="ghost-btn" @click="showParams = !showParams">
            {{ showParams ? '收起参数面板 ▲' : '展开参数面板 ▼' }}
          </button>
        </div>
      </section>

      <section v-if="showParams" class="panel">
        <PlaySetup />
      </section>

      <ForecastView v-show="subTab === 'forecast'" embedded @go-sim="emit('go-multi')" />
      <SimulatorView v-show="subTab === 'weekly'" embedded />
      <HistoryBacktestView v-show="subTab === 'history'" embedded />
    </div>
  </div>
</template>

<style scoped>
.lab-scroll {
  height: 100%;
  overflow-y: auto;
  padding: 18px 20px 28px;
}
.lab-inner {
  max-width: 1260px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.panel {
  background: var(--surface-glass);
  backdrop-filter: blur(12px);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 16px 18px;
  box-shadow: var(--shadow-card);
}
.lab-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.eyebrow {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--text-muted);
}
.lab-head h2 {
  margin: 4px 0 0;
  font-size: 17px;
}
.sub {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-secondary);
}
.lab-ctrls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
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
}
.seg-btn.is-on {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 700;
}
.ghost-btn {
  padding: 6px 11px;
  border-radius: var(--radius-sm);
  font-size: 12px;
  border: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.03);
  color: var(--text-secondary);
}
@media (max-width: 640px) {
  .lab-scroll {
    padding: 12px;
  }
}
</style>
