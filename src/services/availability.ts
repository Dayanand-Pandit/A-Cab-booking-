import {
  TURNAROUND_BUFFER_MINUTES,
  type SlotLock,
  type TripType,
  type Vehicle,
} from '../types/cab';

export interface TimeSlotOption {
  startMinute: number;
  label: string;
  period: 'Morning' | 'Afternoon' | 'Evening' | 'Night';
  isNight: boolean;
}

/**
 * Formats minutes since midnight (e.g., 570 -> "09:30").
 */
export function formatMinuteLabel(minute: number): string {
  const clamped = ((Math.round(minute) % 1440) + 1440) % 1440;
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Returns local calendar date key YYYY-MM-DD.
 */
export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getUpcomingDateKeys(days = 7): { dateKey: string; label: string; sub: string }[] {
  const result: { dateKey: string; label: string; sub: string }[] = [];
  const base = new Date();
  base.setHours(0, 0, 0, 0);

  for (let i = 0; i < days; i += 1) {
    const dt = new Date(base);
    dt.setDate(base.getDate() + i);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    const dateKey = `${y}-${m}-${d}`;
    const label =
      i === 0
        ? 'Today'
        : i === 1
          ? 'Tomorrow'
          : dt.toLocaleDateString('en-IN', { weekday: 'short' });
    const sub = dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
    result.push({ dateKey, label, sub });
  }
  return result;
}

/**
 * Builds crisp 30-minute pickup slots across the full day so night surcharge windows
 * and daytime runs are both inspectable.
 */
export function generateTimeSlots(): TimeSlotOption[] {
  const slots: TimeSlotOption[] = [];
  for (let min = 0; min < 1440; min += 30) {
    const hour = Math.floor(min / 60);
    const period: TimeSlotOption['period'] =
      hour < 6
        ? 'Night'
        : hour < 12
          ? 'Morning'
          : hour < 17
            ? 'Afternoon'
            : hour < 22
              ? 'Evening'
              : 'Night';
    slots.push({
      startMinute: min,
      label: formatMinuteLabel(min),
      period,
      isNight: hour >= 22 || hour < 6,
    });
  }
  return slots;
}

/**
 * Estimates trip duration (in minutes) used strictly for slot occupancy blocking.
 * Actual turnaround buffer (30 min) is applied on top during conflict checks.
 */
export function estimateTripDurationMinutes(
  tripType: TripType,
  estimatedKm: number,
  waitingMinutes: number,
): number {
  const km = Number.isFinite(estimatedKm) ? Math.max(1, estimatedKm) : 10;
  const wait = Number.isFinite(waitingMinutes) ? Math.max(0, waitingMinutes) : 0;
  const travelMinutes =
    tripType === 'round-trip'
      ? Math.max(60, Math.round((km * 2) / 0.55)) // ~33 km/h avg city+highway
      : tripType === 'outstation'
        ? Math.max(90, Math.round(km / 0.75)) // ~45 km/h highway
        : tripType === 'airport'
          ? Math.max(45, Math.round(km / 0.55))
          : Math.max(30, Math.round(km / 0.42)); // ~25 km/h local

  return Math.min(720, travelMinutes + wait);
}

/**
 * Core overlap check from the PDF framework:
 * Two reservations conflict if their [start, end + buffer) intervals overlap.
 */
export function intervalsOverlapWithBuffer(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
  bufferMinutes = TURNAROUND_BUFFER_MINUTES,
): boolean {
  const aEndWithBuffer = endA + bufferMinutes;
  const bEndWithBuffer = endB + bufferMinutes;
  return startA < bEndWithBuffer && startB < aEndWithBuffer;
}

export function isVehicleAvailableForWindow(
  vehicleId: string,
  dateKey: string,
  startMinute: number,
  endMinute: number,
  locks: SlotLock[],
): boolean {
  return !locks.some(
    (lock) =>
      lock.status === 'active' &&
      lock.vehicleId === vehicleId &&
      lock.dateKey === dateKey &&
      intervalsOverlapWithBuffer(
        startMinute,
        endMinute,
        lock.startMinute,
        lock.endMinute,
        lock.bufferMinutes || TURNAROUND_BUFFER_MINUTES,
      ),
  );
}

export function getAvailableVehiclesForWindow(
  vehicles: Vehicle[],
  dateKey: string,
  startMinute: number,
  endMinute: number,
  locks: SlotLock[],
): Vehicle[] {
  return vehicles.filter(
    (v) => v.active && isVehicleAvailableForWindow(v.id, dateKey, startMinute, endMinute, locks),
  );
}

export function isSlotInPast(dateKey: string, startMinute: number): boolean {
  if (dateKey !== getTodayDateKey()) {
    return dateKey < getTodayDateKey();
  }
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes() + 15;
  return startMinute < currentMinutes;
}

export function formatPickupIso(dateKey: string, startMinute: number): string {
  const timeStr = formatMinuteLabel(startMinute);
  return `${dateKey}T${timeStr}:00`;
}

export function formatDateDisplay(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function generateReferenceCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `ML-${suffix}`;
}
