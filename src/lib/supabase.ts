import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { LocationCode, UserRole } from '../types/erp';

export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://xtoxholfblvngybwqywt.supabase.co';
export const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_oElgMlKBEEPkb8KcenDVbg_KKsCXi7s';

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return client;
}

export interface AuthenticatedSessionInfo {
  userId: string;
  email: string;
  displayName: string;
  role: UserRole;
  assignedLocationCode: LocationCode | null; // null = Admin (all branches)
  isPreviewSession?: boolean;
}

export function inferBranchFromEmail(email: string): {
  role: UserRole;
  assignedLocationCode: LocationCode | null;
  displayName: string;
} {
  const lower = email.toLowerCase();
  if (lower.includes('godown') || lower.includes('gdn') || lower.includes('warehouse')) {
    return { role: 'godown_manager', assignedLocationCode: 'GDN', displayName: 'Central Godown' };
  }
  const shopMatch = lower.match(/(?:shop|store|s)([1-9]\d*)/i);
  if (shopMatch) {
    const num = shopMatch[1];
    return {
      role: 'branch_manager',
      assignedLocationCode: `S${num}`,
      displayName: `Shop ${num}`,
    };
  }
  return { role: 'admin', assignedLocationCode: null, displayName: 'Owner / Admin' };
}

export async function resolveSupabaseUserProfile(
  userId: string,
  email: string,
  metadata?: Record<string, unknown>
): Promise<AuthenticatedSessionInfo> {
  const sb = getSupabaseClient();
  // Try reading user_profiles if deployed in Supabase
  try {
    const { data, error } = await sb
      .from('user_profiles')
      .select('full_name, role, assigned_location_id, locations(code)')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) {
      const locRel = data.locations as { code?: LocationCode } | Array<{ code?: LocationCode }> | null;
      const locCode = Array.isArray(locRel) ? locRel[0]?.code ?? null : locRel?.code ?? null;
      return {
        userId,
        email,
        displayName: (data.full_name as string) || email.split('@')[0],
        role: (data.role as UserRole) || 'admin',
        assignedLocationCode: locCode,
      };
    }
  } catch {
    // Fall back to user_metadata or email branch mapping
  }

  const metaBranch = (metadata?.branch_code as LocationCode | undefined) ?? undefined;
  const metaRole = (metadata?.role as UserRole | undefined) ?? undefined;
  if (metaBranch) {
    return {
      userId,
      email,
      displayName: (metadata?.full_name as string) || email.split('@')[0],
      role: metaRole || (metaBranch === 'GDN' ? 'godown_manager' : 'branch_manager'),
      assignedLocationCode: metaBranch,
    };
  }

  const inferred = inferBranchFromEmail(email);
  return {
    userId,
    email,
    displayName: inferred.displayName,
    role: inferred.role,
    assignedLocationCode: inferred.assignedLocationCode,
  };
}
