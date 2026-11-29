import { useEffect, useState } from 'react';

/** An open page closes at the saved instant, including after browser sleep. */
export function useDeadlineClock(instant?: string) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!instant) return;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      clearTimeout(timer);
      const clock = new Date();
      setNow(clock);
      const remaining = Date.parse(instant) - clock.getTime();
      if (remaining > 0) timer = setTimeout(check, Math.min(remaining, 60_000));
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [instant]);
  return now;
}
