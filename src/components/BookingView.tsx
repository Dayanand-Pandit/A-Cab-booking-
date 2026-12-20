import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowDownUp, AlertCircle, Clock, Luggage, Users } from 'lucide-react';
import {
  estimateTripDurationMinutes,
  formatDateDisplay,
  formatMinuteLabel,
  generateTimeSlots,
  getAvailableVehiclesForWindow,
  getTodayDateKey,
  getUpcomingDateKeys,
  isSlotInPast,
} from '../services/availability';
import {
  createConfirmedBooking,
  isValidPhone,
  saveUserPhone,
  SlotConflictError,
  subscribeSlotLocksByDate,
} from '../services/bookingStore';
import { calculateFare, formatCurrency } from '../services/fareCalculator';
import {
  ROUTE_PRESETS,
  TRIP_TYPE_LABELS,
  TURNAROUND_BUFFER_MINUTES,
  VALIDATION,
  VEHICLE_TYPE_LABELS,
  type Booking,
  type FareRule,
  type SlotLock,
  type TripType,
  type Vehicle,
  type VehicleType,
} from '../types/cab';
import { VehicleSilhouette } from './VehicleSilhouette';

interface BookingViewProps {
  user: User | null;
  isAdmin: boolean;
  savedPhone: string;
  vehicles: Vehicle[];
  fareRules: Record<VehicleType, FareRule>;
  fleetLoading: boolean;
  onSignIn: () => void;
  onBookingConfirmed: (booking: Booking) => void;
  onSeedStarter: () => Promise<void>;
  seeding: boolean;
  onPhoneUpdated: (phone: string) => void;
}

const ALL_SLOTS = generateTimeSlots();
const VEHICLE_CLASSES: VehicleType[] = ['sedan', 'suv', '7-seater'];
const TRIP_TYPES: TripType[] = ['local', 'airport', 'outstation', 'round-trip'];
const PERIODS: ('Morning' | 'Afternoon' | 'Evening' | 'Night')[] = [
  'Morning',
  'Afternoon',
  'Evening',
  'Night',
];

function getDefaultStartMinute(): number {
  const now = new Date();
  const rounded = Math.ceil((now.getHours() * 60 + now.getMinutes() + 45) / 30) * 30;
  return rounded < 2000 ? rounded : 1540; // 09:00 tomorrow if near midnight
}

function getDefaultDateKey(): string {
  const now = new Date();
  const rounded = Math.ceil((now.getHours() * 60 + now.getMinutes() + 45) / 30) * 30;
  if (rounded < 2000) return getTodayDateKey();
  const upcoming = getUpcomingDateKeys(2);
  return upcoming[1]?.dateKey ?? getTodayDateKey();
}

export function BookingView({
  user,
  isAdmin,
  savedPhone,
  vehicles,
  fareRules,
  fleetLoading,
  onSignIn,
  onBookingConfirmed,
  onSeedStarter,
  seeding,
  onPhoneUpdated,
}: BookingViewProps) {
  const dateOptions = useMemo(() => getUpcomingDateKeys(7), []);
  const [selectedType, setSelectedType] = useState<VehicleType>('sedan');
  const [tripType, setTripType] = useState<TripType>('local');
  const [pickup, setPickup] = useState<string>('Central Railway Station, Platform 1');
  const [drop, setDrop] = useState<string>('International Airport Terminal 1');
  const [estimatedKm, setEstimatedKm] = useState<number>(18);
  const [waitingMinutes, setWaitingMinutes] = useState<number>(0);
  const [dateKey, setDateKey] = useState<string>(getDefaultDateKey);
  const [startMinute, setStartMinute] = useState<number>(getDefaultStartMinute);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [phone, setPhone] = useState<string>(savedPhone);
  const [notes, setNotes] = useState<string>('');
  const [slotLocks, setSlotLocks] = useState<SlotLock[]>([]);
  const [locksLoading, setLocksLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string>('');

  useEffect(() => {
    if (savedPhone && !phone) {
      setPhone(savedPhone);
    }
  }, [savedPhone, phone]);

  // Live non-PII slot occupancy listener for the selected date
  useEffect(() => {
    setLocksLoading(true);
    const unsub = subscribeSlotLocksByDate(
      dateKey,
      (locks) => {
        setSlotLocks(locks);
        setLocksLoading(false);
      },
      () => {
        setLocksLoading(false);
      },
    );
    return unsub;
  }, [dateKey]);

  const activeVehicles = useMemo(
    () => vehicles.filter((v) => v.active),
    [vehicles],
  );

  const estimatedDuration = useMemo(
    () => estimateTripDurationMinutes(tripType, estimatedKm, waitingMinutes),
    [tripType, estimatedKm, waitingMinutes],
  );

  const endMinute = startMinute + estimatedDuration;

  const availableVehiclesAll = useMemo(
    () =>
      getAvailableVehiclesForWindow(
        activeVehicles,
        dateKey,
        startMinute,
        endMinute,
        slotLocks,
      ),
    [activeVehicles, dateKey, startMinute, endMinute, slotLocks],
  );

  const availableByClass = useMemo(() => {
    const map: Record<VehicleType, Vehicle[]> = {
      sedan: [],
      suv: [],
      '7-seater': [],
    };
    availableVehiclesAll.forEach((v) => {
      map[v.type].push(v);
    });
    return map;
  }, [availableVehiclesAll]);

  const totalByClass = useMemo(() => {
    const map: Record<VehicleType, Vehicle[]> = {
      sedan: [],
      suv: [],
      '7-seater': [],
    };
    activeVehicles.forEach((v) => {
      map[v.type].push(v);
    });
    return map;
  }, [activeVehicles]);

  // Keep selectedVehicleId synchronized with open vehicles in the selected class
  useEffect(() => {
    const candidates = availableByClass[selectedType];
    if (candidates.length === 0) {
      setSelectedVehicleId('');
    } else if (!candidates.some((c) => c.id === selectedVehicleId)) {
      setSelectedVehicleId(candidates[0].id);
    }
  }, [availableByClass, selectedType, selectedVehicleId]);

  const activeRule = fareRules[selectedType];
  const fare = useMemo(
    () =>
      calculateFare({
        rule: activeRule,
        tripType,
        estimatedKm,
        waitingMinutes,
        startMinute,
        pickupText: pickup,
        dropText: drop,
      }),
    [activeRule, tripType, estimatedKm, waitingMinutes, startMinute, pickup, drop],
  );

  const slotAvailabilityMap = useMemo(() => {
    const classVehicles = totalByClass[selectedType];
    const map = new Map<number, { openCount: number; past: boolean }>();
    ALL_SLOTS.forEach((slot) => {
      const past = isSlotInPast(dateKey, slot.startMinute);
      const openCount = classVehicles.length
        ? getAvailableVehiclesForWindow(
            classVehicles,
            dateKey,
            slot.startMinute,
            slot.startMinute + estimatedDuration,
            slotLocks,
          ).length
        : 0;
      map.set(slot.startMinute, { openCount, past });
    });
    return map;
  }, [totalByClass, selectedType, dateKey, estimatedDuration, slotLocks]);

  const handleApplyPreset = (presetId: string) => {
    const preset = ROUTE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setPickup(preset.pickup);
    setDrop(preset.drop);
    setEstimatedKm(preset.estimatedKm);
    setTripType(preset.tripType);
    setFormError('');
    document.getElementById('booking-console')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSwapRoute = () => {
    const nextPickup = drop;
    const nextDrop = pickup;
    setPickup(nextPickup);
    setDrop(nextDrop);
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!user) {
      onSignIn();
      return;
    }

    if (activeVehicles.length === 0) {
      setFormError('No active vehicles are currently configured in the fleet.');
      return;
    }

    const chosenVehicle = activeVehicles.find((v) => v.id === selectedVehicleId);
    if (!chosenVehicle) {
      setFormError(
        `No ${VEHICLE_TYPE_LABELS[selectedType]} is open for this time window (including the ${TURNAROUND_BUFFER_MINUTES}-minute turnaround buffer). Choose another slot or vehicle class.`,
      );
      return;
    }

    if (isSlotInPast(dateKey, startMinute)) {
      setFormError('Please select a future pickup time slot.');
      return;
    }

    if (pickup.trim().length < 2 || drop.trim().length < 2) {
      setFormError('Please enter both pickup and drop locations.');
      return;
    }

    if (!isValidPhone(phone)) {
      setFormError('Enter a valid mobile number (7–19 digits, e.g., +91 98450 12345).');
      return;
    }

    setSubmitting(true);
    try {
      const booking = await createConfirmedBooking({
        customerId: user.uid,
        customerName: user.displayName || user.email?.split('@')[0] || 'Rider',
        customerPhone: phone.trim(),
        vehicle: chosenVehicle,
        pickup: pickup.trim(),
        drop: drop.trim(),
        dateKey,
        startMinute,
        endMinute,
        tripType,
        estimatedKm,
        waitingMinutes,
        fareBreakdown: fare.breakdown,
        fareEstimate: fare.total,
        notes: notes.trim(),
      });

      if (phone.trim() !== savedPhone) {
        onPhoneUpdated(phone.trim());
        void saveUserPhone(user.uid, phone.trim());
      }

      setNotes('');
      onBookingConfirmed(booking);
    } catch (err) {
      if (err instanceof SlotConflictError) {
        setFormError(err.message);
      } else {
        setFormError(
          err instanceof Error ? err.message : 'Unable to confirm booking. Please try again.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white">
      {/* HERO SPLIT — 12-column Swiss Grid */}
      <section className="border-b border-[#E2E2E6]">
        <div className="max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 px-5 sm:px-8 py-12 lg:py-16 lg:border-r border-[#E2E2E6] flex flex-col justify-between">
            <div>
              <p className="font-mono text-xs text-[#5A5A64] tracking-wide mb-5">
                City &amp; Airport Dispatch · 30-min turnaround guard
              </p>
              <h1
                className="font-bold tracking-[-0.035em] text-[#111113] leading-[1.05] max-w-2xl mb-5"
                style={{
                  fontSize: 'clamp(2.25rem, 4.2vw, 3.65rem)',
                  textWrap: 'balance',
                }}
              >
                Reliable cabs, priced upfront and confirmed instantly.
              </h1>
              <p className="text-base text-[#5A5A64] leading-relaxed max-w-[56ch] mb-8">
                Choose a vehicle class, browse live open time slots protected by a
                30-minute buffer between trips, and receive an instant booking ticket.
                Settle directly with your driver on arrival.
              </p>
            </div>

            <div className="pt-6 border-t border-[#E2E2E6]">
              <p className="text-xs text-[#72727D] mb-3">Quick routes</p>
              <div className="flex flex-wrap gap-2">
                {ROUTE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset.id)}
                    className="px-3.5 py-2 border border-[#E2E2E6] text-xs font-medium text-[#111113] hover:bg-[#F5F5F7] hover:border-[#111113] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {preset.label} ·{' '}
                    <span className="font-mono tabular-nums text-[#5A5A64]">
                      {preset.estimatedKm} km
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Swiss Schematic Diagram */}
          <div className="lg:col-span-5 swiss-grid-bg px-6 sm:px-8 py-10 lg:py-12 flex flex-col justify-between min-h-[260px]">
            <div className="flex items-center justify-between text-xs font-mono text-[#5A5A64]">
              <span>Route schematic</span>
              <span className="tabular-nums">
                {formatMinuteLabel(startMinute)} – {formatMinuteLabel(endMinute)}
              </span>
            </div>

            <div className="my-8 bg-white border border-[#111113] p-5">
              <svg
                viewBox="0 0 360 110"
                className="w-full h-24"
                aria-hidden="true"
              >
                {/* Reference grid ticks */}
                <line x1="28" y1="54" x2="332" y2="54" stroke="#E2E2E6" strokeWidth="2" />
                <line x1="28" y1="54" x2="244" y2="54" stroke="#111113" strokeWidth="3" />
                {/* 30-min turnaround buffer hatched segment */}
                <line
                  x1="244"
                  y1="54"
                  x2="332"
                  y2="54"
                  stroke="#D92D20"
                  strokeWidth="3"
                  strokeDasharray="6 5"
                />
                {/* Origin A */}
                <circle cx="28" cy="54" r="7" fill="#111113" />
                <text x="28" y="34" textAnchor="middle" fontSize="11" fontFamily="IBM Plex Mono, monospace" fill="#111113" fontWeight="600">
                  A
                </text>
                <text x="28" y="84" textAnchor="start" fontSize="10" fontFamily="IBM Plex Mono, monospace" fill="#5A5A64">
                  {formatMinuteLabel(startMinute)}
                </text>
                {/* Drop B */}
                <circle cx="244" cy="54" r="7" fill="#FFFFFF" stroke="#111113" strokeWidth="3" />
                <text x="244" y="34" textAnchor="middle" fontSize="11" fontFamily="IBM Plex Mono, monospace" fill="#111113" fontWeight="600">
                  B
                </text>
                <text x="244" y="84" textAnchor="middle" fontSize="10" fontFamily="IBM Plex Mono, monospace" fill="#5A5A64">
                  {formatMinuteLabel(endMinute)}
                </text>
                {/* Buffer End */}
                <rect x="326" y="48" width="12" height="12" fill="#D92D20" />
                <text x="332" y="34" textAnchor="end" fontSize="10" fontFamily="IBM Plex Mono, monospace" fill="#D92D20" fontWeight="500">
                  +30m
                </text>
                <text x="332" y="84" textAnchor="end" fontSize="10" fontFamily="IBM Plex Mono, monospace" fill="#D92D20">
                  {formatMinuteLabel(endMinute + TURNAROUND_BUFFER_MINUTES)}
                </text>
                {/* Segment labels */}
                <text x="136" y="42" textAnchor="middle" fontSize="10" fontFamily="IBM Plex Mono, monospace" fill="#5A5A64">
                  {fare.breakdown.billableKm} km · {estimatedDuration} min
                </text>
                <text x="288" y="98" textAnchor="middle" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" fill="#72727D">
                  Buffer window
                </text>
              </svg>
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-[#E2E2E6] pt-4 bg-white/80">
              <div>
                <p className="text-[11px] text-[#72727D]">Selected fare</p>
                <p className="font-mono text-base font-semibold tabular-nums text-[#111113]">
                  {formatCurrency(fare.total)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#72727D]">Settlement</p>
                <p className="text-sm font-medium text-[#111113]">Pay on arrival</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-[#72727D]">Open cabs</p>
                <p className="font-mono text-base font-semibold tabular-nums text-[#111113]">
                  {activeVehicles.length ? availableVehiclesAll.length : '—'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Fleet Setup Notice when DB is freshly provisioned */}
      {!fleetLoading && activeVehicles.length === 0 && (
        <section className="border-b border-[#E2E2E6] bg-[#F5F5F7]">
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-medium text-[#111113]">
                  Fleet vehicles have not been added yet
                </p>
                <p className="text-xs text-[#5A5A64]">
                  {isAdmin
                    ? 'Load the starter fleet (2 Sedans, 1 SUV, 1 7-Seater), 3 drivers, and default fare rules to enable instant booking.'
                    : 'Fare estimates are live. Once the dispatch admin activates the fleet, open time slots can be reserved.'}
                </p>
              </div>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => void onSeedStarter()}
                disabled={seeding}
                className="px-4 py-2 bg-[#111113] text-white text-xs font-medium hover:bg-[#2a2a2e] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {seeding ? 'Setting up fleet...' : 'Load Starter Fleet & Rates'}
              </button>
            )}
          </div>
        </section>
      )}

      {/* 3-COLUMN VEHICLE CLASS STRIP (Full-width below hero) */}
      <section className="border-b border-[#E2E2E6]">
        <div className="max-w-[1280px] mx-auto grid grid-cols-1 md:grid-cols-3">
          {VEHICLE_CLASSES.map((vType, index) => {
            const rule = fareRules[vType];
            const isSelected = selectedType === vType;
            const totalInClass = totalByClass[vType].length;
            const openInClass = availableByClass[vType].length;
            const seatLabel = vType === 'sedan' ? '4 seats' : vType === 'suv' ? '5 seats' : '7 seats';
            const bagLabel = vType === 'sedan' ? '2 bags' : vType === 'suv' ? '4 bags' : '5 bags';

            return (
              <button
                key={vType}
                type="button"
                onClick={() => {
                  setSelectedType(vType);
                  setFormError('');
                }}
                className={`text-left px-5 sm:px-8 py-6 transition-colors cursor-pointer ${
                  index < 2 ? 'md:border-r border-[#E2E2E6]' : ''
                } border-b md:border-b-0 border-[#E2E2E6] ${
                  isSelected ? 'bg-[#F5F5F7]' : 'bg-white hover:bg-[#FAFAFB]'
                }`}
              >
                <div className="flex items-baseline justify-between mb-3">
                  <span className="text-sm font-semibold text-[#111113]">
                    0{index + 1}. {VEHICLE_TYPE_LABELS[vType]}
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isSelected ? 'text-[#D92D20] font-semibold' : 'text-[#5A5A64]'
                    }`}
                  >
                    {formatCurrency(rule.perKm)}/km
                  </span>
                </div>

                <VehicleSilhouette type={vType} selected={isSelected} className="w-full h-14 mb-4" />

                <div className="flex items-center justify-between text-xs text-[#5A5A64] pt-3 border-t border-[#E2E2E6]">
                  <span className="inline-flex items-center gap-2">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {seatLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Luggage className="w-3.5 h-3.5" />
                      {bagLabel}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-[#111113]">
                    {totalInClass > 0 ? `${openInClass}/${totalInClass} open` : `Base ${formatCurrency(rule.baseFare)}`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* MAIN 12-COLUMN BOOKING CONSOLE */}
      <section id="booking-console" className="max-w-[1280px] mx-auto px-5 sm:px-8 py-10 lg:py-14">
        <form onSubmit={(e) => void handleConfirm(e)} className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* LEFT 7 COLUMNS: Trip & Slot Picker */}
          <div className="lg:col-span-7 space-y-10">
            {/* Step 01: Trip & Route */}
            <div>
              <div className="flex items-baseline justify-between pb-3 border-b border-[#111113] mb-6">
                <h2 className="text-lg font-semibold tracking-tight text-[#111113]">
                  01. Trip &amp; Route
                </h2>
                <span className="text-xs text-[#5A5A64]">
                  {TRIP_TYPE_LABELS[tripType]}
                  {tripType === 'round-trip' ? ' · Return distance included' : ''}
                </span>
              </div>

              {/* Segmented Trip Type Controls */}
              <div className="grid grid-cols-2 sm:grid-cols-4 border border-[#E2E2E6] mb-6">
                {TRIP_TYPES.map((t, i) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTripType(t);
                      if (t === 'outstation' && estimatedKm < 40) setEstimatedKm(65);
                      if (t === 'airport' && estimatedKm < 25) setEstimatedKm(36);
                      if (t === 'local' && estimatedKm > 35) setEstimatedKm(14);
                    }}
                    className={`py-2.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      i < 3 ? 'sm:border-r border-[#E2E2E6]' : ''
                    } ${
                      t === tripType
                        ? 'bg-[#111113] text-white'
                        : 'bg-white text-[#5A5A64] hover:bg-[#F5F5F7] hover:text-[#111113]'
                    }`}
                  >
                    {TRIP_TYPE_LABELS[t]}
                  </button>
                ))}
              </div>

              {/* Pickup & Drop */}
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-end">
                  <div>
                    <label
                      htmlFor="pickup-input"
                      className="block text-xs font-medium text-[#5A5A64] mb-1.5"
                    >
                      Pickup location
                    </label>
                    <input
                      id="pickup-input"
                      type="text"
                      required
                      maxLength={VALIDATION.maxAddress}
                      value={pickup}
                      onChange={(e) => setPickup(e.target.value)}
                      placeholder="Enter pickup address or landmark"
                      className="w-full px-3.5 py-2.5 border border-[#E2E2E6] text-sm text-[#111113] bg-white focus:border-[#111113] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSwapRoute}
                    title="Swap pickup and drop"
                    aria-label="Swap pickup and drop"
                    className="h-[42px] px-3 border border-[#E2E2E6] text-[#5A5A64] hover:text-[#111113] hover:bg-[#F5F5F7] transition-colors inline-flex items-center justify-center cursor-pointer"
                  >
                    <ArrowDownUp className="w-4 h-4" />
                  </button>
                  <div>
                    <label
                      htmlFor="drop-input"
                      className="block text-xs font-medium text-[#5A5A64] mb-1.5"
                    >
                      Drop location
                    </label>
                    <input
                      id="drop-input"
                      type="text"
                      required
                      maxLength={VALIDATION.maxAddress}
                      value={drop}
                      onChange={(e) => setDrop(e.target.value)}
                      placeholder="Enter destination address"
                      className="w-full px-3.5 py-2.5 border border-[#E2E2E6] text-sm text-[#111113] bg-white focus:border-[#111113] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Distance & Waiting */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
                  <div>
                    <div className="flex justify-between items-baseline mb-1.5">
                      <label htmlFor="km-input" className="text-xs font-medium text-[#5A5A64]">
                        One-way distance (km)
                      </label>
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#111113]">
                        {estimatedKm} km
                      </span>
                    </div>
                    <input
                      id="km-input"
                      type="range"
                      min={2}
                      max={250}
                      step={1}
                      value={estimatedKm}
                      onChange={(e) => setEstimatedKm(Number(e.target.value))}
                      className="w-full accent-[#D92D20] cursor-pointer"
                    />
                    <div className="flex justify-between text-[11px] font-mono text-[#72727D] mt-1">
                      <span>2 km</span>
                      <span>250 km</span>
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between items-baseline mb-1.5">
                      <label htmlFor="wait-input" className="text-xs font-medium text-[#5A5A64]">
                        Expected waiting time (min)
                      </label>
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#111113]">
                        {waitingMinutes} min
                      </span>
                    </div>
                    <input
                      id="wait-input"
                      type="range"
                      min={0}
                      max={120}
                      step={5}
                      value={waitingMinutes}
                      onChange={(e) => setWaitingMinutes(Number(e.target.value))}
                      className="w-full accent-[#111113] cursor-pointer"
                    />
                    <div className="flex justify-between text-[11px] font-mono text-[#72727D] mt-1">
                      <span>0 min</span>
                      <span>120 min ({formatCurrency(activeRule.perMinuteWaiting)}/min)</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Step 02: Date & Open Time Slots */}
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#111113] mb-6">
                <h2 className="text-lg font-semibold tracking-tight text-[#111113]">
                  02. Date &amp; Open Time Slots
                </h2>
                <span className="text-xs text-[#5A5A64] inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  {formatDateDisplay(dateKey)} · {estimatedDuration}m trip + 30m buffer
                </span>
              </div>

              {/* 7-Day Date Strip */}
              <div className="grid grid-cols-4 sm:grid-cols-7 border border-[#E2E2E6] mb-6">
                {dateOptions.map((opt, i) => {
                  const selected = opt.dateKey === dateKey;
                  return (
                    <button
                      key={opt.dateKey}
                      type="button"
                      onClick={() => {
                        setDateKey(opt.dateKey);
                        setFormError('');
                      }}
                      className={`py-3 px-2 text-center transition-colors cursor-pointer ${
                        i < 6 ? 'border-r border-[#E2E2E6]' : ''
                      } ${
                        selected
                          ? 'bg-[#111113] text-white'
                          : 'bg-white text-[#111113] hover:bg-[#F5F5F7]'
                      }`}
                    >
                      <span className="block text-[11px] font-medium whitespace-nowrap">
                        {opt.label}
                      </span>
                      <span
                        className={`block font-mono text-[11px] tabular-nums mt-0.5 ${
                          selected ? 'text-[#C8C8CF]' : 'text-[#72727D]'
                        }`}
                      >
                        {opt.sub}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Slots Grouped by Period */}
              <div className="space-y-6">
                {PERIODS.map((period) => {
                  const periodSlots = ALL_SLOTS.filter((s) => s.period === period);
                  return (
                    <div key={period}>
                      <div className="flex items-baseline justify-between mb-2.5">
                        <h3 className="text-xs font-semibold text-[#111113]">
                          {period}
                        </h3>
                        {period === 'Night' && (
                          <span className="text-[11px] text-[#5A5A64]">
                            Includes {formatCurrency(activeRule.nightSurcharge)} night surcharge (22:00–05:59)
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                        {periodSlots.map((slot) => {
                          const info = slotAvailabilityMap.get(slot.startMinute);
                          const hasFleet = totalByClass[selectedType].length > 0;
                          const isBookedOut = hasFleet && (info?.openCount ?? 0) === 0;
                          const isPast = info?.past ?? false;
                          const disabled = isPast || isBookedOut;
                          const selected = startMinute === slot.startMinute;

                          return (
                            <button
                              key={slot.startMinute}
                              type="button"
                              disabled={disabled}
                              onClick={() => {
                                setStartMinute(slot.startMinute);
                                setFormError('');
                              }}
                              className={`py-2 px-1 border font-mono text-xs tabular-nums transition-colors ${
                                selected
                                  ? 'border-[#D92D20] bg-[#D92D20] text-white font-semibold cursor-pointer'
                                  : disabled
                                    ? 'border-[#EDEDF0] bg-[#F5F5F7] text-[#A1A1AA] line-through cursor-not-allowed'
                                    : 'border-[#E2E2E6] bg-white text-[#111113] hover:border-[#111113] hover:bg-[#FAFAFB] cursor-pointer'
                              }`}
                              title={
                                isPast
                                  ? 'Past time slot'
                                  : isBookedOut
                                    ? 'All vehicles reserved within 30-min turnaround window'
                                    : locksLoading
                                      ? 'Checking live schedule...'
                                      : hasFleet
                                        ? `${info?.openCount} ${VEHICLE_TYPE_LABELS[selectedType]} available`
                                        : 'Select slot for fare estimate'
                              }
                            >
                              {slot.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-4 text-[11px] text-[#72727D]">
                Crossed-out slots are past or reserved within the 30-minute vehicle turnaround window.
              </p>
            </div>
          </div>

          {/* RIGHT 5 COLUMNS: Sticky Fare Breakdown & Confirm */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24 border border-[#111113] bg-white">
            <div className="px-6 py-4 border-b border-[#E2E2E6] flex items-baseline justify-between">
              <h2 className="text-base font-semibold tracking-tight text-[#111113]">
                03. Fare &amp; Confirmation
              </h2>
              <span className="text-xs text-[#5A5A64]">
                {VEHICLE_TYPE_LABELS[selectedType]}
              </span>
            </div>

            {/* Selected Schedule Recap */}
            <div className="px-6 py-4 border-b border-[#E2E2E6] bg-[#F5F5F7] grid grid-cols-2 gap-4 text-xs">
              <div>
                <p className="text-[#72727D] mb-0.5">Pickup</p>
                <p className="font-mono font-semibold text-[#111113] tabular-nums">
                  {formatMinuteLabel(startMinute)} · {dateKey.slice(5)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[#72727D] mb-0.5">Window incl. buffer</p>
                <p className="font-mono font-medium text-[#111113] tabular-nums">
                  until {formatMinuteLabel(endMinute + TURNAROUND_BUFFER_MINUTES)}
                </p>
              </div>
            </div>

            {/* Itemized Fare Table */}
            <div className="px-6 py-5 border-b border-[#E2E2E6] space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-[#5A5A64]">Base fare</span>
                <span className="font-mono tabular-nums text-[#111113]">
                  {formatCurrency(fare.breakdown.base)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5A5A64]">
                  Distance ({fare.breakdown.billableKm} km × {formatCurrency(activeRule.perKm)})
                </span>
                <span className="font-mono tabular-nums text-[#111113]">
                  {formatCurrency(fare.breakdown.distance)}
                </span>
              </div>
              {fare.breakdown.waiting > 0 && (
                <div className="flex justify-between">
                  <span className="text-[#5A5A64]">
                    Waiting ({waitingMinutes} min × {formatCurrency(activeRule.perMinuteWaiting)})
                  </span>
                  <span className="font-mono tabular-nums text-[#111113]">
                    {formatCurrency(fare.breakdown.waiting)}
                  </span>
                </div>
              )}
              {fare.breakdown.minimumApplied && (
                <div className="flex justify-between text-xs text-[#5A5A64] pt-1">
                  <span>Minimum fare applied ({formatCurrency(activeRule.minimumFare)})</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(fare.breakdown.subtotal)}
                  </span>
                </div>
              )}
              {fare.breakdown.nightSurcharge > 0 && (
                <div className="flex justify-between">
                  <span className="text-[#5A5A64]">Night surcharge (22:00–05:59)</span>
                  <span className="font-mono tabular-nums text-[#111113]">
                    {formatCurrency(fare.breakdown.nightSurcharge)}
                  </span>
                </div>
              )}
              {fare.breakdown.airportFee > 0 && (
                <div className="flex justify-between">
                  <span className="text-[#5A5A64]">Airport fee</span>
                  <span className="font-mono tabular-nums text-[#111113]">
                    {formatCurrency(fare.breakdown.airportFee)}
                  </span>
       s         </div>
              )}
              <div className="pt-3.5 mt-3.5 border-t border-[#111113] flex items-baseline justify-between">
                <div>
                  <p className="font-semibold text-[#111113]">Estimated total</p>
                  <p className="text-[11px] text-[#72727D]">Pay cash or UPI on arrival</p>
                </div>
                <span className="font-mono text-2xl font-semibold tabular-nums text-[#111113]">
                  {formatCurrency(fare.total)}
                </span>
              </div>
            </div>

            {/* Vehicle Picker & Rider Details */}
            <div className="px-6 py-5 space-y-4">
              {totalByClass[selectedType].length > 0 && (
                <div>
                  <label
                    htmlFor="vehicle-select"
                    className="block text-xs font-medium text-[#5A5A64] mb-1.5"
                  >
                    Assign open vehicle
                  </label>
                  <select
                    id="vehicle-select"
                    value={selectedVehicleId}
                    onChange={(e) => setSelectedVehicleId(e.target.value)}
                    disabled={availableByClass[selectedType].length === 0}
                    className="w-full px-3 py-2.5 border border-[#E2E2E6] text-sm bg-white text-[#111113] focus:border-[#111113] focus:outline-none disabled:bg-[#F5F5F7] disabled:text-[#72727D]"
                  >
                    {availableByClass[selectedType].length === 0 ? (
                      <option value="">No {VEHICLE_TYPE_LABELS[selectedType]} open for this slot</option>
                    ) : (
                      availableByClass[selectedType].map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} · {v.registrationNumber}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}

              <div>
                <label
                  htmlFor="phone-input"
                  className="block text-xs font-medium text-[#5A5A64] mb-1.5"
                >
                  Passenger mobile number
                </label>
                <input
                  id="phone-input"
                  type="tel"
                  required={Boolean(user)}
                  maxLength={VALIDATION.maxPhone}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98450 12345"
                  className="w-full px-3.5 py-2.5 border border-[#E2E2E6] font-mono text-sm text-[#111113] bg-white focus:border-[#111113] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="notes-input"
                  className="block text-xs font-medium text-[#5A5A64] mb-1.5"
                >
                  Pickup notes (optional)
                </label>
                <textarea
                  id="notes-input"
                  rows={2}
                  maxLength={VALIDATION.maxNotes}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Gate number, flight code, luggage notes..."
                  className="w-full px-3.5 py-2 border border-[#E2E2E6] text-sm text-[#111113] bg-white focus:border-[#111113] focus:outline-none resize-none"
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  className="p-3 border border-[#B91C1C]/30 bg-[#FEF2F2] text-xs text-[#B91C1C] leading-relaxed flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  submitting ||
                  (Boolean(user) &&
                    (activeVehicles.length === 0 ||
                      availableByClass[selectedType].length === 0))
                }
                className="w-full py-3.5 px-5 bg-[#D92D20] text-white text-sm font-semibold hover:bg-[#B92218] transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {submitting
                  ? 'Confirming ride...'
                  : user
                    ? `Confirm Ride · ${formatCurrency(fare.total)}`
                    : 'Sign in with Google to Confirm'}
              </button>

              <p className="text-[11px] text-[#72727D] text-center">
                Instant confirmation · Free cancellation before trip starts
              </p>
            </div>
          </aside>
        </form>
      </section>
    </div>
  );
}
