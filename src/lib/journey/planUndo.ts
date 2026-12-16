/** A última mudança de plano que pode ser desfeita e o aviso dela. */
export type PlanUndo = { id: string; text: string };
export const newPlanId = () => crypto.randomUUID();
