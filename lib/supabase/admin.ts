import "server-only";

import { createClient } from "@supabase/supabase-js";

/**
 * Creates a privileged Supabase client for internal
 * server-side operations.
 *
 * Never expose this client to the browser.
 */
export function createAdminClient() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();

  const supabaseSecretKey =
    process.env.SUPABASE_SECRET_KEY?.trim();

  if (!supabaseUrl) {
    throw new Error("SUPABASE_URL_NOT_CONFIGURED");
  }

  if (!supabaseSecretKey) {
    throw new Error("SUPABASE_SECRET_KEY_NOT_CONFIGURED");
  }

  if (
    supabaseSecretKey.startsWith("sb_publishable_") ||
    supabaseSecretKey ===
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()
  ) {
    throw new Error("INVALID_SUPABASE_ADMIN_KEY");
  }

  return createClient(
    supabaseUrl,
    supabaseSecretKey,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    }
  );
}