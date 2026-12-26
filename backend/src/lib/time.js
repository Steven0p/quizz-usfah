export const TZ = 'America/Port-au-Prince';
const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
});

/** 'YYYY-MM-DD' nan lè Pòtoprens */
export const haitiDay = (date) => fmt.format(date);
/** 'YYYY-MM' nan lè Pòtoprens */
export const monthKey = (date) => haitiDay(date).slice(0, 7);

export function previousMonthKey(key) {
  const [y, m] = key.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}
