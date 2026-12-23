import { useEffect, useRef } from 'react';
import { apiFetch, safeParseJson } from '../lib/api';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: Record<string, unknown>) => void;
          prompt: (momentListener?: (notification: {
            isNotDisplayed?: () => boolean;
            isSkippedMoment?: () => boolean;
            isDismissedMoment?: () => boolean;
            getDismissedReason?: () => string;
          }) => void) => void;
          cancel: () => void;
        };
      };
    };
  }
}

const DISMISS_STORAGE_KEY = 'hopeclips_google_onetap_dismissed_at';
const DISMISS_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours

function isOneTapDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function markOneTapDismissed(): void {
  try {
    localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage quota errors
  }
}

let gsiScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gsiScriptPromise) return gsiScriptPromise;
  gsiScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google script')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Identity Services'));
    document.head.appendChild(script);
  });
  return gsiScriptPromise;
}

export function useGoogleOneTap(options: {
  enabled: boolean;
  clientId: string | null;
  onCredential: (credential: string, nonce: string) => void;
}) {
  const { enabled, clientId, onCredential } = options;
  const callbackRef = useRef(onCredential);
  callbackRef.current = onCredential;

  useEffect(() => {
    if (!enabled || !clientId || isOneTapDismissed()) return;
    let cancelled = false;

    const start = async () => {
      try {
        const nonceRes = await apiFetch('/api/auth/google/nonce', { method: 'POST' });
        if (!nonceRes.ok || cancelled) return;
        const { nonce } = await safeParseJson<{ nonce?: string }>(nonceRes);
        if (!nonce || cancelled) return;

        await loadGoogleIdentityScript();
        if (cancelled || !window.google?.accounts?.id) return;

        window.google.accounts.id.initialize({
          client_id: clientId,
          nonce,
          auto_select: false,
          cancel_on_tap_outside: true,
          context: 'signin',
          itp_support: true,
          callback: (response: { credential?: string }) => {
            if (response?.credential) {
              callbackRef.current(response.credential, nonce);
            }
          },
        });

        window.google.accounts.id.prompt((notification) => {
          if (notification.isDismissedMoment?.() && notification.getDismissedReason?.() === 'credential_returned') {
            return;
          }
          if (notification.isDismissedMoment?.() || notification.isSkippedMoment?.()) {
            markOneTapDismissed();
          }
        });
      } catch {
        // Gracefully ignore when blocked by 3rd-party cookies, ad blockers, or network restrictions
      }
    };

    void start();

    return () => {
      cancelled = true;
      try {
        window.google?.accounts?.id?.cancel();
      } catch {
        // Ignore teardown issues
      }
    };
  }, [enabled, clientId]);
}
