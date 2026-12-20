"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import * as auth from "@/lib/auth";
import { AuthError, type PasswordResetRequest, type SignUpOutcome } from "@/lib/auth";
import { UNAUTHORIZED_EVENT } from "@/lib/api";
import { isConfigComplete } from "@/lib/env";

export interface AuthUser {
  email: string;
  sub: string;
}

export type AuthStatus = "loading" | "unconfigured" | "signedOut" | "signedIn";

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string): Promise<SignUpOutcome>;
  confirmSignUp(email: string, code: string): Promise<void>;
  resendCode(email: string): Promise<void>;
  requestPasswordReset(email: string): Promise<PasswordResetRequest>;
  confirmPasswordReset(email: string, code: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  requireToken(): Promise<string>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (value === null) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return value;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Lazy initializers read build-time env, so server prerender and browser hydration agree.
  const [status, setStatus] = useState<AuthStatus>(() => (isConfigComplete() ? "loading" : "unconfigured"));
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    if (!isConfigComplete()) {
      return;
    }
    let active = true;
    auth.getCurrentSession().then(
      (session) => {
        if (!active) {
          return;
        }
        if (session === null) {
          setStatus("signedOut");
          return;
        }
        setUser({ email: session.email, sub: session.sub });
        setStatus("signedIn");
      },
      () => {
        // An unreadable session or a failed SDK load behaves like being signed out; the next
        // explicit sign-in retries and surfaces the real error.
        if (active) {
          setStatus("signedOut");
        }
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const requireToken = useCallback(async (): Promise<string> => {
    const session = await auth.getCurrentSession();
    if (session === null) {
      setUser(null);
      setStatus("signedOut");
      throw new AuthError("SIGNED_OUT", "Your session has expired. Sign in again to continue.");
    }
    return session.idToken;
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<void> => {
    const session = await auth.signIn(email.trim(), password);
    setUser({ email: session.email, sub: session.sub });
    setStatus("signedIn");
  }, []);

  const signUp = useCallback((email: string, password: string): Promise<SignUpOutcome> => {
    return auth.signUp(email.trim(), password);
  }, []);

  const confirmSignUp = useCallback((email: string, code: string): Promise<void> => {
    return auth.confirmSignUp(email.trim(), code.trim());
  }, []);

  const resendCode = useCallback((email: string): Promise<void> => {
    return auth.resendConfirmationCode(email.trim());
  }, []);

  const requestPasswordReset = useCallback((email: string): Promise<PasswordResetRequest> => {
    return auth.requestPasswordReset(email.trim());
  }, []);

  const confirmPasswordReset = useCallback(
    (email: string, code: string, password: string): Promise<void> => {
      return auth.confirmPasswordReset(email.trim(), code.trim(), password);
    },
    [],
  );

  const signOut = useCallback(async (): Promise<void> => {
    setUser(null);
    setStatus("signedOut");
    try {
      await auth.signOut();
    } catch {
      // Clearing SDK storage is best effort; the UI is already signed out and in-memory keys are dropped.
    }
  }, []);

  useEffect(() => {
    function handleUnauthorized() {
      void signOut();
    }
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [signOut]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      signIn,
      signUp,
      confirmSignUp,
      resendCode,
      requestPasswordReset,
      confirmPasswordReset,
      signOut,
      requireToken,
    }),
    [
      status,
      user,
      signIn,
      signUp,
      confirmSignUp,
      resendCode,
      requestPasswordReset,
      confirmPasswordReset,
      signOut,
      requireToken,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
