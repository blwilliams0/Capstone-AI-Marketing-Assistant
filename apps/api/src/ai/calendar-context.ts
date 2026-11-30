import { addCalendarDays, marketingOccasions } from '@the-pocket/shared';
import { recentPacificWindow } from '../performance/context.js';

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' });
const dayOf = (date: string) => ({ date, weekday: weekday.format(new Date(date + 'T00:00:00Z')) });

export function advisorCalendar(now: Date) {
  const today = recentPacificWindow(now).through;
  return { timezone: 'America/Los_Angeles', today: dayOf(today), tomorrow: dayOf(addCalendarDays(today, 1)),
    upcomingObservances: marketingOccasions(today, addCalendarDays(today, 60))
      .map(({ day, title, observed }) => ({ ...dayOf(day), title, observed: !!observed })) };
}
