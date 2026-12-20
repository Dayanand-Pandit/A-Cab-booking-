import type { FareBreakdown, FareRule, TripType } from '../types/cab';

export interface FareInput {
  rule: FareRule;
  tripType: TripType;
  estimatedKm: number;
  waitingMinutes: number;
  startMinute: number; // 0..1439 minutes from midnight
  pickupText?: string;
  dropText?: string;
}

/**
 * Determines whether pickup falls within the night surcharge window (22:00 - 05:59).
 */
export function isNightPickupMinute(startMinute: number): boolean {
  const normalized = ((startMinute % 1440) + 1440) % 1440;
  return normalized >= 22 * 60 || normalized < 6 * 60;
}

/**
 * Determines whether a trip involves an airport transfer by explicit tripType
 * or airport keyword in pickup/drop text.
 */
export function isAirportTrip(
  tripType: TripType,
  pickupText = '',
  dropText = '',
): boolean {
  if (tripType === 'airport') return true;
  const combined = `${pickupText} ${dropText}`.toLowerCase();
  return combined.includes('airport') || combined.includes('terminal');
}

/**
 * Pure fare calculator matching the Cab Booking Framework PDF formula:
 *
 *   fare = max(minimum_fare, base_fare + (km * per_km) + waiting_charges)
 *   if pickup_time is night: fare += night_surcharge
 *   if trip involves airport: fare += airport_fee
 *
 * Round-trip doubles billable distance (outbound + return).
 */
export function calculateFare(input: FareInput): {
  total: number;
  breakdown: FareBreakdown;
} {
  const safeKm = Number.isFinite(input.estimatedKm) ? Math.max(1, input.estimatedKm) : 1;
  const safeWait = Number.isFinite(input.waitingMinutes)
    ? Math.max(0, input.waitingMinutes)
    : 0;
  const billableKm = input.tripType === 'round-trip' ? safeKm * 2 : safeKm;

  const base = Math.round(input.rule.baseFare);
  const distance = Math.round(billableKm * input.rule.perKm);
  const waiting = Math.round(safeWait * input.rule.perMinuteWaiting);

  const rawSubtotal = base + distance + waiting;
  const minimumApplied = rawSubtotal < input.rule.minimumFare;
  const subtotal = Math.round(Math.max(input.rule.minimumFare, rawSubtotal));

  const nightFlag = isNightPickupMinute(input.startMinute);
  const airportFlag = isAirportTrip(input.tripType, input.pickupText, input.dropText);

  const nightSurcharge = nightFlag ? Math.round(input.rule.nightSurcharge) : 0;
  const airportFee = airportFlag ? Math.round(input.rule.airportFee) : 0;

  const total = subtotal + nightSurcharge + airportFee;

  return {
    total,
    breakdown: {
      base,
      distance,
      waiting,
      nightSurcharge,
      airportFee,
      subtotal,
      minimumApplied,
      billableKm: Math.round(billableKm * 10) / 10,
      isNightPickup: nightFlag,
    },
  };
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
}
