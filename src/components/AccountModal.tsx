import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Lock, X } from 'lucide-react';
import { ACCENT_TOKENS } from '../config/themeConfig';
import { apiRequest, setAuthToken } from '../lib/api';
import type { AccentColorKey, UserSession } from '../types';

interface AccountModalProps {
  isOpen: boolean;
  accentColor: AccentColorKey;
  googleClientId: string;
  session: UserSession | null;
  onClose: () => void;
  onAuthenticated: (session: UserSession) => void;
  onLogout: () => void;
  onInstallClick: () => void;
  isInstalled: boolean;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  accentColor,
  googleClientId,
  session,
  onClose,
  onAuthenticated,
  onLogout,
  onInstallClick,
  isInstalled,
}) => {
  const [step, setStep] = useState<'entry' | 'passcode'>('entry');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement>(null);

  const accent = ACCENT_TOKENS[accentColor] || ACCENT_TOKENS['pale-blue'];

  useEffect(() => {
    if (!isOpen) {
      setStep('entry');
      setPasscode('');
      setError('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !googleClientId || session) return;

    const initGis = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response) => {
          if (!response.credential) return;
          setBusy(true);
          setError('');
          try {
            const res = await apiRequest<{ token: string; session: UserSession }>(
              '/api/auth/google',
              {
                method: 'POST',
                body: JSON.stringify({ idToken: response.credential }),
              },
            );
            setAuthToken(res.token);
            onAuthenticated(res.session);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Google sign-in failed');
          } finally {
            setBusy(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        width: 320,
        text: 'signin_with',
      });
    };

    if (window.google?.accounts?.id) {
      initGis();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGis;
    document.head.appendChild(script);
  }, [isOpen, googleClientId, session, onAuthenticated]);

  if (!isOpen) return null;

  const handleEmailContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiRequest<{
        step: 'passcode_required' | 'signed_in';
        email?: string;
        token?: string;
        session?: UserSession;
      }>('/api/auth/email-step', {
        method: 'POST',
        body: JSON.stringify({ email, name }),
      });

      if (res.step === 'passcode_required') {
        setStep('passcode');
      } else if (res.step === 'signed_in' && res.session) {
        if (res.token) setAuthToken(res.token);
        onAuthenticated(res.session);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to continue');
    } finally {
      setBusy(false);
    }
  };

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; session: UserSession }>(
        '/api/auth/verify-passcode',
        {
          method: 'POST',
          body: JSON.stringify({ email, passcode }),
        },
      );
      setAuthToken(res.token);
      onAuthenticated(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Passcode verification failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="w-full max-w-md border ks-hairline bg-[#07070A] text-[#F8F6F3]">
        <div className="flex items-center justify-between px-6 py-4 border-b ks-hairline">
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#9CA3AF]">
            {session ? 'Account' : 'Sign In'}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="h-8 w-8 flex items-center justify-center border ks-hairline text-[#9CA3AF] hover:text-[#F8F6F3] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {session ? (
            <div className="space-y-5">
              <div className="border ks-hairline bg-[#05070F] p-4">
                <p className="text-sm font-medium text-[#F8F6F3]">{session.name}</p>
                <p className="text-xs text-[#9CA3AF] mt-0.5">{session.email}</p>
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF] mt-3">
                  Signed in via {session.provider === 'google' ? 'Google Account' : 'Email'}
                </p>
              </div>

              {!isInstalled && (
                <button
                  type="button"
                  onClick={onInstallClick}
                  className="w-full py-3 px-4 text-[11px] uppercase tracking-[0.2em] font-medium cursor-pointer"
                  style={{ backgroundColor: accent.hex, color: accent.textOnAccent }}
                >
                  Install App to Home Screen
                </button>
              )}

              <button
                type="button"
                onClick={onLogout}
                className="w-full py-2.5 text-[11px] uppercase tracking-[0.2em] border ks-hairline text-[#E5E7EB] hover:bg-white/5 cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          ) : step === 'entry' ? (
            <>
              <div>
                <h2 className="font-editorial text-3xl text-[#F8F6F3] mb-1">
                  Enter KINETIC SOLE
                </h2>
                <p className="text-xs text-[#9CA3AF]">
                  Sign in with Google or email to save builds, install the app, and track orders.
                </p>
              </div>

              {/* Real Google Sign-In */}
              <div className="space-y-2">
                {googleClientId ? (
                  <div ref={googleBtnRef} className="flex justify-center min-h-[44px]" />
                ) : (
                  <div className="border ks-hairline bg-[#05070F] px-4 py-3 text-xs text-[#9CA3AF]">
                    Google Sign-In activates automatically once{' '}
                    <span className="font-metric text-[#F8F6F3]">VITE_GOOGLE_CLIENT_ID</span> is
                    configured in environment secrets.
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.22em] text-[#6B7280]">
                <span className="flex-1 h-px bg-[rgba(248,246,243,0.14)]" />
                <span>Or continue with email</span>
                <span className="flex-1 h-px bg-[rgba(248,246,243,0.14)]" />
              </div>

              <form onSubmit={handleEmailContinue} className="space-y-4">
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF] mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full bg-[#05070F] border ks-hairline px-3.5 py-2.5 text-sm text-[#F8F6F3] placeholder:text-[#6B7280] focus:outline-none focus:border-[#BADCE4]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF] mb-1.5">
                    Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full bg-[#05070F] border ks-hairline px-3.5 py-2.5 text-sm text-[#F8F6F3] placeholder:text-[#6B7280] focus:outline-none focus:border-[#BADCE4]"
                  />
                </div>

                {error && <p className="text-xs text-red-400">{error}</p>}

                <button
                  type="submit"
                  disabled={busy}
                  className="ks-btn-sweep w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-[11px] uppercase tracking-[0.2em] font-medium cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: '#F8F6F3', color: '#07070A' }}
                >
                  {busy ? 'Checking...' : 'Continue'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </form>
            </>
          ) : (
            /* Passcode step — strictly shown ONLY after backend verifies one of the 2 authorized emails */
            <form onSubmit={handlePasscodeSubmit} className="space-y-5">
              <div
                className="flex items-center gap-2.5 px-3.5 py-2.5 border text-xs"
                style={{
                  borderColor: accent.hex,
                  backgroundColor: accent.softRgba,
                  color: '#F8F6F3',
                }}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: accent.hex }} />
                <span>Admin Access Connected · {email}</span>
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF] mb-1.5">
                  Passcode
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    autoFocus
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter passcode"
                    className="w-full bg-[#05070F] border ks-hairline pl-10 pr-3.5 py-2.5 font-metric text-sm text-[#F8F6F3] focus:outline-none focus:border-[#BADCE4]"
                  />
                </div>
              </div>

              {error && <p className="text-xs text-red-400">{error}</p>}

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setStep('entry');
                    setPasscode('');
                    setError('');
                  }}
                  className="px-4 py-3 text-[11px] uppercase tracking-[0.18em] border ks-hairline text-[#9CA3AF] hover:text-[#F8F6F3] cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="ks-btn-sweep flex-1 py-3 px-4 text-[11px] uppercase tracking-[0.2em] font-medium cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: '#F8F6F3', color: '#07070A' }}
                >
                  {busy ? 'Verifying...' : 'Unlock Studio'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
