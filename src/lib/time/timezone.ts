export const INSTITUTION_TIMEZONE = 'Asia/Kolkata';

/**
 * Returns current date/time converted to Asia/Kolkata timezone.
 */
export function getLocalNow(date: Date = new Date()): Date {
  // Format into ISO string for Asia/Kolkata
  return new Date(
    date.toLocaleString('en-US', { timeZone: INSTITUTION_TIMEZONE })
  );
}

/**
 * Returns calendar date in YYYY-MM-DD format for the specified timezone (default Asia/Kolkata).
 */
export function getLocalDateString(
  date: Date = new Date(),
  timeZone: string = INSTITUTION_TIMEZONE
): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date); // Output: YYYY-MM-DD
}

/**
 * Returns the uppercase day of the week in the specified timezone:
 * 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'
 */
export function getLocalDayOfWeek(
  date: Date = new Date(),
  timeZone: string = INSTITUTION_TIMEZONE
): string {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'long',
  });
  return formatter.format(date).toUpperCase();
}

/**
 * Returns the current time in HH:mm (24-hour) format in the specified timezone.
 */
export function getLocalTimeString(
  date: Date = new Date(),
  timeZone: string = INSTITUTION_TIMEZONE
): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return formatter.format(date);
}

/**
 * Checks if a given time string (HH:mm) falls between start (HH:mm) and end (HH:mm),
 * taking into account grace period in minutes (including midnight-crossing grace).
 */
export function isTimeInWindow(
  timeStr: string,
  startStr: string,
  endStr: string,
  graceMinutes: number = 0
): boolean {
  const [h, m] = timeStr.split(':').map(Number);
  const currentMinutes = h * 60 + m;

  const [sh, sm] = startStr.split(':').map(Number);
  const startMinutes = sh * 60 + sm;

  const [eh, em] = endStr.split(':').map(Number);
  const rawEndMinutes = eh * 60 + em + graceMinutes;
  const endMinutes = rawEndMinutes % 1440;
  const crossedMidnightByGrace =
    rawEndMinutes >= 1440 && startMinutes <= eh * 60 + em;

  if (!crossedMidnightByGrace && startMinutes <= endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
  }
  // Crosses midnight window (e.g. 05:00 to 23:45 + 30m grace = 00:15, or 23:00 to 01:00)
  return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
}
