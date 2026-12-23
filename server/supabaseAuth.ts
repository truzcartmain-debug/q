import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Request } from "express";

export interface VerifiedSupabaseUser {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string;
  emailVerified: boolean;
}

let cachedAnonClient: SupabaseClient | null = null;
let cachedConfigKey = "";

export function getSupabaseServerConfig(): {
  configured: boolean;
  url: string;
  anonKey: string;
  hasServiceRole: boolean;
} {
  const url = String(process.env.SUPABASE_URL || "").trim();
  const anonKey = String(process.env.SUPABASE_ANON_KEY || "").trim();
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const configured = Boolean(url && anonKey);
  return { configured, url, anonKey, hasServiceRole: Boolean(url && serviceKey) };
}

function getVerifierClient(): SupabaseClient | null {
  const { configured, url, anonKey } = getSupabaseServerConfig();
  if (!configured) return null;
  const key = `${url}|${anonKey}`;
  if (!cachedAnonClient || cachedConfigKey !== key) {
    cachedAnonClient = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    cachedConfigKey = key;
  }
  return cachedAnonClient;
}

export function extractBearerToken(req: Request): string | null {
  const raw = req.headers.authorization;
  if (!raw || typeof raw !== "string") return null;
  const match = raw.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim() || "";
  return token.length > 20 ? token : null;
}

/**
 * Verifies a Supabase JWT access token on the server via supabase.auth.getUser().
 * Never trusts frontend-supplied userId values.
 */
export async function verifySupabaseBearerToken(
  token: string | null
): Promise<VerifiedSupabaseUser | null> {
  if (!token) return null;
  const client = getVerifierClient();
  if (!client) return null;
  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user?.id || !data.user.email) {
      return null;
    }
    const meta = (data.user.user_metadata || {}) as Record<string, unknown>;
    const name =
      String(meta.full_name || meta.name || "").trim() ||
      data.user.email.split("@")[0] ||
      "User";
    const avatarRaw = String(meta.avatar_url || meta.picture || "").trim();
    const avatarUrl =
      avatarRaw && /^https:\/\//i.test(avatarRaw) ? avatarRaw : undefined;
    return {
      id: data.user.id,
      email: data.user.email,
      name,
      avatarUrl,
      emailVerified: Boolean(data.user.email_confirmed_at),
    };
  } catch {
    return null;
  }
}
