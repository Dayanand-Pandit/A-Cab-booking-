import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Phone, Ticket, X } from 'lucide-react';
import {
  formatDateDisplay,
  formatMinuteLabel,
} from '../services/availability';
import {
  cancelBookingAndReleaseSlot,
  subscribeMyBookings,
} from '../services/bookingStore';
import { formatCurrency } from '../services/fareCalculator';
import {
  STATUS_LABELS,
  TRIP_TYPE_LABELS,
  VEHICLE_TYPE_LABELS,
  type Booking,
  type BookingStatus,
} from '../types/cab';

type FilterTab = 'all' | 'upcoming' | 'completed' | 'cancelled';

interface MyBookingsViewProps {
  user: User | null;
  authReady: boolean;
  onSignIn: () => void;
  onStartBooking: () => void;
  onOpenTicket: (booking: Booking) => void;
  onNotify: (message: string, tone?: 'ok' | 'error') => void;
}

const STATUS_TEXT_COLOR: Record<BookingStatus, string> = {
  confirmed: 'text-[#111113]',
  driver_assigned: 'text-[#B45309]',
  started: 'text-[#111113]',
  completed: 'text-[#15803D]',
  cancelled: 'text-[#B91C1C]',
};

export function MyBookingsView({
  user,
  authReady,
  onSignIn,
  onStartBooking,
  onOpenTicket,
  onNotify,
}: MyBookingsViewProps) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [confirmCancelBooking, setConfirmCancelBooking] = useState<Booking | null>(null);
  const [cancellingId, setCancellingId] = useState<string>('');

  const uid = user?.uid;

  useEffect(() => {
    if (!authReady || !uid) {
      setBookings([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = subscribeMyBookings(
      uid,
      (rows) => {
        setBookings(rows);
        setLoading(false);
      },
      () => {
        setLoading(false);
      },
    );
    return unsub;
  }, [authReady, uid]);

  const filteredBookings = useMemo(() => {
    if (filter === 'all') return bookings;
    if (filter === 'upcoming') {
      return bookings.filter(
        (b) =>
          b.status === 'confirmed' ||
          b.status === 'driver_assigned' ||
          b.status === 'started',
      );
    }
    return bookings.filter((b) => b.status === filter);
  }, [bookings, filter]);

  const counts = useMemo(
    () => ({
      all: bookings.length,
      upcoming: bookings.filter(
        (b) =>
          b.status === 'confirmed' ||
          b.status === 'driver_assigned' ||
          b.status === 'started',
      ).length,
      completed: bookings.filter((b) => b.status === 'completed').length,
      cancelled: bookings.filter((b) => b.status === 'cancelled').length,
    }),
    [bookings],
  );

  const handleConfirmCancel = async () => {
    if (!confirmCancelBooking) return;
    setCancellingId(confirmCancelBooking.id);
    try {
      await cancelBookingAndReleaseSlot(confirmCancelBooking.id);
      onNotify(`Booking ${confirmCancelBooking.referenceCode} cancelled and time slot released.`, 'ok');
      setConfirmCancelBooking(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to cancel booking.',
        'error',
      );
    } finally {
      setCancellingId('');
    }
  };

  if (!authReady) {
    return (
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-14">
        <div className="h-6 w-48 bg-[#F5F5F7] mb-4" />
        <div className="h-12 w-full bg-[#F5F5F7] mb-2" />
        <div className="h-12 w-full bg-[#F5F5F7]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-20">
        <div className="max-w-lg border border-[#E2E2E6] p-8">
          <h1 className="text-2xl font-bold tracking-tight text-[#111113] mb-3">
            My Bookings
          </h1>
          <p className="text-sm text-[#5A5A64] leading-relaxed mb-6">
            Sign in with Google to view your confirmed rides, driver details, printable
            tickets, and cancellation controls.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="px-5 py-2.5 bg-[#111113] text-white text-sm font-medium hover:bg-[#2a2a2e] transition-colors cursor-pointer"
          >
            Sign in with Google
          </button>
        </div>
      </div>
    );
  }

  const tabs: { id: FilterTab; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'upcoming', label: 'Upcoming', count: counts.upcoming },
    { id: 'completed', label: 'Completed', count: counts.completed },
    { id: 'cancelled', label: 'Cancelled', count: counts.cancelled },
  ];

  return (
    <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-10 lg:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-[#111113] mb-8">
        <div>
          <h1 className="text-3xl font-bold tracking-[-0.03em] text-[#111113] mb-1">
            My Bookings
          </h1>
          <p className="text-sm text-[#5A5A64]">
            {user.email} · Instant confirmations &amp; pay-on-arrival receipts
          </p>
        </div>
        <button
          type="button"
          onClick={onStartBooking}
          className="px-5 py-2.5 bg-[#D92D20] text-white text-xs font-semibold hover:bg-[#B92218] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Book New Ride
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-1 border border-[#E2E2E6] p-1 w-fit mb-8 bg-[#F5F5F7]">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              filter === tab.id
                ? 'bg-white text-[#111113] border border-[#E2E2E6]'
                : 'text-[#5A5A64] hover:text-[#111113] border border-transparent'
            }`}
          >
            {tab.label}{' '}
            <span className="font-mono tabular-nums text-[#72727D] ml-1">
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="border-t border-[#E2E2E6]">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="py-5 border-b border-[#E2E2E6] grid grid-cols-12 gap-4 items-center"
            >
              <div className="col-span-3 h-4 bg-[#F5F5F7]" />
              <div className="col-span-4 h-4 bg-[#F5F5F7]" />
              <div className="col-span-3 h-4 bg-[#F5F5F7]" />
              <div className="col-span-2 h-4 bg-[#F5F5F7]" />
            </div>
          ))}
        </div>
      ) : filteredBookings.length === 0 ? (
        <div className="border border-[#E2E2E6] p-12 text-center">
          <p className="text-base font-medium text-[#111113] mb-2">
            {filter === 'all' ? 'No bookings yet' : `No ${filter} bookings`}
          </p>
          <p className="text-sm text-[#5A5A64] mb-6">
            {filter === 'all'
              ? 'Reserve your first cab in under a minute with instant fare transparency.'
              : 'Switch tabs or book a new ride to see it listed here.'}
          </p>
          <button
            type="button"
            onClick={onStartBooking}
            className="px-5 py-2.5 bg-[#111113] text-white text-xs font-medium hover:bg-[#2a2a2e] transition-colors cursor-pointer"
          >
            Book Your First Ride
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto border-t border-[#E2E2E6]">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-[#111113] text-[11px] font-medium text-[#5A5A64]">
                <th className="py-3 pr-4">Reference &amp; Pickup</th>
                <th className="py-3 px-4">Route</th>
                <th className="py-3 px-4">Vehicle &amp; Driver</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Fare</th>
                <th className="py-3 pl-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredBookings.map((booking) => {
                const canCancel =
                  booking.status === 'confirmed' ||
                  booking.status === 'driver_assigned';

                return (
                  <tr
                    key={booking.id}
                    className="border-b border-[#E2E2E6] hover:bg-[#FAFAFB] transition-colors align-top"
                  >
                    <td className="py-4 pr-4">
                      <p className="font-mono text-xs font-semibold text-[#111113] tabular-nums">
                        {booking.referenceCode}
                      </p>
                      <p className="text-xs text-[#5A5A64] mt-1">
                        {formatDateDisplay(booking.dateKey)}
                      </p>
                      <p className="font-mono text-xs text-[#111113] tabular-nums">
                        {formatMinuteLabel(booking.startMinute)}
                      </p>
                    </td>
                    <td className="py-4 px-4 max-w-[260px]">
                      <p className="text-sm font-medium text-[#111113] truncate">
                        {booking.pickup}
                      </p>
                      <p className="text-xs text-[#5A5A64] truncate mt-0.5">
                        to {booking.drop}
                      </p>
                      <p className="text-[11px] text-[#72727D] mt-1">
                        {TRIP_TYPE_LABELS[booking.tripType]} · {booking.estimatedKm} km
                      </p>
                    </td>
                    <td className="py-4 px-4">
                      <p className="text-sm font-medium text-[#111113]">
                        {booking.vehicleName}
                      </p>
                      <p className="text-xs text-[#72727D]">
                        {VEHICLE_TYPE_LABELS[booking.vehicleType]}
                      </p>
                      {booking.driverName ? (
                        <div className="mt-1.5 text-xs text-[#111113]">
                          <span>{booking.driverName}</span>
                          {booking.driverPhone && (
                            <a
                              href={`tel:${booking.driverPhone}`}
                              className="inline-flex items-center gap-1 ml-2 font-mono text-[11px] text-[#D92D20] hover:underline"
                            >
                              <Phone className="w-3 h-3" />
                              Call
                            </a>
                          )}
                        </div>
                      ) : (
                        <p className="mt-1 text-[11px] text-[#72727D]">
                          Driver pending
                        </p>
                      )}
                    </td>
                    <td className="py-4 px-4">
                      <p className={`text-xs font-semibold ${STATUS_TEXT_COLOR[booking.status]}`}>
                        {STATUS_LABELS[booking.status]}
                      </p>
                      <p className="text-[11px] text-[#72727D] mt-1">
                        {booking.paymentStatus === 'paid' ? 'Paid' : 'Pay on arrival'}
                      </p>
                    </td>
                    <td className="py-4 px-4 text-right">
                      <p className="font-mono text-sm font-semibold tabular-nums text-[#111113]">
                        {formatCurrency(booking.finalFare)}
                      </p>
                    </td>
                    <td className="py-4 pl-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenTicket(booking)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2E2E6] text-xs font-medium text-[#111113] hover:bg-[#F5F5F7] transition-colors cursor-pointer"
                        >
                          <Ticket className="w-3.5 h-3.5" />
                          Ticket
                        </button>
                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelBooking(booking)}
                            className="px-2.5 py-1.5 border border-[#E2E2E6] text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] hover:border-[#B91C1C]/40 transition-colors cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Cancel Confirmation Dialog */}
      {confirmCancelBooking && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm booking cancellation"
        >
          <div className="bg-white border border-[#111113] max-w-md w-full p-6">
            <div className="flex items-start justify-between gap-4 mb-4">
              <h2 className="text-lg font-semibold text-[#111113]">
                Cancel booking {confirmCancelBooking.referenceCode}?
              </h2>
              <button
                type="button"
                onClick={() => setConfirmCancelBooking(null)}
                aria-label="Close dialog"
                className="p-1 text-[#5A5A64] hover:text-[#111113] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#5A5A64] mb-6 leading-relaxed">
              This will mark your ride from <strong>{confirmCancelBooking.pickup}</strong>{' '}
              as cancelled and immediately release the vehicle&apos;s reserved time slot.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmCancelBooking(null)}
                className="px-4 py-2 border border-[#E2E2E6] text-xs font-medium text-[#111113] hover:bg-[#F5F5F7] cursor-pointer"
              >
                Keep booking
              </button>
              <button
                type="button"
                disabled={Boolean(cancellingId)}
                onClick={() => void handleConfirmCancel()}
                className="px-4 py-2 bg-[#B91C1C] text-white text-xs font-medium hover:bg-[#991B1B] disabled:opacity-60 cursor-pointer"
              >
                {cancellingId ? 'Cancelling...' : 'Confirm cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
