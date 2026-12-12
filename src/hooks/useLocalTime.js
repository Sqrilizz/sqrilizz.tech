import { useEffect, useMemo, useState } from "react";

export function useLocalTime(timeZone = "Europe/Tallinn") {
  const formatter = useMemo(
    () =>
      new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone,
      }),
    [timeZone],
  );

  const [time, setTime] = useState(() => formatter.format(new Date()));

  useEffect(() => {
    setTime(formatter.format(new Date()));
    const interval = window.setInterval(
      () => setTime(formatter.format(new Date())),
      30000,
    );
    return () => window.clearInterval(interval);
  }, [formatter]);

  return time;
}
