import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DEFAULT_FARE_RULES,
  STARTER_DRIVERS,
  STARTER_VEHICLES,
  TURNAROUND_BUFFER_MINUTES,
  VALIDATION,
  type Booking,
  type BookingStatus,
  type Driver,
  type FareBreakdown,
  type FareRule,
  type PaymentStatus,
  type SlotLock,
  type TripType,
  type UserProfile,
  type Vehicle,
  type VehicleType,
} from '../types/cab';
import {
  formatPickupIso,
  generateReferenceCode,
  isVehicleAvailableForWindow,
} from './availability';

export class SlotConflictError extends Error {
  constructor(message = 'This vehicle was just reserved within the 30-minute turnaround window. Please pick another slot or vehicle.') {
    super(message);
    this.name = 'SlotConflictError';
  }
}

function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function isValidPhone(phone: string): boolean {
  const cleaned = phone.trim();
  return cleaned.length <= VALIDATION.maxPhone && VALIDATION.phonePattern.test(cleaned);
}

export async function fetchVehicles(): Promise<Vehicle[]> {
  const path = 'vehicles';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Vehicle);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchFareRules(): Promise<Record<VehicleType, FareRule>> {
  const path = 'fareRules';
  try {
    const q = query(collection(db, path), limit(10));
    const snap = await getDocs(q);
    const rules: Record<VehicleType, FareRule> = { ...DEFAULT_FARE_RULES };
    snap.docs.forEach((d) => {
      const data = d.data() as FareRule;
      if (data.vehicleType in rules) {
        rules[data.vehicleType] = data;
      }
    });
    return rules;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchDrivers(): Promise<Driver[]> {
  const path = 'drivers';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Driver);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeSlotLocksByDate(
  dateKey: string,
  onData: (locks: SlotLock[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const path = 'slotLocks';
  const q = query(
    collection(db, path),
    where('dateKey', '==', dateKey),
    limit(150),
  );
  return onSnapshot(
    q,
    (snap) => {
      const active = snap.docs
        .map((d) => d.data() as SlotLock)
        .filter((lock) => lock.status === 'active');
      onData(active);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeMyBookings(
  customerId: string,
  onData: (bookings: Booking[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const path = 'bookings';
  const q = query(
    collection(db, path),
    where('customerId', '==', customerId),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => d.data() as Booking);
      rows.sort((a, b) => {
        if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
        return b.startMinute - a.startMinute;
      });
      onData(rows);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeAllBookings(
  onData: (bookings: Booking[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const path = 'bookings';
  const q = query(collection(db, path), orderBy('dateKey', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => d.data() as Booking);
      rows.sort((a, b) => {
        if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
        return b.startMinute - a.startMinute;
      });
      onData(rows);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function ensureUserProfile(
  uid: string,
  displayName: string,
  email: string,
): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      return existingSnap.data() as UserProfile;
    }
    const profile: UserProfile = {
      uid,
      displayName: clampString(displayName || 'Rider', VALIDATION.maxDisplayName),
      email: clampString(email, VALIDATION.maxEmail),
      phone: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveUserPhone(uid: string, phone: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      phone: clampString(phone, VALIDATION.maxPhone),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface CreateBookingPayload {
  customerId: string;
  customerName: string;
  customerPhone: string;
  vehicle: Vehicle;
  pickup: string;
  drop: string;
  dateKey: string;
  startMinute: number;
  endMinute: number;
  tripType: TripType;
  estimatedKm: number;
  waitingMinutes: number;
  fareBreakdown: FareBreakdown;
  fareEstimate: number;
  notes: string;
}

export async function createConfirmedBooking(payload: CreateBookingPayload): Promise<Booking> {
  const bookingId = `bk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `bookings/${bookingId}`;

  // Double-check live slot locks for 30-minute overlap buffer before committing
  try {
    const locksQuery = query(
      collection(db, 'slotLocks'),
      where('dateKey', '==', payload.dateKey),
      limit(150),
    );
    const locksSnap = await getDocs(locksQuery);
    const activeLocks = locksSnap.docs
      .map((d) => d.data() as SlotLock)
      .filter((l) => l.status === 'active' && l.vehicleId === payload.vehicle.id);
    const free = isVehicleAvailableForWindow(
      payload.vehicle.id,
      payload.dateKey,
      payload.startMinute,
      payload.endMinute,
      activeLocks,
    );
    if (!free) {
      throw new SlotConflictError();
    }
  } catch (error) {
    if (error instanceof SlotConflictError) throw error;
    handleFirestoreError(error, OperationType.LIST, 'slotLocks');
  }

  const bookingData: Booking = {
    id: bookingId,
    referenceCode: generateReferenceCode(),
    customerId: payload.customerId,
    customerName: clampString(payload.customerName || 'Rider', VALIDATION.maxDisplayName),
    customerPhone: clampString(payload.customerPhone, VALIDATION.maxPhone),
    vehicleId: payload.vehicle.id,
    vehicleName: clampString(payload.vehicle.name, VALIDATION.maxName),
    vehicleType: payload.vehicle.type,
    driverId: '',
    driverName: '',
    driverPhone: '',
    pickup: clampString(payload.pickup, VALIDATION.maxAddress),
    drop: clampString(payload.drop, VALIDATION.maxAddress),
    dateKey: payload.dateKey,
    startMinute: Math.round(payload.startMinute),
    endMinute: Math.round(payload.endMinute),
    pickupTime: formatPickupIso(payload.dateKey, payload.startMinute),
    tripType: payload.tripType,
    estimatedKm: Math.round(Math.max(1, payload.estimatedKm) * 10) / 10,
    waitingMinutes: Math.max(0, Math.round(payload.waitingMinutes)),
    fareBreakdown: payload.fareBreakdown,
    fareEstimate: Math.round(payload.fareEstimate),
    finalFare: Math.round(payload.fareEstimate),
    status: 'confirmed',
    paymentStatus: 'pay_on_arrival',
    notes: clampString(payload.notes, VALIDATION.maxNotes),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const lockData: SlotLock = {
    id: bookingId,
    vehicleId: payload.vehicle.id,
    dateKey: payload.dateKey,
    startMinute: Math.round(payload.startMinute),
    endMinute: Math.round(payload.endMinute),
    bufferMinutes: TURNAROUND_BUFFER_MINUTES,
    status: 'active',
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'bookings', bookingId), bookingData);
    batch.set(doc(db, 'slotLocks', bookingId), lockData);
    await batch.commit();
    return bookingData;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cancelBookingAndReleaseSlot(bookingId: string): Promise<void> {
  const path = `bookings/${bookingId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'bookings', bookingId), {
      status: 'cancelled' as BookingStatus,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'slotLocks', bookingId), {
      status: 'released',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function assignDriverToBooking(
  bookingId: string,
  driver: Driver,
): Promise<void> {
  const path = `bookings/${bookingId}`;
  try {
    await updateDoc(doc(db, 'bookings', bookingId), {
      driverId: driver.id,
      driverName: clampString(driver.name, VALIDATION.maxName),
      driverPhone: clampString(driver.phone, VALIDATION.maxPhone),
      status: 'driver_assigned' as BookingStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateBookingStatus(
  bookingId: string,
  status: BookingStatus,
  paymentStatus?: PaymentStatus,
): Promise<void> {
  const path = `bookings/${bookingId}`;
  try {
    if (status === 'cancelled') {
      await cancelBookingAndReleaseSlot(bookingId);
      return;
    }
    const updatePayload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (paymentStatus) {
      updatePayload.paymentStatus = paymentStatus;
    }
    await updateDoc(doc(db, 'bookings', bookingId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markBookingPaid(
  bookingId: string,
  paymentStatus: PaymentStatus,
): Promise<void> {
  const path = `bookings/${bookingId}`;
  try {
    await updateDoc(doc(db, 'bookings', bookingId), {
      paymentStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveVehicle(vehicle: Omit<Vehicle, 'updatedAt'>): Promise<void> {
  const path = `vehicles/${vehicle.id}`;
  try {
    await setDoc(doc(db, 'vehicles', vehicle.id), {
      id: vehicle.id,
      type: vehicle.type,
      name: clampString(vehicle.name, VALIDATION.maxName),
      registrationNumber: clampString(vehicle.registrationNumber, VALIDATION.maxReg),
      capacity: Math.max(1, Math.min(12, Math.round(vehicle.capacity))),
      luggageCapacity: Math.max(0, Math.min(12, Math.round(vehicle.luggageCapacity))),
      perKmRate: Math.max(1, Math.round(vehicle.perKmRate)),
      active: Boolean(vehicle.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveDriver(driver: Omit<Driver, 'updatedAt'>): Promise<void> {
  const path = `drivers/${driver.id}`;
  try {
    await setDoc(doc(db, 'drivers', driver.id), {
      id: driver.id,
      name: clampString(driver.name, VALIDATION.maxName),
      licenseNumber: clampString(driver.licenseNumber, VALIDATION.maxLicense),
      phone: clampString(driver.phone, VALIDATION.maxPhone),
      active: Boolean(driver.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveFareRule(rule: Omit<FareRule, 'updatedAt'>): Promise<void> {
  const path = `fareRules/${rule.id}`;
  try {
    await setDoc(doc(db, 'fareRules', rule.id), {
      id: rule.id,
      vehicleType: rule.vehicleType,
      baseFare: Math.max(0, Math.round(rule.baseFare)),
      perKm: Math.max(1, Math.round(rule.perKm)),
      perMinuteWaiting: Math.max(0, Math.round(rule.perMinuteWaiting)),
      nightSurcharge: Math.max(0, Math.round(rule.nightSurcharge)),
      airportFee: Math.max(0, Math.round(rule.airportFee)),
      minimumFare: Math.max(0, Math.round(rule.minimumFare)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Explicit one-click admin starter setup (runs strictly on user button click, <= 10 docs).
 */
export async function seedStarterFleetData(): Promise<void> {
  try {
    const batch = writeBatch(db);
    STARTER_VEHICLES.forEach((v) => {
      batch.set(doc(db, 'vehicles', v.id), {
        ...v,
        updatedAt: serverTimestamp(),
      });
    });
    STARTER_DRIVERS.forEach((d) => {
      batch.set(doc(db, 'drivers', d.id), {
        ...d,
        updatedAt: serverTimestamp(),
      });
    });
    (['sedan', 'suv', '7-seater'] as VehicleType[]).forEach((t) => {
      const rule = DEFAULT_FARE_RULES[t];
      batch.set(doc(db, 'fareRules', rule.id), {
        ...rule,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'vehicles/fareRules/drivers');
  }
}

export async function checkAdminDocExists(uid: string): Promise<boolean> {
  const path = `admins/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}
