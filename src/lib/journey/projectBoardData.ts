import { dayPlansQuery, type DayPlan } from '$services/dayLoads';
import type { JourneySnapshot } from '$services/journeyQuery';
import { HORIZON_DAYS, projectBoard } from '$services/projectBoard';
import { todayView } from './todayView';

/** Os dias que a conta usa, os mesmos da Semana; lidos só com a tela aberta. */
export function watchPlans(today: string, set: (plans: DayPlan[]) => void) {
  const subscription = dayPlansQuery(today, HORIZON_DAYS).subscribe({
    next: set,
    // Sem os dias a lista continua: só a comparação com o tempo não aparece.
    error: () => set([]),
  });
  return () => subscription.unsubscribe();
}

export const boardOf = (
  data: JourneySnapshot,
  plans: DayPlan[],
  today: string,
) =>
  projectBoard(
    {
      profile: data.profile,
      areas: data.areas,
      tasks: data.tasks,
      events: data.events,
      routines: data.routines,
      occurrences: data.occurrences,
      projects: data.projects,
      executionRecords: data.executionRecords,
      plannedToday: todayView(data, today).planned,
    },
    plans,
    today,
  );
