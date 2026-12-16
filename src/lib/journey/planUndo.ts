/** A última mudança de plano que pode ser desfeita e o aviso dela. */
export type PlanUndo = {
  id: string;
  text: string;
  /** Como voltar atrás, quando não é uma mudança de dia. */
  back?: () => Promise<unknown>;
};
export const newPlanId = () => crypto.randomUUID();
