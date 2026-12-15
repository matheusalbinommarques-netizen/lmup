import { liveQuery } from 'dexie';
import { db } from './db';
import { addCalendarDays } from './calendar';
import { dateKey } from './rewardService';
import {
  projectCurrentOccurrences,
  projectPlannedOccurrences,
  readPlanningData,
} from './occurrenceService';
import { availableOn, fitDay, type DayFit } from './capacity';
import { weekView } from './week';
import type { DayLoad } from './dayLoad';
import type { Occurrence } from './productivityTypes';
import { todayView } from '$lib/journey/todayView';

export type DayPlan = {
  date: string;
  load: DayLoad;
  fit: DayFit;
  /** Linhas que entram na conta, na ordem do dia (paradas ficam fora). */
  rows: Occurrence[];
};

/**
 * Carga e disponibilidade dos próximos dias para os seletores. Monta os dias
 * com `weekView`, como a Semana: o mesmo dia tem o mesmo total nas duas.
 */
export async function readDayPlans(
  from = dateKey(),
  days = 7,
): Promise<DayPlan[]> {
  return db.transaction('r', db.tables, async () => {
    const today = dateKey();
    const planning = await readPlanningData();
    const { tasks, events, occurrences } = planning;
    const profile = await db.profile.get(1);
    const records = await db.executionRecords.toArray();
    const sessions = await db.savedMissionSessions.toArray();
    return weekView({
      start: from,
      today,
      rows: projectPlannedOccurrences(
        planning,
        from,
        addCalendarDays(from, days - 1),
      ),
      todayRows: todayView(
        {
          tasks,
          events,
          occurrences,
          sessions,
          plannedToday: projectCurrentOccurrences(planning),
        },
        today,
      ).planned,
      tasks,
      routines: await db.routines.toArray(),
      occurrences,
      records,
      days,
    }).map(({ date, load, counted }) => ({
      date,
      rows: counted,
      load,
      fit: fitDay(load.total, availableOn(profile, date)),
    }));
  });
}

/** Lido só enquanto há quem escute (um seletor aberto). */
export const dayPlansQuery = (from?: string, days?: number) =>
  liveQuery(() => readDayPlans(from, days));
