// Event times are entered as wall-clock date + time in the event's timezone (not the browser's)
// and stored as UTC instants. Intl does the timezone math, so no date library is needed.

export const DEFAULT_TIMEZONE = 'Asia/Kolkata'

function zonedParts(utcMs: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs))
  return Object.fromEntries(parts.map((p) => [p.type, p.value])) as Record<string, string>
}

/** Offset of `timeZone` from UTC at the given instant, in ms. */
function offsetMs(utcMs: number, timeZone: string): number {
  const p = zonedParts(utcMs, timeZone)
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utcMs
}

/** "2027-02-10" + "09:00" in "Asia/Kolkata" -> "2027-02-10T03:30:00.000Z". */
export function zonedToIso(date: string, time: string, timeZone: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const [h, min] = time.split(':').map(Number)
  const wall = Date.UTC(y, m - 1, d, h, min)
  const guess = wall - offsetMs(wall, timeZone)
  // Second pass: the offset at the real instant can differ from the guess near DST changes.
  return new Date(wall - offsetMs(guess, timeZone)).toISOString()
}

/** Inverse of zonedToIso: an ISO instant as { date: "YYYY-MM-DD", time: "HH:mm" } in `timeZone`. */
export function isoToZoned(iso: string, timeZone: string): { date: string; time: string } {
  const p = zonedParts(new Date(iso).getTime(), timeZone)
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}

/** "Wed, 10 Feb 2027, 9:00 am" in the event's own timezone. */
export function formatEventTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso))
}

export function timezoneOptions(): string[] {
  return Intl.supportedValuesOf('timeZone')
}

export function isPast(iso: string | null): boolean {
  return !!iso && new Date(iso) < new Date()
}

/** Display-only "Ended": the stored status stays `published` after the event ends (D59). */
export function isEnded(event: { status: string; ends_at: string | null }): boolean {
  return event.status === 'published' && isPast(event.ends_at)
}
