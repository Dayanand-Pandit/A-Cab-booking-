import type { User } from 'firebase/auth';
import { LogOut } from 'lucide-react';

export type AppView = 'book' | 'my-bookings' | 'admin';

interface HeaderProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  user: User | null;
  isAdmin: boolean;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function Header({
  activeView,
  onSelectView,
  user,
  isAdmin,
  authLoading,
  onSignIn,
  onSignOut,
}: HeaderProps) {
  const navItems: { id: AppView; label: string }[] = [
    { id: 'book', label: 'Book Ride' },
    { id: 'my-bookings', label: 'My Bookings' },
    ...(isAdmin ? [{ id: 'admin' as AppView, label: 'Admin' }] : []),
  ];

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-[#E2E2E6] no-print">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text wordmark */}
        <button
          type="button"
          onClick={() => onSelectView('book')}
          className="text-lg font-bold tracking-[-0.03em] text-[#111113] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Metroline
        </button>

        {/* Zone 2: Concise single-line nav links */}
        <nav className="flex items-center gap-6 sm:gap-8" aria-label="Primary navigation">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative py-5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive ? 'text-[#111113]' : 'text-[#5A5A64] hover:text-[#111113]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#D92D20]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {authLoading ? (
            <span className="text-xs font-mono text-[#72727D] whitespace-nowrap shrink-0">
              Checking
            </span>
          ) : user ? (
            <button
              type="button"
              onClick={onSignOut}
              title={`Sign out (${user.email ?? user.displayName ?? 'Account'})`}
              className="inline-flex items-center gap-2 px-3.5 py-2 border border-[#E2E2E6] text-xs font-medium text-[#111113] hover:bg-[#F5F5F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="max-w-[110px] truncate hidden sm:inline">
                {user.displayName?.split(' ')[0] ?? user.email?.split('@')[0] ?? 'Account'}
              </span>
              <LogOut className="w-3.5 h-3.5 text-[#5A5A64]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 bg-[#111113] text-white text-xs font-medium hover:bg-[#2a2a2e] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
