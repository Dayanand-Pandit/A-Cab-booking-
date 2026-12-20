import { useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { AdminDashboardView } from './components/AdminDashboardView';
import { BookingTicketModal } from './components/BookingTicketModal';
import { BookingView } from './components/BookingView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header, type AppView } from './components/Header';
import { MyBookingsView } from './components/MyBookingsView';
import { auth, googleProvider } from './lib/firebase';
import {
  checkAdminDocExists,
  ensureUserProfile,
  fetchFareRules,
  fetchVehicles,
  seedStarterFleetData,
} from './services/bookingStore';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  DEFAULT_FARE_RULES,
  type Booking,
  type FareRule,
  type Vehicle,
  type VehicleType,
} from './types/cab';

interface ToastState {
  message: string;
  tone: 'ok' | 'error';
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('book');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [savedPhone, setSavedPhone] = useState<string>('');

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [fareRules, setFareRules] = useState<Record<VehicleType, FareRule>>(DEFAULT_FARE_RULES);
  const [fleetLoading, setFleetLoading] = useState<boolean>(true);
  const [seeding, setSeeding] = useState<boolean>(false);

  const [ticketBooking, setTicketBooking] = useState<Booking | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = (message: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4000);
  };

  // Auth Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setIsAdmin(false);
        setSavedPhone('');
        setActiveView((curr) => (curr === 'admin' ? 'book' : curr));
        return;
      }

      const bootstrapAdmin =
        nextUser.emailVerified &&
        (nextUser.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase());

      if (bootstrapAdmin) {
        setIsAdmin(true);
      } else {
        void checkAdminDocExists(nextUser.uid).then((exists) => {
          setIsAdmin(exists);
          if (!exists) {
            setActiveView((curr) => (curr === 'admin' ? 'book' : curr));
          }
        });
      }

      void ensureUserProfile(
        nextUser.uid,
        nextUser.displayName ?? nextUser.email?.split('@')[0] ?? 'Rider',
        nextUser.email ?? '',
      )
        .then((profile) => {
          setSavedPhone(profile.phone || '');
        })
        .catch(() => {
          // Handled inside bookingStore
        });
    });
    return unsub;
  }, []);

  // Load publicly readable fleet & fare rules once on mount
  const loadCatalog = async () => {
    setFleetLoading(true);
    try {
      const [vehList, ruleMap] = await Promise.all([
        fetchVehicles(),
        fetchFareRules(),
      ]);
      setVehicles(vehList);
      setFareRules(ruleMap);
    } catch {
      // Keep default fare rules visible if rules not yet deployed
    } finally {
      setFleetLoading(false);
    }
  };

  useEffect(() => {
    void loadCatalog();
  }, []);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      notify('Signed in with Google.', 'ok');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Sign-in cancelled or blocked.',
        'error',
      );
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setActiveView('book');
      notify('Signed out.', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to sign out.', 'error');
    }
  };

  const handleSeedStarter = async () => {
    setSeeding(true);
    try {
      await seedStarterFleetData();
      await loadCatalog();
      notify('Starter fleet, drivers, and fare rules loaded.', 'ok');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to load starter fleet.',
        'error',
      );
    } finally {
      setSeeding(false);
    }
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-white text-[#111113]">
        <Header
          activeView={activeView}
          onSelectView={(view) => {
            if (view === 'admin' && !isAdmin) return;
            setActiveView(view);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          user={user}
          isAdmin={isAdmin}
          authLoading={!authReady}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
        />

        <main className="flex-1">
          {activeView === 'book' && (
            <BookingView
              user={user}
              isAdmin={isAdmin}
              savedPhone={savedPhone}
              vehicles={vehicles}
              fareRules={fareRules}
              fleetLoading={fleetLoading}
              onSignIn={() => void handleSignIn()}
              onBookingConfirmed={(booking) => {
                setTicketBooking(booking);
                notify(`Booking ${booking.referenceCode} confirmed.`, 'ok');
              }}
              onSeedStarter={handleSeedStarter}
              seeding={seeding}
              onPhoneUpdated={setSavedPhone}
            />
          )}

          {activeView === 'my-bookings' && (
            <MyBookingsView
              user={user}
              authReady={authReady}
              onSignIn={() => void handleSignIn()}
              onStartBooking={() => setActiveView('book')}
              onOpenTicket={(booking) => setTicketBooking(booking)}
              onNotify={notify}
            />
          )}

          {activeView === 'admin' && isAdmin && (
            <AdminDashboardView
              vehicles={vehicles}
              fareRules={fareRules}
              onVehiclesUpdated={setVehicles}
              onFareRulesUpdated={setFareRules}
              onSeedStarter={handleSeedStarter}
              seeding={seeding}
              onOpenTicket={(booking) => setTicketBooking(booking)}
              onNotify={notify}
            />
          )}
        </main>

        {/* Quiet Swiss Footer */}
        <footer className="border-t border-[#E2E2E6] bg-white no-print">
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#72727D]">
            <span>© {new Date().getFullYear()} Metroline Dispatch</span>
            <span>Pay on arrival · 30-minute vehicle turnaround buffer</span>
          </div>
        </footer>

        {/* Instant Confirmation / Ticket Modal */}
        {ticketBooking && (
          <BookingTicketModal
            booking={ticketBooking}
            onClose={() => setTicketBooking(null)}
            onGoToBookings={
              activeView === 'book'
                ? () => {
                    setTicketBooking(null);
                    setActiveView('my-bookings');
                  }
                : undefined
            }
          />
        )}

        {/* Non-blocking Toast */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={`fixed bottom-5 right-5 z-50 px-4 py-3 border text-xs font-medium bg-white max-w-sm no-print ${
              toast.tone === 'error'
                ? 'border-[#B91C1C] text-[#B91C1C]'
                : 'border-[#111113] text-[#111113]'
            }`}
          >
            {toast.message}
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
