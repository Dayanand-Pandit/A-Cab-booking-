import { Check, MessageSquare, Phone, Printer, X } from 'lucide-react';
import {
  formatDateDisplay,
  formatMinuteLabel,
} from '../services/availability';
import { formatCurrency } from '../services/fareCalculator';
import {
  STATUS_LABELS,
  TRIP_TYPE_LABELS,
  VEHICLE_TYPE_LABELS,
  type Booking,
} from '../types/cab';

interface BookingTicketModalProps {
  booking: Booking;
  onClose: () => void;
  onGoToBookings?: () => void;
  primaryActionLabel?: string;
}

export function BookingTicketModal({
  booking,
  onClose,
  onGoToBookings,
  primaryActionLabel = 'View My Bookings',
}: BookingTicketModalProps) {
  const whatsappText = encodeURIComponent(
    `Metroline Cab Confirmation\nRef: ${booking.referenceCode}\nStatus: ${STATUS_LABELS[booking.status]}\nRoute: ${booking.pickup} -> ${booking.drop}\nPickup: ${formatDateDisplay(booking.dateKey)} at ${formatMinuteLabel(booking.startMinute)}\nVehicle: ${booking.vehicleName} (${VEHICLE_TYPE_LABELS[booking.vehicleType]})\nTotal: ${formatCurrency(booking.finalFare)} (${booking.paymentStatus === 'paid' ? 'Paid' : 'Pay on arrival'})`,
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Booking confirmation ticket"
    >
      <div className="bg-white border border-[#111113] w-full max-w-xl print-ticket my-auto">
        {/* Top strip */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E2E6]">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-5 h-5 bg-[#15803D] text-white">
              <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
            </span>
            <span className="text-sm font-semibold text-[#111113]">
              {STATUS_LABELS[booking.status]}
            </span>
            <span className="text-[#C8C8CF]" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-[#5A5A64]">
              {booking.paymentStatus === 'paid' ? 'Paid' : 'Pay on arrival'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ticket"
            className="p-1.5 text-[#5A5A64] hover:text-[#111113] hover:bg-[#F5F5F7] transition-colors cursor-pointer no-print"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Reference & Route */}
        <div className="px-6 py-6 border-b border-[#E2E2E6]">
          <div className="flex flex-wrap items-baseline justify-between gap-4 mb-6">
            <div>
              <p className="text-xs text-[#72727D] mb-1">Booking reference</p>
              <p className="font-mono text-2xl font-semibold tracking-tight text-[#111113] tabular-nums">
                {booking.referenceCode}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs text-[#72727D] mb-1">Trip type</p>
              <p className="text-sm font-medium text-[#111113]">
                {TRIP_TYPE_LABELS[booking.tripType]} · {booking.estimatedKm} km
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <p className="text-xs text-[#72727D] mb-1">Pickup</p>
              <p className="text-sm font-medium text-[#111113] leading-snug">
                {booking.pickup}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#72727D] mb-1">Drop</p>
              <p className="text-sm font-medium text-[#111113] leading-snug">
                {booking.drop}
              </p>
            </div>
          </div>
        </div>

        {/* Schedule & Assignment */}
        <div className="px-6 py-5 border-b border-[#E2E2E6] grid grid-cols-2 sm:grid-cols-3 gap-5 text-sm">
          <div>
            <p className="text-xs text-[#72727D] mb-1">Date</p>
            <p className="font-medium text-[#111113]">
              {formatDateDisplay(booking.dateKey)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#72727D] mb-1">Pickup time</p>
            <p className="font-mono font-medium text-[#111113] tabular-nums">
              {formatMinuteLabel(booking.startMinute)}
            </p>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <p className="text-xs text-[#72727D] mb-1">Vehicle</p>
            <p className="font-medium text-[#111113]">
              {booking.vehicleName}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#72727D] mb-1">Passenger</p>
            <p className="font-medium text-[#111113] truncate">
              {booking.customerName}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#72727D] mb-1">Contact</p>
            <p className="font-mono text-xs text-[#111113] tabular-nums pt-0.5">
              {booking.customerPhone}
            </p>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <p className="text-xs text-[#72727D] mb-1">Driver</p>
            {booking.driverName ? (
              <div className="flex flex-col gap-0.5">
                <p className="font-medium text-[#111113]">{booking.driverName}</p>
                {booking.driverPhone && (
                  <a
                    href={`tel:${booking.driverPhone}`}
                    className="inline-flex items-center gap-1 font-mono text-xs text-[#D92D20] hover:underline"
                  >
                    <Phone className="w-3 h-3" />
                    {booking.driverPhone}
                  </a>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#5A5A64]">Assigned before pickup</p>
            )}
          </div>
        </div>

        {/* Itemized Fare */}
        <div className="px-6 py-5 border-b border-[#E2E2E6] bg-[#F5F5F7]">
          <p className="text-xs font-medium text-[#5A5A64] mb-3">
            Fare summary
          </p>
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[#5A5A64]">Base fare</span>
              <span className="font-mono tabular-nums text-[#111113]">
                {formatCurrency(booking.fareBreakdown.base)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5A5A64]">
                Distance ({booking.fareBreakdown.billableKm} km)
              </span>
              <span className="font-mono tabular-nums text-[#111113]">
                {formatCurrency(booking.fareBreakdown.distance)}
              </span>
            </div>
            {booking.fareBreakdown.waiting > 0 && (
              <div className="flex justify-between">
                <span className="text-[#5A5A64]">
                  Waiting ({booking.waitingMinutes} min)
                </span>
                <span className="font-mono tabular-nums text-[#111113]">
                  {formatCurrency(booking.fareBreakdown.waiting)}
                </span>
              </div>
            )}
            {booking.fareBreakdown.minimumApplied && (
              <div className="flex justify-between text-xs text-[#5A5A64]">
                <span>Minimum fare floor applied</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(booking.fareBreakdown.subtotal)}
                </span>
              </div>
            )}
            {booking.fareBreakdown.nightSurcharge > 0 && (
              <div className="flex justify-between">
                <span className="text-[#5A5A64]">Night surcharge (22:00–05:59)</span>
                <span className="font-mono tabular-nums text-[#111113]">
                  {formatCurrency(booking.fareBreakdown.nightSurcharge)}
                </span>
              </div>
            )}
            {booking.fareBreakdown.airportFee > 0 && (
              <div className="flex justify-between">
                <span className="text-[#5A5A64]">Airport transfer fee</span>
                <span className="font-mono tabular-nums text-[#111113]">
                  {formatCurrency(booking.fareBreakdown.airportFee)}
                </span>
              </div>
            )}
            <div className="pt-2.5 mt-2.5 border-t border-[#E2E2E6] flex justify-between items-baseline">
              <span className="font-semibold text-[#111113]">
                Total ({booking.paymentStatus === 'paid' ? 'Paid' : 'Pay on arrival'})
              </span>
              <span className="font-mono text-xl font-semibold tabular-nums text-[#111113]">
                {formatCurrency(booking.finalFare)}
              </span>
            </div>
          </div>
          {booking.notes && (
            <p className="mt-3 pt-3 border-t border-[#E2E2E6] text-xs text-[#5A5A64]">
              Note: {booking.notes}
            </p>
          )}
        </div>

        {/* Actions */}
        <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#E2E2E6] text-xs font-medium text-[#111113] hover:bg-[#F5F5F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print ticket
            </button>
            <a
              href={`https://wa.me/?text=${whatsappText}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#E2E2E6] text-xs font-medium text-[#111113] hover:bg-[#F5F5F7] transition-colors whitespace-nowrap shrink-0"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Share on WhatsApp
            </a>
          </div>
          <button
            type="button"
            onClick={onGoToBookings ?? onClose}
            className="px-5 py-2 bg-[#D92D20] text-white text-xs font-medium hover:bg-[#B92218] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {onGoToBookings ? primaryActionLabel : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
}
