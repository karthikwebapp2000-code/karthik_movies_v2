import { collection, getDocs, orderBy, query, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import type { Cinema, Movie, Showtime } from "../types/catalog";

export async function getPublishedMovies(): Promise<Movie[]> {
  if (!db) return [];
  const q = query(collection(db, "movies"), where("isPublished", "==", true), orderBy("title"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as Movie);
}

export async function getActiveCinemas(cityId: string): Promise<Cinema[]> {
  if (!db) return [];
  const q = query(
    collection(db, "cinemas"),
    where("cityId", "==", cityId),
    where("isActive", "==", true),
    orderBy("name"),
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as Cinema);
}

export async function getPublishedShowtimes(movieId: string): Promise<Showtime[]> {
  if (!db) return [];
  const q = query(
    collection(db, "showtimes"),
    where("movieId", "==", movieId),
    where("isPublished", "==", true),
    orderBy("startsAt"),
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as Showtime);
}
