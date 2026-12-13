<script setup lang="ts">
import { ref } from 'vue'

import AnalyticsView from '@/components/AnalyticsView.vue'
import DrawPage from '@/components/DrawPage.vue'
import ForecastView from '@/components/ForecastView.vue'
import HistoryBacktestView from '@/components/HistoryBacktestView.vue'
import SimulatorView from '@/components/SimulatorView.vue'

type BoardTab = 'forecast' | 'sim' | 'history' | 'analytics' | 'draw'

const TAB_STORAGE_KEY = 'plw_active_tab_v1'
function loadInitialTab(): BoardTab {
  try {
    const saved = localStorage.getItem(TAB_STORAGE_KEY)
    if (saved === 'forecast' || saved === 'sim' || saved === 'history' || saved === 'analytics' || saved === 'draw') {
      return saved
    }
  } catch {
    // ignore
  }
  return 'sim'
}

const tab = ref<BoardTab>(loadInitialTab())
const drawOpened = ref(tab.value === 'draw')

const TABS: Array<{ id: BoardTab; label: string }> = [
  { id: 'forecast', label: '选号预测' },
  { id: 'sim', label: '7天盈亏' },
  { id: 'history', label: '往期命中' },
  { id: 'analytics', label: '数据分析' },
  { id: 'draw', label: '开奖记录' },
]

function openTab(next: BoardTab) {
  if (next === 'draw') drawOpened.value = true
  tab.value = next
  try {
    localStorage.setItem(TAB_STORAGE_KEY, next)
  } catch {
    // ignore
  }
}
</script>

<template>
  <div class="app">
    <header class="topbar">
      <div class="brand">
        <h1>排列五 · 算法模拟实验台</h1>
        <p>算法打分 + 运气摇号 · 每期平投 7 天对照</p>
      </div>

      <nav class="desktop-nav" aria-label="主导航">
        <button
          v-for="item in TABS"
          :key="item.id"
          type="button"
          class="nav-btn"
          :class="{ 'is-on': tab === item.id }"
          @click="openTab(item.id)"
        >
          {{ item.label }}
        </button>
      </nav>
    </header>

    <main class="stage">
      <ForecastView v-show="tab === 'forecast'" @go-sim="openTab('sim')" />
      <SimulatorView v-show="tab === 'sim'" />
      <HistoryBacktestView v-show="tab === 'history'" />
      <AnalyticsView v-show="tab === 'analytics'" />
      <DrawPage v-if="drawOpened" v-show="tab === 'draw'" />
    </main>

    <nav class="tabbar" aria-label="底部导航">
      <button
        v-for="item in TABS"
        :key="item.id"
        type="button"
        :class="{ 'is-on': tab === item.id }"
        @click="openTab(item.id)"
      >
        {{ item.label }}
      </button>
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
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
  padding: calc(10px + env(safe-area-inset-top)) 16px 10px;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--surface);
}

.brand {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
}

.topbar h1 {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
}

.topbar p {
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
}

.desktop-nav {
  display: flex;
  gap: 6px;
}

.nav-btn {
  padding: 6px 13px;
  border-radius: 6px;
  font-size: 13px;
  color: var(--text-secondary);
  border: 1px solid transparent;
}

.nav-btn:hover {
  color: var(--text);
  background: rgba(255, 255, 255, 0.04);
}

.nav-btn.is-on {
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  border-color: color-mix(in srgb, var(--accent) 35%, transparent);
  font-weight: 600;
}

.stage {
  flex: 1;
  min-height: 0;
}

.stage > :deep(*) {
  height: 100%;
}

.tabbar {
  display: none;
  grid-template-columns: repeat(5, 1fr);
  flex-shrink: 0;
  border-top: 1px solid var(--border);
  background: var(--surface);
  padding-bottom: env(safe-area-inset-bottom);
}

.tabbar button {
  min-height: 48px;
  color: var(--text-secondary);
  font-size: 12px;
}

.tabbar button.is-on {
  color: var(--accent);
  font-weight: 600;
}

@media (max-width: 760px) {
  .desktop-nav {
    display: none;
  }
  .tabbar {
    display: grid;
  }
}
</style>
