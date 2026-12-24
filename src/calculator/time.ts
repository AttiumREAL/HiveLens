import type { Job, Result } from './engine';

/** Blender rules from the wiki's Blender page. */
export const SECONDS_PER_ITEM = 5 * 60;
/** One ticket finishes ten of these instead of one. */
export const BULK_TICKET_ITEMS = new Set(['moon-charm', 'gumdrops']);

export const isBlender = (j: Pick<Job, 'recipe'>) => j.recipe.kind === 'blender';
export const jobSeconds = (j: Pick<Job, 'recipe' | 'made'>) => (isBlender(j) ? j.made * SECONDS_PER_ITEM : 0);
export const jobTickets = (j: Pick<Job, 'recipe' | 'made' | 'item'>) => (isBlender(j) ? Math.ceil(j.made / (BULK_TICKET_ITEMS.has(j.item) ? 10 : 1)) : 0);

export interface TimeSummary {
  /** Goals only. */ direct: number; /** Every job, one after another. */ total: number; tickets: number;
  /** Processing time left after spending the ticket budget where it saves most. */ afterTickets: number; ticketsSpent: number;
  /** Rough days at the player's pace, or null when the Blender is not needed. */ days: number | null;
}
export function summarise(result: Pick<Result, 'jobs'>, pace: { offlineVoucher: boolean; dailyHours: number; tickets: number }): TimeSummary {
  const direct = result.jobs.filter((j) => j.isGoal).reduce((s, j) => s + jobSeconds(j), 0);
  const total = result.jobs.reduce((s, j) => s + jobSeconds(j), 0);
  const tickets = result.jobs.reduce((s, j) => s + jobTickets(j), 0);
  let budget = Math.max(0, Math.floor(pace.tickets));
  let afterTickets = total;
  for (const j of [...result.jobs].filter(isBlender).sort((a, b) => Number(BULK_TICKET_ITEMS.has(b.item)) - Number(BULK_TICKET_ITEMS.has(a.item)))) {
    const spend = Math.min(budget, jobTickets(j));
    const items = Math.min(j.made, spend * (BULK_TICKET_ITEMS.has(j.item) ? 10 : 1));
    budget -= spend;
    afterTickets -= items * SECONDS_PER_ITEM;
  }
  const hours = pace.offlineVoucher ? 24 : Math.min(24, Math.max(0, pace.dailyHours));
  return { direct, total, tickets, afterTickets, ticketsSpent: Math.max(0, Math.floor(pace.tickets)) - budget, days: total === 0 ? null : hours ? afterTickets / 3600 / hours : Infinity };
}
