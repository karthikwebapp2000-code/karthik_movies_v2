export type MovieStatus = "now_showing" | "coming_soon";

export interface Movie {
  id: string;
  title: string;
  originalTitle?: string;
  description?: string;
  posterUrl?: string;
  backdropUrl?: string;
  languages: string[];
  genres: string[];
  durationMinutes?: number;
  certification?: string;
  releaseDate?: string;
  status: MovieStatus;
  isPublished: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Cinema {
  id: string;
  name: string;
  cityId: string;
  address: string;
  amenities: string[];
  isActive: boolean;
}

export interface Screen {
  id: string;
  cinemaId: string;
  name: string;
  format: string[];
  totalSeats: number;
  isActive: boolean;
}

export interface Showtime {
  id: string;
  movieId: string;
  cinemaId: string;
  screenId: string;
  startsAt: string;
  language: string;
  format: string;
  bookingProvider?: "KARTHIK" | "BOOKMYSHOW" | "TICKETNEW" | "PARTNER";
  externalBookingUrl?: string;
  isPublished: boolean;
}
