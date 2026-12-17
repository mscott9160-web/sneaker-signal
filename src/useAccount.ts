import type { User } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { getCurrentUser, supabase } from "./supabase-client";

/** The signed-in visitor. `checking` is true until the first answer, so pages do not flash. */
export function useAccount() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(Boolean(supabase));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void getCurrentUser().then((result) => {
      if (!active) return;
      setError(result.error);
      setUser(result.user);
      setChecking(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      // Token refreshes return the same person; keep the object so nothing reloads.
      if (active)
        setUser((current) =>
          current?.id === session?.user?.id ? current : (session?.user ?? null),
        );
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  return { user, checking, error };
}
