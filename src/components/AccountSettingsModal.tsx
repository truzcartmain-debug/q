import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  ShieldCheck,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { AuthUser } from '../types';
import { apiFetch, safeParseJson, setAuthToken } from '../lib/api';
import {
  GoogleAuthConfigResponse,
  GoogleLogoIcon,
  GoogleSignInButton,
} from './GoogleSignInButton';
import { UserAvatar } from './UserAvatar';

interface AccountSettingsModalProps {
  isOpen: boolean;
  user: AuthUser;
  onClose: () => void;
  onUserUpdated: (user: AuthUser) => void;
  onAccountDeleted: () => void;
}

export function AccountSettingsModal({
  isOpen,
  user,
  onClose,
  onUserUpdated,
  onAccountDeleted,
}: AccountSettingsModalProps) {
  const [name, setName] = useState(user.name);
  const [picturePreview, setPicturePreview] = useState<string>(user.customPicture || user.googlePicture || '');
  const [customPictureUrl, setCustomPictureUrl] = useState(user.customPicture || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [googleConfig, setGoogleConfig] = useState<GoogleAuthConfigResponse | null>(null);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [unlinking, setUnlinking] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteEmailConfirm, setDeleteEmailConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setName(user.name);
    setCustomPictureUrl(user.customPicture || '');
    setPicturePreview(user.customPicture || user.googlePicture || '');
    setProfileNotice(null);
    setProfileError(null);
    setLinkNotice(null);
    setLinkError(null);
    setPasswordNotice(null);
    setPasswordError(null);
    setDeleteOpen(false);
    setDeletePassword('');
    setDeleteEmailConfirm('');
    setDeleteError(null);

    apiFetch('/api/auth/google/config')
      .then((r) => safeParseJson<GoogleAuthConfigResponse>(r))
      .then((cfg) => setGoogleConfig(cfg))
      .catch(() => setGoogleConfig(null));
  }, [isOpen, user.id, user.name, user.customPicture, user.googlePicture]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingProfile && !savingPassword && !deleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, savingProfile, savingPassword, deleting, onClose]);

  if (!isOpen) return null;

  const hasPassword = Boolean(user.hasPassword ?? user.authProviders?.includes('password'));
  const googleLinked = Boolean(user.googleLinked);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileError(null);
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      setProfileError('Please choose a PNG, JPEG, WebP, or GIF image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/webp', 0.86);
        setCustomPictureUrl(dataUrl);
        setPicturePreview(dataUrl);
      };
      img.onerror = () => setProfileError('Could not read the selected image.');
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileNotice(null);
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setProfileError('Display name must be at least 2 characters.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await apiFetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          customPicture: customPictureUrl.trim() ? customPictureUrl.trim() : null,
        }),
      });
      const json = await safeParseJson<{ user?: AuthUser; error?: string }>(res);
      if (!res.ok || !json.user) {
        throw new Error(json.error || 'Could not update profile.');
      }
      onUserUpdated(json.user);
      setProfileNotice('Profile saved.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleGoogleLinkSuccess = async () => {
    setLinkError(null);
    try {
      const res = await apiFetch('/api/auth/me');
      const json = await safeParseJson<{ user?: AuthUser }>(res);
      if (res.ok && json.user) {
        onUserUpdated(json.user);
        setLinkNotice('Google account connected successfully.');
      }
    } catch {
      setLinkError('Google linked, but refreshing your profile failed. Please reload.');
    }
  };

  const handleUnlinkGoogle = async () => {
    setLinkError(null);
    setLinkNotice(null);
    setUnlinking(true);
    try {
      const res = await apiFetch('/api/auth/google/unlink', { method: 'POST' });
      const json = await safeParseJson<{ user?: AuthUser; error?: string }>(res);
      if (!res.ok || !json.user) {
        throw new Error(json.error || 'Could not unlink Google account.');
      }
      onUserUpdated(json.user);
      setLinkNotice('Google account unlinked.');
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Failed to unlink Google account.');
    } finally {
      setUnlinking(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordNotice(null);
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await apiFetch('/api/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: hasPassword ? currentPassword : undefined,
          newPassword,
        }),
      });
      const json = await safeParseJson<{ user?: AuthUser; token?: string; error?: string }>(res);
      if (!res.ok || !json.user) {
        throw new Error(json.error || 'Could not save password.');
      }
      if (json.token) setAuthToken(json.token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onUserUpdated(json.user);
      setPasswordNotice(
        hasPassword ? 'Password updated and other sessions signed out.' : 'Password added! You can now sign in with email or Google.'
      );
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    setDeleting(true);
    try {
      const res = await apiFetch('/api/auth/me', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmDelete: true,
          password: hasPassword ? deletePassword : undefined,
          confirmEmail: !hasPassword ? deleteEmailConfirm.trim() : undefined,
        }),
      });
      const json = await safeParseJson<{ ok?: boolean; error?: string }>(res);
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Could not delete account.');
      }
      onAccountDeleted();
      onClose();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Account deletion failed.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-[2px] p-4 animate-ui-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-settings-title"
    >
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl border border-[#E3EAF1] bg-white shadow-2xl overflow-hidden animate-ui-modal">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E3EAF1] bg-[#F5F8FC] shrink-0">
          <div>
            <h2 id="account-settings-title" className="text-base font-bold text-[#172033]">
              Account Settings
            </h2>
            <p className="text-xs text-[#718096] mt-0.5">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account settings"
            className="p-1.5 rounded-lg text-[#718096] hover:text-[#172033] hover:bg-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-6 overflow-y-auto">
          {/* Profile */}
          <form onSubmit={handleSaveProfile} className="space-y-3.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#718096]">Profile</h3>
            <div className="flex items-center gap-4">
              <UserAvatar
                user={{ name, email: user.email, picture: picturePreview || undefined }}
                size="lg"
              />
              <div className="space-y-2 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="ui-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
                    <span>Upload Photo</span>
                  </button>
                  {customPictureUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomPictureUrl('');
                        setPicturePreview(user.googlePicture || '');
                      }}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#718096] hover:text-[#172033] hover:bg-[#F5F8FC] cursor-pointer"
                    >
                      {user.googlePicture ? 'Use Google Photo' : 'Remove'}
                    </button>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <p className="text-[11px] text-[#718096]">PNG, JPEG, WebP, or paste an https:// image URL below.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div>
                <label htmlFor="acct-display-name" className="block text-xs font-semibold text-[#172033] mb-1">
                  Display Name
                </label>
                <input
                  id="acct-display-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="hc-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="acct-picture-url" className="block text-xs font-semibold text-[#172033] mb-1">
                  Custom Avatar URL <span className="font-normal text-[#718096]">(optional)</span>
                </label>
                <input
                  id="acct-picture-url"
                  type="url"
                  value={customPictureUrl.startsWith('data:') ? '' : customPictureUrl}
                  onChange={(e) => {
                    setCustomPictureUrl(e.target.value);
                    setPicturePreview(e.target.value || user.googlePicture || '');
                  }}
                  placeholder={
                    customPictureUrl.startsWith('data:')
                      ? 'Uploaded image ready (save to apply)'
                      : 'https://example.com/avatar.png'
                  }
                  className="hc-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>

            {profileError && (
              <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {profileError}
              </p>
            )}
            {profileNotice && (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{profileNotice}</span>
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="ui-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>Save Profile</span>
              </button>
            </div>
          </form>

          <hr className="border-[#E3EAF1]" />

          {/* Connected Sign-In Methods */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#718096]">
              Connected Sign-In Methods
            </h3>

            <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <GoogleLogoIcon className="w-5 h-5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#172033]">Google</p>
                    <p className="text-[11px] text-[#718096] truncate">
                      {googleLinked
                        ? `Linked${user.googleEmail ? ` · ${user.googleEmail}` : ''}`
                        : 'Not linked yet'}
                    </p>
                  </div>
                </div>
                {googleLinked ? (
                  <button
                    type="button"
                    disabled={unlinking || !hasPassword}
                    onClick={() => void handleUnlinkGoogle()}
                    title={
                      !hasPassword
                        ? 'Add a password first before unlinking Google'
                        : 'Unlink Google account'
                    }
                    className="ui-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{unlinking ? 'Unlinking...' : 'Unlink'}</span>
                  </button>
                ) : (
                  <span className="text-[11px] font-medium text-[#718096] inline-flex items-center gap-1">
                    <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Available
                  </span>
                )}
              </div>

              {!googleLinked && (
                <GoogleSignInButton
                  mode="link"
                  label="Link Google Account"
                  config={googleConfig}
                  onSuccess={() => void handleGoogleLinkSuccess()}
                  onError={(msg) => {
                    setLinkNotice(null);
                    setLinkError(msg);
                  }}
                />
              )}

              {googleLinked && !hasPassword && (
                <p className="text-[11px] text-[#718096]">
                  Set a Hope Clips password below before unlinking Google so you keep access to your account.
                </p>
              )}

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E3EAF1]">
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-full bg-[#E5F4FC] text-[#1599D6] flex items-center justify-center">
                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-[#172033]">Email &amp; Password</p>
                    <p className="text-[11px] text-[#718096]">
                      {hasPassword ? 'Enabled' : 'Not set yet'}
                    </p>
                  </div>
                </div>
                {hasPassword && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    Active
                  </span>
                )}
              </div>
            </div>

            {linkError && (
              <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {linkError}
              </p>
            )}
            {linkNotice && (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                {linkNotice}
              </p>
            )}
          </div>

          <hr className="border-[#E3EAF1]" />

          {/* Password Setup / Change */}
          <form onSubmit={handleSavePassword} className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#718096]">
                {hasPassword ? 'Change Password' : 'Add a Password'}
              </h3>
              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="text-[11px] font-semibold text-[#1599D6] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                {showPasswords ? (
                  <>
                    <EyeOff className="w-3 h-3" aria-hidden="true" />
                    Hide
                  </>
                ) : (
                  <>
                    <Eye className="w-3 h-3" aria-hidden="true" />
                    Show
                  </>
                )}
              </button>
            </div>

            {hasPassword && (
              <input
                type={showPasswords ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                className="hc-input w-full rounded-lg px-3 py-2 text-sm"
              />
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (8+ chars)"
                className="hc-input w-full rounded-lg px-3 py-2 text-sm"
              />
              <input
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                className="hc-input w-full rounded-lg px-3 py-2 text-sm"
              />
            </div>

            {passwordError && (
              <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {passwordError}
              </p>
            )}
            {passwordNotice && (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                {passwordNotice}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPassword}
                className="ui-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>{hasPassword ? 'Update Password' : 'Save Password'}</span>
              </button>
            </div>
          </form>

          <hr className="border-[#E3EAF1]" />

          {/* Delete Account */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-rose-700">Delete Account</h3>
                <p className="text-[11px] text-[#718096] mt-0.5">
                  Permanently removes your Hope Clips account, saved preferences, and owned projects.
                </p>
              </div>
              {!deleteOpen && (
                <button
                  type="button"
                  onClick={() => setDeleteOpen(true)}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              )}
            </div>

            {deleteOpen && (
              <form
                onSubmit={handleDeleteAccount}
                className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 space-y-3"
              >
                <p className="text-xs font-medium text-rose-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" aria-hidden="true" />
                  <span>This action cannot be undone. Confirm below to permanently delete your account.</span>
                </p>
                {hasPassword ? (
                  <input
                    type="password"
                    required
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Enter your password to confirm"
                    className="w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm text-[#172033] focus:outline-none focus:ring-2 focus:ring-rose-500/30"
                  />
                ) : (
                  <input
                    type="email"
                    required
                    value={deleteEmailConfirm}
                    onChange={(e) => setDeleteEmailConfirm(e.target.value)}
                    placeholder={`Type ${user.email} to confirm`}
                    className="w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm text-[#172033] focus:outline-none focus:ring-2 focus:ring-rose-500/30"
                  />
                )}
                {deleteError && (
                  <p role="alert" className="text-xs text-rose-800 font-medium">
                    {deleteError}
                  </p>
                )}
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => {
                      setDeleteOpen(false);
                      setDeleteError(null);
                    }}
                    className="rounded-lg border border-[#E3EAF1] bg-white px-3 py-1.5 text-xs font-semibold text-[#172033] hover:bg-[#F5F8FC] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={deleting}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                  >
                    {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                    <span>Permanently Delete Account</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
