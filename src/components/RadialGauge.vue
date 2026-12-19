<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    value: number
    max?: number
    display: string
    label: string
    sub?: string
    color?: string
    size?: number
  }>(),
  {
    max: 100,
    sub: '',
    color: '#f59e0b',
    size: 86,
  },
)

const r = 34
const circ = 2 * Math.PI * r
const dashOffset = computed(() => {
  const ratio = Math.max(0, Math.min(1, props.value / Math.max(1, props.max)))
  return circ * (1 - ratio)
})
</script>

<template>
  <div class="gauge">
    <svg :width="size" :height="size" viewBox="0 0 84 84" class="gauge-svg">
      <circle cx="42" cy="42" :r="r" fill="none" stroke="rgba(148,163,184,0.14)" stroke-width="6.5" />
      <circle
        cx="42"
        cy="42"
        :r="r"
        fill="none"
        :stroke="color"
        stroke-width="6.5"
        stroke-linecap="round"
        :stroke-dasharray="circ"
        :stroke-dashoffset="dashOffset"
        transform="rotate(-90 42 42)"
        class="gauge-arc"
      />
      <text x="42" y="45" text-anchor="middle" :fill="color" class="gauge-val">{{ display }}</text>
    </svg>
    <div class="gauge-meta">
      <div class="gauge-label">{{ label }}</div>
      <div v-if="sub" class="gauge-sub">{{ sub }}</div>
    </div>
  </div>
</template>

<style scoped>
.gauge {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: rgba(15, 23, 42, 0.55);
  border: 1px solid var(--border-subtle);
}
.gauge-svg {
  flex-shrink: 0;
}
.gauge-arc {
  transition: stroke-dashoffset 0.45s cubic-bezier(0.22, 1, 0.36, 1);
}
.gauge-val {
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 700;
}
.gauge-meta {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.gauge-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text);
}
.gauge-sub {
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.35;
}
</style>
