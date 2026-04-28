/**
 * Converts HH:mm time string to a cron expression (e.g., "06:30" -> "30 6 * * *").
 * If the input already looks like a cron expression, it's returned as-is.
 */
export const parseTimeToCron = (timeStr: string): string => {
  const trimmed = timeStr.trim();
  if (trimmed.includes(':')) {
    const [hour, minute] = trimmed.split(':');
    
    // Type narrowing to handle 'string | undefined' from array destructuring
    if (hour !== undefined && minute !== undefined) {
      if (!isNaN(Number(hour)) && !isNaN(Number(minute))) {
        return `${parseInt(minute)} ${parseInt(hour)} * * *`;
      }
    }
  }
  return trimmed;
};
