import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
function createBrowserClient(url: string, key: string) {
  return createClient(url, key, {
    auth: { storage: window.sessionStorage, detectSessionInUrl: false },
  });
}

let client: ReturnType<typeof createBrowserClient> | undefined;

export function browserClient() {
  if (!url || !key) return null;
  if (typeof window === "undefined") return null;
  return client ??= createBrowserClient(url, key);
}
