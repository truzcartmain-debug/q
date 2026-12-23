import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseClientConfigured = Boolean(supabaseUrl && supabaseAnonKey);

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseClientConfigured) return null;
  if (!client) {
    client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return client;
}

export async function getSupabaseAccessToken(): Promise<string | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  try {
    const { data } = await sb.auth.getSession();
    return data.session?.access_token || null;
  } catch {
    return null;
  }
}

export async function signInWithSupabaseGoogle(): Promise<{ error?: string }> {
  const sb = getSupabaseClient();
  if (!sb) return { error: 'Supabase authentication is not configured yet.' };
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
    },
  });
  return error ? { error: error.message } : {};
}

export async function signUpWithSupabaseEmail(params: {
  email: string;
  password: string;
  name: string;
}): Promise<{ needsVerification?: boolean; accessToken?: string; error?: string }> {
  const sb = getSupabaseClient();
  if (!sb) return { error: 'Supabase authentication is not configured yet.' };
  const { data, error } = await sb.auth.signUp({
    email: params.email,
    password: params.password,
    options: {
      data: { full_name: params.name },
      emailRedirectTo: window.location.origin,
    },
  });
  if (error) return { error: error.message };
  if (!data.session) return { needsVerification: true };
  return { accessToken: data.session.access_token };
}

export async function signInWithSupabaseEmail(params: {
  email: string;
  password: string;
}): Promise<{ accessToken?: string; error?: string }> {
  const sb = getSupabaseClient();
  if (!sb) return { error: 'Supabase authentication is not configured yet.' };
  const { data, error } = await sb.auth.signInWithPassword({
    email: params.email,
    password: params.password,
  });
  if (error) return { error: error.message };
  return { accessToken: data.session?.access_token };
}

export async function sendSupabasePasswordReset(email: string): Promise<{ error?: string }> {
  const sb = getSupabaseClient();
  if (!sb) return { error: 'Supabase authentication is not configured yet.' };
  const { error } = await sb.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin,
  });
  return error ? { error: error.message } : {};
}

export async function signOutSupabase(): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  try {
    await sb.auth.signOut();
  } catch {
    // ignore sign-out network errors
  }
}
