import { useEffect, useMemo, useState } from 'react';
import { Phone, Plus, Search, Ticket, X } from 'lucide-react';
import {
  formatDateDisplay,
  formatMinuteLabel,
  getTodayDateKey,
} from '../services/availability';
import {
  assignDriverToBooking,
  fetchDrivers,
  isValidPhone,
  markBookingPaid,
  saveDriver,
  saveFareRule,
  saveVehicle,
  subscribeAllBookings,
  updateBookingStatus,
} from '../services/bookingStore';
import { formatCurrency } from '../services/fareCalculator';
import {
  STATUS_LABELS,
  TRIP_TYPE_LABELS,
  VALIDATION,
  VEHICLE_TYPE_LABELS,
  type Booking,
  type BookingStatus,
  type Driver,
  type FareRule,
  type Vehicle,
  type VehicleType,
} from '../types/cab';

type AdminTab = 'dispatch' | 'fleet' | 'fares';

interface AdminDashboardViewProps {
  vehicles: Vehicle[];
  fareRules: Record<VehicleType, FareRule>;
  onVehiclesUpdated: (vehicles: Vehicle[]) => void;
  onFareRulesUpdated: (rules: Record<VehicleType, FareRule>) => void;
  onSeedStarter: () => Promise<void>;
  seeding: boolean;
  onOpenTicket: (booking: Booking) => void;
  onNotify: (message: string, tone?: 'ok' | 'error') => void;
}

const STATUS_FILTERS: ('all' | BookingStatus)[] = [
  'all',
  'confirmed',
  'driver_assigned',
  'started',
  'completed',
  'cancelled',
];

const STATUS_TEXT_COLOR: Record<BookingStatus, string> = {
  confirmed: 'text-[#111113]',
  driver_assigned: 'text-[#B45309]',
  started: 'text-[#111113]',
  completed: 'text-[#15803D]',
  cancelled: 'text-[#B91C1C]',
};

export function AdminDashboardView({
  vehicles,
  fareRules,
  onVehiclesUpdated,
  onFareRulesUpdated,
  onSeedStarter,
  seeding,
  onOpenTicket,
  onNotify,
}: AdminDashboardViewProps) {
  const [tab, setTab] = useState<AdminTab>('dispatch');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState<boolean>(true);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all');
  const [busyId, setBusyId] = useState<string>('');

  // Editable fare drafts
  const [fareDrafts, setFareDrafts] = useState<Record<VehicleType, FareRule>>(fareRules);
  const [savingRule, setSavingRule] = useState<VehicleType | ''>('');

  // Modals for Vehicle / Driver CRUD
  const [showVehicleForm, setShowVehicleForm] = useState<boolean>(false);
  const [vId, setVId] = useState<string>('');
  const [vType, setVType] = useState<VehicleType>('sedan');
  const [vName, setVName] = useState<string>('');
  const [vPlate, setVPlate] = useState<string>('');
  const [vCapacity, setVCapacity] = useState<number>(4);
  const [vLuggage, setVLuggage] = useState<number>(2);
  const [vRate, setVRate] = useState<number>(14);

  const [showDriverForm, setShowDriverForm] = useState<boolean>(false);
  const [dId, setDId] = useState<string>('');
  const [dName, setDName] = useState<string>('');
  const [dLicense, setDLicense] = useState<string>('');
  const [dPhone, setDPhone] = useState<string>('');

  useEffect(() => {
    setFareDrafts(fareRules);
  }, [fareRules]);

  useEffect(() => {
    setBookingsLoading(true);
    const unsub = subscribeAllBookings(
      (rows) => {
        setBookings(rows);
        setBookingsLoading(false);
      },
      () => {
        setBookingsLoading(false);
      },
    );
    return unsub;
  }, []);

  useEffect(() => {
    let active = true;
    fetchDrivers()
      .then((list) => {
        if (active) setDrivers(list);
      })
      .catch(() => {
        // Error handled by store wrapper
      });
    return () => {
      active = false;
    };
  }, [seeding]);

  const todayKey = getTodayDateKey();
  const kpis = useMemo(
    () => ({
      today: bookings.filter((b) => b.dateKey === todayKey && b.status !== 'cancelled').length,
      active: bookings.filter((b) => b.status === 'driver_assigned' || b.status === 'started').length,
      unassigned: bookings.filter((b) => b.status === 'confirmed').length,
      fleet: vehicles.filter((v) => v.active).length,
    }),
    [bookings, vehicles, todayKey],
  );

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookings.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.referenceCode.toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q) ||
        b.customerPhone.toLowerCase().includes(q) ||
        b.pickup.toLowerCase().includes(q) ||
        b.drop.toLowerCase().includes(q) ||
        b.vehicleName.toLowerCase().includes(q)
      );
    });
  }, [bookings, statusFilter, searchQuery]);

  const activeDrivers = useMemo(() => drivers.filter((d) => d.active), [drivers]);

  const handleAssignDriver = async (bookingId: string, driverId: string) => {
    const drv = drivers.find((d) => d.id === driverId);
    if (!drv) return;
    setBusyId(bookingId);
    try {
      await assignDriverToBooking(bookingId, drv);
      onNotify(`Assigned ${drv.name} to booking.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Driver assignment failed.', 'error');
    } finally {
      setBusyId('');
    }
  };

  const handleAdvanceStatus = async (booking: Booking, nextStatus: BookingStatus) => {
    setBusyId(booking.id);
    try {
      await updateBookingStatus(booking.id, nextStatus);
      onNotify(`${booking.referenceCode} updated to ${STATUS_LABELS[nextStatus]}.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    } finally {
      setBusyId('');
    }
  };

  const handleTogglePayment = async (booking: Booking) => {
    const next = booking.paymentStatus === 'paid' ? 'pay_on_arrival' : 'paid';
    setBusyId(booking.id);
    try {
      await markBookingPaid(booking.id, next);
      onNotify(
        next === 'paid'
          ? `Marked ${booking.referenceCode} as Paid.`
          : `Marked ${booking.referenceCode} as Pay on arrival.`,
        'ok',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Payment status update failed.', 'error');
    } finally {
      setBusyId('');
    }
  };

  const openAddVehicle = () => {
    setVId(`veh-${Date.now().toString(36)}`);
    setVType('sedan');
    setVName('');
    setVPlate('');
    setVCapacity(4);
    setVLuggage(2);
    setVRate(fareRules.sedan.perKm);
    setShowVehicleForm(true);
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (vName.trim().length < 2 || vPlate.trim().length < 4) {
      onNotify('Enter a valid vehicle name and registration plate.', 'error');
      return;
    }
    const nextVeh: Vehicle = {
      id: vId,
      type: vType,
      name: vName.trim(),
      registrationNumber: vPlate.trim().toUpperCase(),
      capacity: vCapacity,
      luggageCapacity: vLuggage,
      perKmRate: vRate,
      active: true,
    };
    try {
      await saveVehicle(nextVeh);
      const updated = [...vehicles.filter((v) => v.id !== nextVeh.id), nextVeh];
      onVehiclesUpdated(updated);
      setShowVehicleForm(false);
      onNotify(`Saved ${nextVeh.name} (${nextVeh.registrationNumber}).`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save vehicle.', 'error');
    }
  };

  const handleToggleVehicleActive = async (veh: Vehicle) => {
    const updatedVeh = { ...veh, active: !veh.active };
    try {
      await saveVehicle({
        id: updatedVeh.id,
        type: updatedVeh.type,
        name: updatedVeh.name,
        registrationNumber: updatedVeh.registrationNumber,
        capacity: updatedVeh.capacity,
        luggageCapacity: updatedVeh.luggageCapacity,
        perKmRate: updatedVeh.perKmRate,
        active: updatedVeh.active,
      });
      onVehiclesUpdated(vehicles.map((v) => (v.id === veh.id ? updatedVeh : v)));
      onNotify(`${veh.name} set to ${updatedVeh.active ? 'active' : 'inactive'}.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update vehicle.', 'error');
    }
  };

  const openAddDriver = () => {
    setDId(`drv-${Date.now().toString(36)}`);
    setDName('');
    setDLicense('');
    setDPhone('');
    setShowDriverForm(true);
  };

  const handleSaveDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dName.trim().length < 2 || dLicense.trim().length < 4 || !isValidPhone(dPhone)) {
      onNotify('Enter valid driver name, license number, and phone.', 'error');
      return;
    }
    const nextDriver: Driver = {
      id: dId,
      name: dName.trim(),
      licenseNumber: dLicense.trim().toUpperCase(),
      phone: dPhone.trim(),
      active: true,
    };
    try {
      await saveDriver(nextDriver);
      setDrivers((prev) => [...prev.filter((d) => d.id !== nextDriver.id), nextDriver]);
      setShowDriverForm(false);
      onNotify(`Saved driver ${nextDriver.name}.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save driver.', 'error');
    }
  };

  const handleToggleDriverActive = async (drv: Driver) => {
    const updated = { ...drv, active: !drv.active };
    try {
      await saveDriver({
        id: updated.id,
        name: updated.name,
        licenseNumber: updated.licenseNumber,
        phone: updated.phone,
        active: updated.active,
      });
      setDrivers((prev) => prev.map((d) => (d.id === drv.id ? updated : d)));
      onNotify(`${drv.name} set to ${updated.active ? 'active' : 'inactive'}.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update driver.', 'error');
    }
  };

  const handleUpdateFareDraft = (
    type: VehicleType,
    field: keyof Omit<FareRule, 'id' | 'vehicleType' | 'updatedAt'>,
    value: number,
  ) => {
    setFareDrafts((prev) => ({
      ...prev,
      [type]: {
        ...prev[type],
        [field]: Number.isFinite(value) ? value : 0,
      },
    }));
  };

  const handleSaveRule = async (type: VehicleType) => {
    setSavingRule(type);
    const rule = fareDrafts[type];
    try {
      await saveFareRule({
        id: type,
        vehicleType: type,
        baseFare: rule.baseFare,
        perKm: rule.perKm,
        perMinuteWaiting: rule.perMinuteWaiting,
        nightSurcharge: rule.nightSurcharge,
        airportFee: rule.airportFee,
        minimumFare: rule.minimumFare,
      });
      onFareRulesUpdated({
        ...fareRules,
        [type]: rule,
      });
      onNotify(`${VEHICLE_TYPE_LABELS[type]} fare rules updated.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save fare rule.', 'error');
    } finally {
      setSavingRule('');
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-10 lg:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-[#111113] mb-8">
        <div>
          <h1 className="text-3xl font-bold tracking-[-0.03em] text-[#111113] mb-1">
            Dispatch Admin
          </h1>
          <p className="text-sm text-[#5A5A64]">
            Manage active bookings, driver assignments, fleet vehicles, and fare rules
          </p>
        </div>
        {(vehicles.length === 0 || drivers.length === 0) && (
          <button
            type="button"
            onClick={() => void onSeedStarter()}
            disabled={seeding}
            className="px-4 py-2.5 bg-[#111113] text-white text-xs font-medium hover:bg-[#2a2a2e] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {seeding ? 'Loading...' : 'Load Starter Fleet & Rates'}
          </button>
        )}
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E2E2E6] mb-10">
        {[
          { label: "Today's rides", value: kpis.today },
          { label: 'Active dispatch', value: kpis.active },
          { label: 'Awaiting driver', value: kpis.unassigned },
          { label: 'Active vehicles', value: kpis.fleet },
        ].map((item, idx) => (
          <div
            key={item.label}
            className={`px-6 py-5 ${idx < 3 ? 'lg:border-r border-[#E2E2E6]' : ''} ${
              idx % 2 === 0 ? 'border-r lg:border-r border-[#E2E2E6]' : ''
            } ${idx < 2 ? 'border-b lg:border-b-0 border-[#E2E2E6]' : ''}`}
          >
            <p className="text-xs text-[#72727D] mb-1.5">{item.label}</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-[#111113]">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center gap-1 border border-[#E2E2E6] p-1 w-fit mb-8 bg-[#F5F5F7]">
        {(
          [
            { id: 'dispatch', label: 'Dispatch Queue' },
            { id: 'fleet', label: 'Fleet & Drivers' },
            { id: 'fares', label: 'Fare Rules' },
          ] as { id: AdminTab; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-4 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              tab === item.id
                ? 'bg-white text-[#111113] border border-[#E2E2E6]'
                : 'text-[#5A5A64] hover:text-[#111113] border border-transparent'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: DISPATCH QUEUE */}
      {tab === 'dispatch' && (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div className="flex flex-wrap gap-1">
              {STATUS_FILTERS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === st
                      ? 'border-[#111113] bg-[#111113] text-white'
                      : 'border-[#E2E2E6] bg-white text-[#5A5A64] hover:text-[#111113]'
                  }`}
                >
                  {st === 'all' ? 'All' : STATUS_LABELS[st]}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#72727D] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ref, rider, route..."
                className="w-full pl-9 pr-3 py-2 border border-[#E2E2E6] text-xs bg-white text-[#111113] focus:border-[#111113] focus:outline-none"
              />
            </div>
          </div>

          {bookingsLoading ? (
            <div className="border-t border-[#E2E2E6]">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 border-b border-[#E2E2E6] bg-[#FAFAFB] my-1" />
              ))}
            </div>
          ) : filteredBookings.length === 0 ? (
            <div className="border border-[#E2E2E6] p-12 text-center text-sm text-[#5A5A64]">
              No bookings match the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto border-t border-[#E2E2E6]">
              <table className="w-full text-left border-collapse min-w-[940px]">
                <thead>
                  <tr className="border-b border-[#111113] text-[11px] font-medium text-[#5A5A64]">
                    <th className="py-3 pr-3">Ref / Time</th>
                    <th className="py-3 px-3">Customer</th>
                    <th className="py-3 px-3">Route &amp; Vehicle</th>
                    <th className="py-3 px-3">Driver</th>
                    <th className="py-3 px-3">Status &amp; Pay</th>
                    <th className="py-3 px-3 text-right">Fare</th>
                    <th className="py-3 pl-3 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBookings.map((b) => {
                    const isBusy = busyId === b.id;
                    return (
                      <tr
                        key={b.id}
                        className="border-b border-[#E2E2E6] hover:bg-[#FAFAFB] align-top"
                      >
                        <td className="py-4 pr-3">
                          <p className="font-mono text-xs font-semibold text-[#111113] tabular-nums">
                            {b.referenceCode}
                          </p>
                          <p className="text-[11px] text-[#5A5A64] mt-0.5">
                            {formatDateDisplay(b.dateKey)}
                          </p>
                          <p className="font-mono text-xs text-[#111113] tabular-nums">
                            {formatMinuteLabel(b.startMinute)}
                          </p>
                        </td>
                        <td className="py-4 px-3">
                          <p className="text-xs font-medium text-[#111113]">
                            {b.customerName}
                          </p>
                          <a
                            href={`tel:${b.customerPhone}`}
                            className="inline-flex items-center gap-1 font-mono text-[11px] text-[#5A5A64] hover:text-[#D92D20] mt-0.5"
                          >
                            <Phone className="w-3 h-3" />
                            {b.customerPhone}
                          </a>
                        </td>
                        <td className="py-4 px-3 max-w-[230px]">
                          <p className="text-xs font-medium text-[#111113] truncate">
                            {b.pickup} → {b.drop}
                          </p>
                          <p className="text-[11px] text-[#72727D] mt-0.5">
                            {b.vehicleName} · {TRIP_TYPE_LABELS[b.tripType]} · {b.estimatedKm} km
                          </p>
                        </td>
                        <td className="py-4 px-3">
                          {b.status === 'cancelled' || b.status === 'completed' ? (
                            <span className="text-xs text-[#5A5A64]">
                              {b.driverName || '—'}
                            </span>
                          ) : (
                            <select
                              aria-label={`Assign driver for ${b.referenceCode}`}
                              value={b.driverId}
                              disabled={isBusy || activeDrivers.length === 0}
                              onChange={(e) => void handleAssignDriver(b.id, e.target.value)}
                              className="px-2 py-1.5 border border-[#E2E2E6] text-xs bg-white text-[#111113] focus:border-[#111113] focus:outline-none max-w-[160px]"
                            >
                              <option value="">
                                {activeDrivers.length ? 'Select driver...' : 'No active drivers'}
                              </option>
                              {activeDrivers.map((drv) => (
                                <option key={drv.id} value={drv.id}>
                                  {drv.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className="py-4 px-3">
                          <p className={`text-xs font-semibold ${STATUS_TEXT_COLOR[b.status]}`}>
                            {STATUS_LABELS[b.status]}
                          </p>
                          <button
                            type="button"
                            disabled={isBusy || b.status === 'cancelled'}
                            onClick={() => void handleTogglePayment(b)}
                            className="text-[11px] text-[#5A5A64] hover:text-[#111113] underline underline-offset-2 mt-1 disabled:no-underline cursor-pointer"
                          >
                            {b.paymentStatus === 'paid' ? 'Paid (undo)' : 'Pay on arrival · Mark paid'}
                          </button>
                        </td>
                        <td className="py-4 px-3 text-right">
                          <span className="font-mono text-xs font-semibold tabular-nums text-[#111113]">
                            {formatCurrency(b.finalFare)}
                          </span>
                        </td>
                        <td className="py-4 pl-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {b.status === 'driver_assigned' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleAdvanceStatus(b, 'started')}
                                className="px-2.5 py-1.5 bg-[#111113] text-white text-[11px] font-medium hover:bg-[#2a2a2e] cursor-pointer"
                              >
                                Start
                              </button>
                            )}
                            {b.status === 'started' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleAdvanceStatus(b, 'completed')}
                                className="px-2.5 py-1.5 bg-[#15803D] text-white text-[11px] font-medium hover:bg-[#166534] cursor-pointer"
                              >
                                Complete
                              </button>
                            )}
                            {(b.status === 'confirmed' || b.status === 'driver_assigned') && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleAdvanceStatus(b, 'cancelled')}
                                className="px-2 py-1.5 border border-[#E2E2E6] text-[11px] text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                              >
                                Cancel
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenTicket(b)}
                              title="Open ticket"
                              aria-label="Open ticket"
                              className="p-1.5 border border-[#E2E2E6] text-[#5A5A64] hover:text-[#111113] hover:bg-[#F5F5F7] cursor-pointer"
                            >
                              <Ticket className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FLEET & DRIVERS */}
      {tab === 'fleet' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
          {/* Vehicles */}
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#111113] mb-4">
              <h2 className="text-base font-semibold text-[#111113]">
                Vehicles ({vehicles.length})
              </h2>
              <button
                type="button"
                onClick={openAddVehicle}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#111113] text-white text-xs font-medium hover:bg-[#2a2a2e] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Vehicle
              </button>
            </div>

            {vehicles.length === 0 ? (
              <p className="text-sm text-[#5A5A64] py-8 border-b border-[#E2E2E6]">
                No vehicles registered yet. Add one above or load the starter fleet.
              </p>
            ) : (
              <div className="border-t border-[#E2E2E6]">
                {vehicles.map((v) => (
                  <div
                    key={v.id}
                    className="py-4 border-b border-[#E2E2E6] flex items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#111113]">
                        {v.name} ·{' '}
                        <span className="text-xs font-normal text-[#5A5A64]">
                          {VEHICLE_TYPE_LABELS[v.type]}
                        </span>
                      </p>
                      <p className="font-mono text-xs text-[#72727D] tabular-nums mt-0.5">
                        {v.registrationNumber} · {v.capacity} seats · {formatCurrency(v.perKmRate)}/km
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleVehicleActive(v)}
                      className={`px-3 py-1.5 border text-xs font-medium cursor-pointer ${
                        v.active
                          ? 'border-[#15803D]/40 text-[#15803D] hover:bg-[#F0FDF4]'
                          : 'border-[#E2E2E6] text-[#72727D] hover:bg-[#F5F5F7]'
                      }`}
                    >
                      {v.active ? 'Active' : 'Inactive'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Drivers */}
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#111113] mb-4">
              <h2 className="text-base font-semibold text-[#111113]">
                Drivers ({drivers.length})
              </h2>
              <button
                type="button"
                onClick={openAddDriver}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#111113] text-white text-xs font-medium hover:bg-[#2a2a2e] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Driver
              </button>
            </div>

            {drivers.length === 0 ? (
              <p className="text-sm text-[#5A5A64] py-8 border-b border-[#E2E2E6]">
                No drivers added yet. Add a driver to enable dispatch assignments.
              </p>
            ) : (
              <div className="border-t border-[#E2E2E6]">
                {drivers.map((d) => (
                  <div
                    key={d.id}
                    className="py-4 border-b border-[#E2E2E6] flex items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#111113]">{d.name}</p>
                      <p className="font-mono text-xs text-[#72727D] tabular-nums mt-0.5">
                        {d.phone} · {d.licenseNumber}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleDriverActive(d)}
                      className={`px-3 py-1.5 border text-xs font-medium cursor-pointer ${
                        d.active
                          ? 'border-[#15803D]/40 text-[#15803D] hover:bg-[#F0FDF4]'
                          : 'border-[#E2E2E6] text-[#72727D] hover:bg-[#F5F5F7]'
                      }`}
                    >
                      {d.active ? 'Active' : 'Inactive'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: FARE RULES */}
      {tab === 'fares' && (
        <div>
          <p className="text-sm text-[#5A5A64] mb-6 max-w-2xl">
            Formula applied live to all quotes:{' '}
            <code className="font-mono text-xs bg-[#F5F5F7] px-1.5 py-0.5 text-[#111113]">
              max(minimumFare, baseFare + km * perKm + waiting) + night + airport
            </code>
          </p>
          <div className="overflow-x-auto border-t border-[#E2E2E6]">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-[#111113] text-[11px] font-medium text-[#5A5A64]">
                  <th className="py-3 pr-4">Class</th>
                  <th className="py-3 px-2">Base (₹)</th>
                  <th className="py-3 px-2">Per km (₹)</th>
                  <th className="py-3 px-2">Wait/min (₹)</th>
                  <th className="py-3 px-2">Night (₹)</th>
                  <th className="py-3 px-2">Airport (₹)</th>
                  <th className="py-3 px-2">Minimum (₹)</th>
                  <th className="py-3 pl-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {(['sedan', 'suv', '7-seater'] as VehicleType[]).map((type) => {
                  const draft = fareDrafts[type];
                  return (
                    <tr key={type} className="border-b border-[#E2E2E6]">
                      <td className="py-4 pr-4 text-sm font-semibold text-[#111113]">
                        {VEHICLE_TYPE_LABELS[type]}
                      </td>
                      {(
                        [
                          'baseFare',
                          'perKm',
                          'perMinuteWaiting',
                          'nightSurcharge',
                          'airportFee',
                          'minimumFare',
                        ] as const
                      ).map((field) => (
                        <td key={field} className="py-3 px-2">
                          <input
                            type="number"
                            min={0}
                            aria-label={`${VEHICLE_TYPE_LABELS[type]} ${field}`}
                            value={draft[field]}
                            onChange={(e) =>
                              handleUpdateFareDraft(type, field, Number(e.target.value))
                            }
                            className="w-24 px-2.5 py-1.5 border border-[#E2E2E6] font-mono text-xs tabular-nums text-[#111113] focus:border-[#111113] focus:outline-none"
                          />
                        </td>
                      ))}
                      <td className="py-3 pl-4 text-right">
                        <button
                          type="button"
                          disabled={savingRule === type}
                          onClick={() => void handleSaveRule(type)}
                          className="px-4 py-1.5 bg-[#111113] text-white text-xs font-medium hover:bg-[#2a2a2e] disabled:opacity-60 cursor-pointer"
                        >
                          {savingRule === type ? 'Saving...' : 'Save'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Vehicle Modal */}
      {showVehicleForm && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add fleet vehicle"
        >
          <form
            onSubmit={(e) => void handleSaveVehicle(e)}
            className="bg-white border border-[#111113] max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E2E6]">
              <h2 className="text-base font-semibold text-[#111113]">Add Vehicle</h2>
              <button
                type="button"
                onClick={() => setShowVehicleForm(false)}
                aria-label="Close"
                className="p-1 text-[#5A5A64] hover:text-[#111113] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A5A64] mb-1">Class</label>
              <select
                value={vType}
                onChange={(e) => {
                  const next = e.target.value as VehicleType;
                  setVType(next);
                  setVCapacity(next === 'sedan' ? 4 : next === 'suv' ? 5 : 7);
                  setVLuggage(next === 'sedan' ? 2 : next === 'suv' ? 4 : 5);
                  setVRate(fareRules[next].perKm);
                }}
                className="w-full px-3 py-2 border border-[#E2E2E6] text-sm"
              >
                <option value="sedan">Sedan</option>
                <option value="suv">SUV</option>
                <option value="7-seater">7-Seater</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A5A64] mb-1">Display name</label>
              <input
                type="text"
                required
                maxLength={VALIDATION.maxName}
                value={vName}
                onChange={(e) => setVName(e.target.value)}
                placeholder="City Sedan 03"
                className="w-full px-3 py-2 border border-[#E2E2E6] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A5A64] mb-1">Registration number</label>
              <input
                type="text"
                required
                maxLength={VALIDATION.maxReg}
                value={vPlate}
                onChange={(e) => setVPlate(e.target.value)}
                placeholder="KA-01-ML-8821"
                className="w-full px-3 py-2 border border-[#E2E2E6] font-mono text-sm"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5A5A64] mb-1">Seats</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={vCapacity}
                  onChange={(e) => setVCapacity(Number(e.target.value))}
                  className="w-full px-2.5 py-2 border border-[#E2E2E6] font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A5A64] mb-1">Luggage</label>
                <input
                  type="number"
                  min={0}
                  max={12}
                  value={vLuggage}
                  onChange={(e) => setVLuggage(Number(e.target.value))}
                  className="w-full px-2.5 py-2 border border-[#E2E2E6] font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A5A64] mb-1">Rate/km</label>
                <input
                  type="number"
                  min={1}
                  value={vRate}
                  onChange={(e) => setVRate(Number(e.target.value))}
                  className="w-full px-2.5 py-2 border border-[#E2E2E6] font-mono text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowVehicleForm(false)}
                className="px-4 py-2 border border-[#E2E2E6] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-[#D92D20] text-white text-xs font-medium hover:bg-[#B92218] cursor-pointer"
              >
                Save Vehicle
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Driver Modal */}
      {showDriverForm && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add driver"
        >
          <form
            onSubmit={(e) => void handleSaveDriver(e)}
            className="bg-white border border-[#111113] max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E2E6]">
              <h2 className="text-base font-semibold text-[#111113]">Add Driver</h2>
              <button
                type="button"
                onClick={() => setShowDriverForm(false)}
                aria-label="Close"
                className="p-1 text-[#5A5A64] hover:text-[#111113] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A5A64] mb-1">Full name</label>
              <input
                type="text"
                required
                maxLength={VALIDATION.maxName}
                value={dName}
                onChange={(e) => setDName(e.target.value)}
                placeholder="Suresh Kumar"
                className="w-full px-3 py-2 border border-[#E2E2E6] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A5A64] mb-1">License number</label>
              <input
                type="text"
                required
                maxLength={VALIDATION.maxLicense}
                value={dLicense}
                onChange={(e) => setDLicense(e.target.value)}
                placeholder="KA01-2021-005412"
                className="w-full px-3 py-2 border border-[#E2E2E6] font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A5A64] mb-1">Phone number</label>
              <input
                type="tel"
                required
                maxLength={VALIDATION.maxPhone}
                value={dPhone}
                onChange={(e) => setDPhone(e.target.value)}
                placeholder="+91 98450 55102"
                className="w-full px-3 py-2 border border-[#E2E2E6] font-mono text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDriverForm(false)}
                className="px-4 py-2 border border-[#E2E2E6] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-[#D92D20] text-white text-xs font-medium hover:bg-[#B92218] cursor-pointer"
              >
                Save Driver
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
