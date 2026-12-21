import { db } from './db';
import { liveQuery } from 'dexie';
export function settingsQuery() {
  return liveQuery(() =>
    db.transaction('r', db.tables, async () => {
      // Não manter os dados de todas as jornadas em memória ao listar as cópias.
      const recoveries: SettingsSnapshot['recoveries'] = [];
      await db.recoverySnapshots
        .orderBy('createdAt')
        .reverse()
        .each((row) => {
          recoveries.push({
            id: row.id,
            createdAt: row.createdAt,
            reason: row.reason,
            tasks: row.data.tasks?.length ?? 0,
          });
        });
      return {
        profile: await db.profile.get(1),
        tasks: await db.tasks.count(),
        projects: await db.projects.count(),
        objectives: await db.objectives.count(),
        events: await db.activityEvents.count(),
        recoveries,
      };
    }),
  );
}
export type SettingsSnapshot = {
  profile?: import('./db').Profile;
  tasks: number;
  projects: number;
  objectives: number;
  events: number;
  recoveries: {
    id: string;
    createdAt: string;
    reason: string;
    tasks: number;
  }[];
};
