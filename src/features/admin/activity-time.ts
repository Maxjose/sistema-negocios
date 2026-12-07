// El registro global del administrador utiliza la hora de Venezuela.
export const ACTIVITY_TIME_ZONE = "America/Caracas";

const activityFormatter = new Intl.DateTimeFormat("es-VE", {
  dateStyle: "medium",
  timeStyle: "short",
  hourCycle: "h23",
  timeZone: ACTIVITY_TIME_ZONE,
});

export function formatActivityTime(timestamp: string) {
  return activityFormatter.format(new Date(timestamp));
}

export function getActivityDateBounds(from?: string, to?: string) {
  // Las fechas del filtro representan días completos en Venezuela (UTC−4).
  const start = from ? new Date(`${from}T00:00:00-04:00`).toISOString() : undefined;
  let end: string | undefined;
  if (to) {
    const nextDay = new Date(`${to}T00:00:00-04:00`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    end = nextDay.toISOString();
  }
  return { start, end };
}
