import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithRedirect,
  signOut,
} from "firebase/auth";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { User } from "firebase/auth";
import { auth, db, isFirebaseConfigured } from "../lib/firebase";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  authReady: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

async function saveUserProfile(user: User) {
  if (!db) return;
  await setDoc(doc(db, "users", user.uid), {
    uid: user.uid,
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    photoURL: user.photoURL ?? null,
    updatedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
  }, { merge: true });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      setAuthReady(true);
      return;
    }
    return onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      // Firebase has resolved the initial persisted session. Do not make auth-gated
      // requests wait on the unrelated Firestore profile write below.
      setAuthReady(true);
      setLoading(false);
      if (nextUser) {
        try {
          await saveUserProfile(nextUser);
        } catch (error) {
          console.error("Could not update user profile:", error);
        }
      }
    });
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    loading,
    authReady,
    configured: isFirebaseConfigured,
    signIn: async (email, password) => {
      if (!auth) throw new Error("Firebase is not configured. Add your VITE_FIREBASE values.");
      await signInWithEmailAndPassword(auth, email.trim(), password);
    },
    register: async (email, password) => {
      if (!auth) throw new Error("Firebase is not configured. Add your VITE_FIREBASE values.");
      const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await saveUserProfile(result.user);
    },
    signInWithGoogle: async () => {
      if (!auth) throw new Error("Firebase is not configured. Add your VITE_FIREBASE values.");
      await signInWithRedirect(auth, new GoogleAuthProvider());
    },
    signOutUser: async () => {
      if (!auth) return;
      await signOut(auth);
    },
  }), [user, loading, authReady]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
