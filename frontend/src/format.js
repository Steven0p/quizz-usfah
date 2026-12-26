const dateTime = new Intl.DateTimeFormat('fr-FR', { timeZone: 'America/Port-au-Prince', dateStyle: 'short', timeStyle: 'short' });
export const date = (v) => (v ? dateTime.format(new Date(v)) : '—');
export const duration = (ms) => (ms == null ? '—' : ms < 60000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`);
export const currentMonth = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Port-au-Prince', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
