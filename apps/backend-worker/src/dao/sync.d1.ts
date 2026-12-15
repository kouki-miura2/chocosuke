import type {
  DiaryRecord,
  EventRecord,
  ImageRecord,
  ScheduleRecord,
  TopicRecord,
} from 'backend/src/dao/records.ts'
import type { SyncDao } from 'backend/src/dao/sync.interface.ts'

const syncedTables = ['schedules', 'topics', 'events', 'event_images'] as const

export const createSyncDao = (db: D1Database): SyncDao => ({
  readChanges: async (owner, sinceRev) => {
    // Diaries are personal data only: a group unit doesn't query them.
    const tables =
      owner.scope === 'personal' ? [...syncedTables, 'diaries' as const] : [...syncedTables]
    // Both forms walk the (owner_id, rev) index, so rows read stay at the owner's own rows.
    const statements = tables.map((table) =>
      sinceRev === null
        ? db
            .prepare(`SELECT * FROM ${table} WHERE owner_id = ? AND deleted_at IS NULL`)
            .bind(owner.id)
        : db
            .prepare(`SELECT * FROM ${table} WHERE owner_id = ? AND rev > ?`)
            .bind(owner.id, sinceRev),
    )
    const [schedules, topics, events, images, diaries] = await db.batch(statements)
    return {
      schedules: schedules.results as ScheduleRecord[],
      topics: topics.results as TopicRecord[],
      events: events.results as EventRecord[],
      images: images.results as ImageRecord[],
      diaries: (diaries?.results ?? []) as DiaryRecord[],
    }
  },
})
