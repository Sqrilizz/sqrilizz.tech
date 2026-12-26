function calendarDaysBetween(from, to) {
  const start = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const end = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((end - start) / 86400000);
}

export function timeAgo(dateString, locale) {
  const date = new Date(dateString);
  const now = new Date(Date.now());
  const diff = now.getTime() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  const formatter = new Intl.RelativeTimeFormat(locale, {
    numeric: "auto",
    style: "narrow",
  });

  if (minutes < 1) return formatter.format(0, "second");
  if (minutes < 60) return formatter.format(-minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 21) return formatter.format(-hours, "hour");
  const days = Math.max(calendarDaysBetween(date, now), 1);
  return formatter.format(-days, "day");
}
