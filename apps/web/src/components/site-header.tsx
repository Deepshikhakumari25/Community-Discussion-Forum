'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { clearSession, getSessionUser, SessionUser } from '@/lib/api';

export function SiteHeader() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [signOutError, setSignOutError] = useState('');

  useEffect(() => {
    setUser(getSessionUser());
    const syncUser = () => setUser(getSessionUser());
    window.addEventListener('gather:session-changed', syncUser);
    return () => window.removeEventListener('gather:session-changed', syncUser);
  }, []);

  async function signOut() {
    const refreshToken = window.sessionStorage.getItem('gather_refresh_token');
    let failure = '';
    try {
      if (refreshToken) {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}/api/auth/logout`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
          cache: 'no-store',
        });
        if (!response.ok) failure = 'You were signed out on this device, but the server could not revoke the refresh token.';
      }
    } catch {
      failure = 'You were signed out on this device, but the server could not revoke the refresh token.';
    } finally {
      clearSession();
    }
    setUser(null);
    if (failure) setSignOutError(failure);
    else window.location.assign('/');
  }

  return (
    <header className="border-b border-[#e6ebe6] bg-white/90">
      <div className="shell flex min-h-[72px] flex-wrap items-center justify-between gap-3 py-3">
        <Link href="/" className="flex items-center gap-2 text-xl font-black tracking-tight">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-forest text-white">g</span>
          gather<span className="text-forest">.</span>
        </Link>
        <nav className="order-3 flex w-full items-center gap-4 overflow-x-auto pb-1 text-xs font-semibold text-muted md:order-none md:w-auto md:gap-7 md:pb-0 md:text-sm">
          <Link href="/feed" className="hover:text-ink">Explore</Link>
          <Link href="/search" className="hover:text-ink">Search</Link>
          <Link href="/chat" className="hover:text-ink">Chat</Link>
          <Link href="/bookmarks" className="hover:text-ink">Bookmarks</Link>
          <Link href="/notifications" className="hover:text-ink">Notifications</Link>
          {user && <Link href="/profile" className="hover:text-ink">Profile</Link>}
          {user && (user.role === 'ADMIN' || user.role === 'MOD') && <Link href="/moderation" className="hover:text-ink">Moderation</Link>}
          {user?.role === 'ADMIN' && <Link href="/admin" className="hover:text-ink">Admin</Link>}
        </nav>
        <div className="flex items-center gap-3">
          {user ? (
            <>
              <span className="hidden text-sm font-medium sm:inline">Hi, {user.displayName}</span>
              <button onClick={signOut} className="rounded-full border border-[#dfe6df] px-4 py-2 text-sm font-semibold hover:bg-canvas">Sign out</button>
            </>
          ) : (
            <>
              <Link href="/login" className="px-2 py-2 text-sm font-semibold">Log in</Link>
              <Link href="/register" className="button-primary text-sm">Join community</Link>
            </>
          )}
        </div>
      </div>
      {signOutError && <p role="status" className="shell pb-3 text-xs text-amber-800">{signOutError}</p>}
    </header>
  );
}
