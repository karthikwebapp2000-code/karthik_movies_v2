import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { db } from "./firebase";

export interface UserProfileData {
  displayName?: string;
  phone?: string;
  preferredCity?: string;
  preferredLanguage?: string;
}

export async function getUserProfile(uid: string): Promise<UserProfileData | null> {
  if (!db) return null;
  const snap = await getDoc(doc(db, "users", uid));
  return snap.exists() ? (snap.data() as UserProfileData) : null;
}

export async function updateUserProfile(uid: string, data: UserProfileData): Promise<void> {
  if (!db) throw new Error("Firestore is not configured.");
  await setDoc(
    doc(db, "users", uid),
    { ...data, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function toggleSavedMovie(uid: string, movieId: string, title: string, save: boolean) {
  if (!db) throw new Error("Firestore is not configured.");
  const ref = doc(db, "users", uid, "savedMovies", movieId);
  if (save) {
    await setDoc(ref, { movieId, title, savedAt: serverTimestamp() });
  } else {
    await deleteDoc(ref);
  }
}

export async function listSavedMovies(uid: string) {
  if (!db) return [];
  const snap = await getDocs(collection(db, "users", uid, "savedMovies"));
  return snap.docs.map((d) => d.data() as { movieId: string; title: string });
}

export async function listUserBookings(uid: string) {
  if (!db) return [];
  const snap = await getDocs(collection(db, "users", uid, "bookings"));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
}
