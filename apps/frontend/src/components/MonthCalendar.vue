<script setup lang="ts">
import { LIMITS } from 'utils'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import type { CalendarEntry } from '../composables/useAppData.ts'
import {
  type BarSegment,
  fitSegments,
  itemsOnDay,
  layoutWeek,
  monthWeeks,
} from '../lib/calendar.ts'
import { weekdayOf } from '../lib/format.ts'
import { holidayName } from '../lib/holidays.ts'

// Month view (docs/spec.md "カレンダー（月表示）"): Vuetify's `v-calendar` for the grid, with the
// bars/dots drawn in the `day` slot from `lib/calendar.ts`, fitted to the cell height.

const props = defineProps<{
  entries: CalendarEntry[]
  /** Any date in the month to show. */
  month: string
  today: string
  selected: string | null
  weekStart: 0 | 1
  monthStyle: 'bar' | 'dot'
  /** Days with a diary entry: a mark at the bottom of the cell. */
  diaryDates: Set<string>
}>()
const emit = defineEmits<{ selectDay: [date: string] }>()

const weeks = computed(() => monthWeeks(props.month, props.weekStart))

const segmentsByDate = computed(() => {
  const all = new Map<string, BarSegment<CalendarEntry>[]>()
  for (const week of weeks.value) {
    for (const [date, segments] of layoutWeek(props.entries, week)) all.set(date, segments)
  }
  return all
})

// How many bars fit: measured from the rendered cell height.
const BAR_HEIGHT = 17
const LABEL_HEIGHT = 42
const root = ref<HTMLElement | null>(null)
const cellHeight = ref(80)
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(() => {
    const cell = root.value?.querySelector('.v-calendar-weekly__day')
    if (cell) cellHeight.value = cell.clientHeight
  })
  if (root.value) observer.observe(root.value)
})
onBeforeUnmount(() => observer?.disconnect())
const maxLanes = computed(() =>
  Math.max(1, Math.floor((cellHeight.value - LABEL_HEIGHT) / BAR_HEIGHT)),
)
// A day with a diary keeps room for its mark below the bars.
const MARK_HEIGHT = 12
const lanesWithMark = computed(() =>
  Math.max(1, Math.floor((cellHeight.value - LABEL_HEIGHT - MARK_HEIGHT) / BAR_HEIGHT)),
)
const lanesOn = (date: string) =>
  props.diaryDates.has(date) ? lanesWithMark.value : maxLanes.value

const dayColor = (date: string) => {
  if (date.slice(0, 7) !== props.month.slice(0, 7)) return 'rgba(0,0,0,.38)'
  const weekday = weekdayOf(date)
  if (weekday === 0 || holidayName(date)) return '#C62828'
  if (weekday === 6) return '#1F5FBF'
  return '#1B1C1E'
}

const weekdayLabel = (weekday: number) => ['日', '月', '火', '水', '木', '金', '土'][weekday]
</script>

<template>
  <div ref="root" class="month">
    <!-- Vuetify 4 orders the columns by `first-day-of-week`; `weekdays` only picks which to show. -->
    <v-calendar
      type="month"
      :model-value="month"
      :now="today"
      :first-day-of-week="weekStart"
      :weekday-format="(day: { weekday: number }) => weekdayLabel(day.weekday)"
      @click:day="(_: unknown, day: { date: string }) => emit('selectDay', day.date)"
    >
      <template #day-label="{ date, day }">
        <div class="month__label" @click.stop="emit('selectDay', date)">
          <span
            class="month__num"
            :class="{
              'month__num--today': date === today,
              'month__num--selected': date === selected,
            }"
            :style="date === today ? undefined : { color: dayColor(date) }"
            >{{ day }}</span
          >
          <span v-if="holidayName(date)" class="month__holiday">{{ holidayName(date) }}</span>
        </div>
      </template>
      <template #day="{ date }">
        <div class="month__events" @click.stop="emit('selectDay', date)">
          <template v-if="monthStyle === 'dot'">
            <div class="month__dots">
              <span
                v-for="entry in itemsOnDay(entries, date).slice(0, LIMITS.monthDotsPerDay)"
                :key="entry.id"
                class="month__dot"
                :style="{ background: entry.color }"
              />
            </div>
          </template>
          <template v-else>
            <template
              v-for="fit in [fitSegments(segmentsByDate.get(date) ?? [], lanesOn(date))]"
              :key="date"
            >
              <div
                v-for="segment in fit.shown"
                :key="segment.item.id"
                class="month__bar"
                :class="{
                  'month__bar--start': segment.isStart,
                  'month__bar--end': segment.isEnd,
                }"
                :style="{ top: `${segment.lane * BAR_HEIGHT}px`, background: segment.item.color }"
              >
                {{ segment.showTitle ? segment.item.title : '&nbsp;' }}
              </div>
              <div
                v-if="fit.more > 0"
                class="month__more"
                :style="{ top: `${(lanesOn(date) - 1) * BAR_HEIGHT}px` }"
              >
                +{{ fit.more }}
              </div>
            </template>
          </template>
          <v-icon
            v-if="diaryDates.has(date)"
            icon="mdi-notebook-outline"
            size="11"
            class="month__diary"
            aria-label="日記あり"
          />
        </div>
      </template>
    </v-calendar>
  </div>
</template>

<style scoped>
.month {
  height: 100%;
  min-height: 0;
}

.month :deep(.v-calendar) {
  height: 100%;
}

.month :deep(.v-calendar-weekly__day) {
  cursor: pointer;
}

.month :deep(.v-calendar-weekly__day-label) {
  margin: 2px 0 0;
}

.month__label {
  display: flex;
  flex-direction: column;
  align-items: center;
  /* The top padding keeps the selected day's outline inside the clipped label. */
  height: 39px;
  padding-top: 3px;
  overflow: hidden;
}

.month__num {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 11px;
  font-size: 12px;
  font-weight: 500;
}

.month__num--today {
  background: rgb(var(--v-theme-primary));
  color: #fff;
}

.month__num--selected:not(.month__num--today) {
  outline: 2px solid rgb(var(--v-theme-primary));
}

.month__holiday {
  max-width: 100%;
  overflow: hidden;
  color: #c62828;
  font-size: 9px;
  line-height: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.month__events {
  position: absolute;
  inset: 42px 0 0;
}

.month__bar {
  position: absolute;
  left: 0;
  right: 0;
  height: 15px;
  padding: 0 3px;
  overflow: hidden;
  color: #fff;
  font-size: 10px;
  line-height: 15px;
  white-space: nowrap;
}

.month__bar--start {
  left: 2px;
  border-top-left-radius: 4px;
  border-bottom-left-radius: 4px;
}

.month__bar--end {
  right: 2px;
  border-top-right-radius: 4px;
  border-bottom-right-radius: 4px;
}

.month__more {
  position: absolute;
  left: 4px;
  color: #5b5f68;
  font-size: 10px;
  font-weight: 500;
  line-height: 15px;
}

.month__diary {
  position: absolute;
  right: 3px;
  bottom: 1px;
  color: rgb(var(--v-theme-primary));
}

.month__dots {
  display: flex;
  justify-content: center;
  gap: 3px;
  padding-top: 2px;
}

.month__dot {
  width: 6px;
  height: 6px;
  border-radius: 3px;
}
</style>
