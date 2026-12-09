import { useEffect, useState } from "react";
import { todayISO } from "../utils/formatDate";

export function useCalendarDate() {
  const [today, setToday] = useState(todayISO);
  useEffect(() => {
    let timer;
    const schedule = () => {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = window.setTimeout(() => {
        setToday(todayISO());
        schedule();
      }, Math.max(1000, next.getTime() - now.getTime() + 50));
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, []);
  return today;
}
