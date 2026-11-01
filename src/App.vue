<script setup lang="ts">
import { ref } from 'vue'

import DrawPage from '@/components/DrawPage.vue'
import ForecastPage from '@/components/ForecastPage.vue'

type BoardTab = 'draw' | 'forecast'

const tab = ref<BoardTab>('draw')
/** 预测第一次点开才挂上，避免一进页面就连算开奖和概率 */
const forecastOpened = ref(false)

/** 切到开奖或预测。预测点开后保留计算结果，再切走不会重头请求 */
function openTab(next: BoardTab) {
  if (next === 'forecast') forecastOpened.value = true
  tab.value = next
}
</script>

<template>
  <div class="app">
    <header class="topbar">
      <h1>排列五</h1>
      <p>开奖与下一期</p>
    </header>

    <main class="stage">
      <DrawPage v-show="tab === 'draw'" />
      <ForecastPage v-if="forecastOpened" v-show="tab === 'forecast'" />
    </main>

    <nav class="tabbar">
      <button type="button" :class="{ 'is-on': tab === 'draw' }" @click="openTab('draw')">开奖</button>
      <button type="button" :class="{ 'is-on': tab === 'forecast' }" @click="openTab('forecast')">预测</button>
    </nav>
  </div>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100dvh;
  min-height: 0;
}

.topbar {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-shrink: 0;
  padding: calc(10px + env(safe-area-inset-top)) 14px 8px;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--surface);
}

.topbar h1 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}

.topbar p {
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
}

.stage {
  flex: 1;
  min-height: 0;
}

.stage > :deep(*) {
  height: 100%;
}

.tabbar {
  display: grid;
  grid-template-columns: 1fr 1fr;
  flex-shrink: 0;
  border-top: 1px solid var(--border);
  background: var(--surface);
  padding-bottom: env(safe-area-inset-bottom);
}

.tabbar button {
  min-height: 48px;
  color: var(--text-secondary);
  font-size: 15px;
}

.tabbar button.is-on {
  color: var(--accent);
  font-weight: 600;
}
</style>
