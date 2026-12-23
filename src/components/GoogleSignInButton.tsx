import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiFetch, safeParseJson } from '../lib/api';
import { isTrustedOAuthOrigin } from '../lib/oauthOrigin';

export interface GoogleNeedsLinkingPayload {
  email: string;
  existingName: string;
  googleName: string;
  googlePicture?: string;
  linkToken: string;
  hasPassword: boolean;
}

export interface GoogleAuthConfigResponse {
  enabled: boolean;
  popupEnabled: boolean;
  oneTapEnabled: boolean;
  clientId: string | null;
  callbackUrl: string;
  missingVars?: string[];
}

interface GoogleSignInButtonProps {
  mode: 'login' | 'register' | 'link';
  label?: string;
  config: GoogleAuthConfigResponse | null;
  disabled?: boolean;
  onSuccess: (info: { mode: 'login' | 'link'; isNewUser?: boolean }) => void;
  onNeedsLinking?: (payload: GoogleNeedsLinkingPayload) => void;
  onError: (message: string) => void;
}

/** Official 4-color Google "G" mark per Google Sign-In branding guidelines. */
export function GoogleLogoIcon({ className = 'w-[18px] h-[18px]' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function GoogleSignInButton({
  mode,
  label,
  config,
  disabled = false,
  onSuccess,
  onNeedsLinking,
  onError,
}: GoogleSignInButtonProps) {
  const [connecting, setConnecting] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const completedRef = useRef(false);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data as
        | { type?: string; mode?: 'login' | 'link'; isNewUser?: boolean; error?: string }
        | (GoogleNeedsLinkingPayload & { type?: string });
      if (!data || typeof data !== 'object') return;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        completedRef.current = true;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        const msg = data as { mode?: 'login' | 'link'; isNewUser?: boolean };
        onSuccess({ mode: msg.mode === 'link' ? 'link' : 'login', isNewUser: msg.isNewUser });
      } else if (data.type === 'OAUTH_NEEDS_LINKING') {
        completedRef.current = true;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        const linkPayload = data as GoogleNeedsLinkingPayload;
        if (onNeedsLinking) {
          onNeedsLinking({
            email: linkPayload.email,
            existingName: linkPayload.existingName,
            googleName: linkPayload.googleName,
            googlePicture: linkPayload.googlePicture,
            linkToken: linkPayload.linkToken,
            hasPassword: linkPayload.hasPassword,
          });
        } else {
          onError('An account with this email already exists. Sign in with your password to link Google.');
        }
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        completedRef.current = true;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        const errMsg = (data as { error?: string }).error;
        onError(errMsg || 'Google sign-in failed. Please try again.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onSuccess, onNeedsLinking, onError]);

  const handleClick = async () => {
    if (connecting || disabled) return;
    completedRef.current = false;

    if (config && !config.popupEnabled) {
      onError(
        'Google Sign-In is not configured yet on this server. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Settings → Secrets.'
      );
      return;
    }

    setConnecting(true);
    try {
      const qs = mode === 'link' ? '?mode=link' : '';
      const res = await apiFetch(`/api/auth/google/url${qs}`);
      const json = await safeParseJson<{ url?: string; error?: string }>(res);
      if (!res.ok || !json.url) {
        throw new Error(json.error || 'Could not start Google Sign-In. Please try again.');
      }

      const width = 520;
      const height = 640;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));

      const popup = window.open(
        json.url,
        'hopeclips_google_oauth',
        `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,status=no,resizable=yes,scrollbars=yes`
      );
      if (!popup) {
        setConnecting(false);
        onError('Pop-up blocked. Please allow pop-ups for Hope Clips to continue with Google.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        if (completedRef.current) return;
        setConnecting(false);
        // Re-check session status in case Google COOP severed window.opener
        try {
          const meRes = await apiFetch('/api/auth/me');
          const meJson = await safeParseJson<{ user?: { id: string; googleLinked?: boolean } | null }>(meRes);
          if (meRes.ok && meJson.user) {
            if (mode === 'link' ? meJson.user.googleLinked : true) {
              onSuccess({ mode: mode === 'link' ? 'link' : 'login' });
            }
          }
        } catch {
          // User likely closed popup manually
        }
      }, 500);
    } catch (err) {
      setConnecting(false);
      onError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  const buttonText =
    label ||
    (mode === 'link'
      ? 'Link Google Account'
      : mode === 'register'
      ? 'Continue with Google'
      : 'Continue with Google');

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      disabled={disabled || connecting}
      aria-label={buttonText}
      className="w-full h-[42px] inline-flex items-center justify-center gap-3 rounded-[10px] border border-[#dadce0] bg-white px-4 text-[14px] font-medium text-[#172033] tracking-[0.01em] shadow-[0_1px_2px_rgba(23,32,51,0.05)] transition-colors hover:bg-[#F5F8FC] hover:border-[#b9c4d0] active:bg-[#E5F4FC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1599D6] disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer"
    >
      {connecting ? (
        <Loader2 className="w-[18px] h-[18px] animate-spin text-[#1599D6]" aria-hidden="true" />
      ) : (
        <GoogleLogoIcon />
      )}
      <span>{connecting ? 'Connecting to Google...' : buttonText}</span>
    </button>
  );
}
