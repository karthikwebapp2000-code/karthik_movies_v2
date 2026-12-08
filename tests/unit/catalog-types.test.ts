import { describe, expect, it } from "vitest";
import type { Movie, Showtime } from "../../src/types/catalog";

describe("catalog data contracts", () => {
  it("supports published movie records with multiple Indian languages", () => {
    const movie: Movie = {
      id: "movie-demo",
      title: "Demo Film",
      languages: ["Tamil", "Telugu"],
      genres: ["Drama"],
      status: "now_showing",
      isPublished: true,
    };
    expect(movie.languages).toContain("Tamil");
    expect(movie.isPublished).toBe(true);
  });

  it("models showtimes without assuming a third-party booking provider", () => {
    const showtime: Showtime = {
      id: "show-demo",
      movieId: "movie-demo",
      cinemaId: "cinema-demo",
      screenId: "screen-demo",
      startsAt: "2026-12-08T18:30:00+05:30",
      language: "Tamil",
      format: "2D",
      isPublished: false,
    };
    expect(showtime.isPublished).toBe(false);
    expect(showtime.bookingProvider).toBeUndefined();
  });
});
