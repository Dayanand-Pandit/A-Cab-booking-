export type VehicleType = 'sedan' | 'suv' | '7-seater';

export type TripType = 'local' | 'airport' | 'outstation' | 'round-trip';

export type BookingStatus =
  | 'confirmed'
  | 'driver_assigned'
  | 'started'
  | 'completed'
  | 'cancelled';

export type PaymentStatus = 'pay_on_arrival' | 'paid';

export type SlotLockStatus = 'active' | 'released';

export const ADMIN_BOOTSTRAP_EMAIL = 'shitalpandit813@gmail.com';
export const TURNAROUND_BUFFER_MINUTES = 30;

// Mirrors firebase-blueprint.json verbatim for validation synchronicity
export const VALIDATION = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  referencePattern: /^ML-[A-Z0-9]{6}$/,
  phonePattern: /^[+0-9][0-9 -]{6,18}$/,
  dateKeyPattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  maxName: 60,
  maxDisplayName: 80,
  maxEmail: 120,
  maxPhone: 20,
  maxReg: 20,
  maxLicense: 30,
  maxAddress: 140,
  maxNotes: 280,
  maxId: 64,
} as const;

export interface Vehicle {
  id: string;
  type: VehicleType;
  name: string;
  registrationNumber: string;
  capacity: number;
  luggageCapacity: number;
  perKmRate: number;
  active: boolean;
  updatedAt?: unknown;
}

export interface FareRule {
  id: VehicleType;
  vehicleType: VehicleType;
  baseFare: number;
  perKm: number;
  perMinuteWaiting: number;
  nightSurcharge: number;
  airportFee: number;
  minimumFare: number;
  updatedAt?: unknown;
}

export interface Driver {
  id: string;
  name: string;
  licenseNumber: string;
  phone: string;
  active: boolean;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FareBreakdown {
  base: number;
  distance: number;
  waiting: number;
  nightSurcharge: number;
  airportFee: number;
  subtotal: number;
  minimumApplied: boolean;
  billableKm: number;
  isNightPickup: boolean;
}

export interface Booking {
  id: string;
  referenceCode: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  vehicleId: string;
  vehicleName: string;
  vehicleType: VehicleType;
  driverId: string;
  driverName: string;
  driverPhone: string;
  pickup: string;
  drop: string;
  dateKey: string;
  startMinute: number;
  endMinute: number;
  pickupTime: string;
  tripType: TripType;
  estimatedKm: number;
  waitingMinutes: number;
  fareBreakdown: FareBreakdown;
  fareEstimate: number;
  finalFare: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SlotLock {
  id: string;
  vehicleId: string;
  dateKey: string;
  startMinute: number;
  endMinute: number;
  bufferMinutes: number;
  status: SlotLockStatus;
  updatedAt?: unknown;
}

export const VEHICLE_TYPE_LABELS: Record<VehicleType, string> = {
  sedan: 'Sedan',
  suv: 'SUV',
  '7-seater': '7-Seater',
};

export const TRIP_TYPE_LABELS: Record<TripType, string> = {
  local: 'Local',
  airport: 'Airport',
  outstation: 'Outstation',
  'round-trip': 'Round-Trip',
};

export const STATUS_LABELS: Record<BookingStatus, string> = {
  confirmed: 'Confirmed',
  driver_assigned: 'Driver Assigned',
  started: 'Started',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const DEFAULT_FARE_RULES: Record<VehicleType, FareRule> = {
  sedan: {
    id: 'sedan',
    vehicleType: 'sedan',
    baseFare: 120,
    perKm: 14,
    perMinuteWaiting: 2,
    nightSurcharge: 150,
    airportFee: 180,
    minimumFare: 250,
  },
  suv: {
    id: 'suv',
    vehicleType: 'suv',
    baseFare: 200,
    perKm: 20,
    perMinuteWaiting: 3,
    nightSurcharge: 220,
    airportFee: 250,
    minimumFare: 400,
  },
  '7-seater': {
    id: '7-seater',
    vehicleType: '7-seater',
    baseFare: 260,
    perKm: 24,
    perMinuteWaiting: 4,
    nightSurcharge: 280,
    airportFee: 300,
    minimumFare: 520,
  },
};

export const STARTER_VEHICLES: Omit<Vehicle, 'updatedAt'>[] = [
  {
    id: 'veh-sedan-01',
    type: 'sedan',
    name: 'City Sedan',
    registrationNumber: 'KA-01-ML-2041',
    capacity: 4,
    luggageCapacity: 2,
    perKmRate: 14,
    active: true,
  },
  {
    id: 'veh-sedan-02',
    type: 'sedan',
    name: 'Executive Sedan',
    registrationNumber: 'KA-01-ML-2048',
    capacity: 4,
    luggageCapacity: 2,
    perKmRate: 14,
    active: true,
  },
  {
    id: 'veh-suv-01',
    type: 'suv',
    name: 'Touring SUV',
    registrationNumber: 'KA-01-ML-5112',
    capacity: 5,
    luggageCapacity: 4,
    perKmRate: 20,
    active: true,
  },
  {
    id: 'veh-mpv-01',
    type: '7-seater',
    name: 'Family 7-Seater',
    registrationNumber: 'KA-01-ML-7704',
    capacity: 7,
    luggageCapacity: 5,
    perKmRate: 24,
    active: true,
  },
];

export const STARTER_DRIVERS: Omit<Driver, 'updatedAt'>[] = [
  {
    id: 'drv-01',
    name: 'Raghavendra Rao',
    licenseNumber: 'KA01-2019-004812',
    phone: '+91 98450 22104',
    active: true,
  },
  {
    id: 'drv-02',
    name: 'Vikram Menon',
    licenseNumber: 'KA01-2018-009134',
    phone: '+91 98450 33819',
    active: true,
  },
  {
    id: 'drv-03',
    name: 'Imran Siddiqui',
    licenseNumber: 'KA01-2020-011520',
    phone: '+91 98450 44762',
    active: true,
  },
];

export interface RoutePreset {
  id: string;
  label: string;
  pickup: string;
  drop: string;
  estimatedKm: number;
  tripType: TripType;
}

export const ROUTE_PRESETS: RoutePreset[] = [
  {
    id: 'preset-airport',
    label: 'Central Station to Airport',
    pickup: 'Central Railway Station, Platform 1',
    drop: 'International Airport Terminal 1',
    estimatedKm: 36,
    tripType: 'airport',
  },
  {
    id: 'preset-local',
    label: 'Indiranagar to Business Park',
    pickup: 'Indiranagar 100 Feet Road',
    drop: 'Tech Corridor Business Park, Gate 2',
    estimatedKm: 12,
    tripType: 'local',
  },
  {
    id: 'preset-outstation',
    label: 'City Center to Hilltop Retreat',
    pickup: 'MG Road Metro Plaza',
    drop: 'Nandi Hills Viewpoint Resort',
    estimatedKm: 64,
    tripType: 'outstation',
  },
];
