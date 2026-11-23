import dayjs, { Dayjs } from 'dayjs';

export function currentCycle(day: number, today: Dayjs = dayjs()) {
  let start = today.date(day).startOf('day');
  if (today.isBefore(start)) start = start.subtract(1, 'month');
  return { start, end: start.add(1, 'month').subtract(1, 'day'), year: start.year(), month: start.month() + 1 };
}

export function cycleBounds(year: number, month: number, day: number) {
  const start = dayjs(new Date(year, month - 1, day));
  return { start, end: start.add(1, 'month').subtract(1, 'day') };
}
