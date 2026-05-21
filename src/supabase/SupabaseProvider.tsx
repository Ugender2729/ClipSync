import {
  PropsWithChildren,
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./client";

type SupabaseContextValue = {
  session: Session | null;
  loading: boolean;
  /** True when anonymous sign-in was attempted but disabled in Supabase */
  anonymousDisabled: boolean;
};

const SupabaseContext = createContext<SupabaseContextValue | undefined>(
  undefined,
);

export function SupabaseProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [anonymousDisabled, setAnonymousDisabled] = useState(false);
  const anonymousAttempted = useRef(false);

  useEffect(() => {
    const init = async () => {
      const {
        data: { session: initialSession },
      } = await supabase.auth.getSession();
      setSession(initialSession);
      setLoading(false);
    };

    init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (loading || session || anonymousAttempted.current) return;
    anonymousAttempted.current = true;

    const ensureAnon = async () => {
      try {
        const { error } = await supabase.auth.signInAnonymously();
        if (error) {
          if (
            error.message?.toLowerCase().includes("anonymous") &&
            error.message?.toLowerCase().includes("disabled")
          ) {
            setAnonymousDisabled(true);
          }
        }
      } catch {
        setAnonymousDisabled(true);
      }
    };
    void ensureAnon();
  }, [loading, session]);

  return (
    <SupabaseContext.Provider
      value={{ session, loading, anonymousDisabled }}
    >
      {children}
    </SupabaseContext.Provider>
  );
}

export function useSupabaseSession() {
  const ctx = useContext(SupabaseContext);
  if (!ctx) throw new Error("useSupabaseSession must be used within provider");
  return ctx;
}

