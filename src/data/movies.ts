export type Movie = {
  id: string;
  title: string;
  language: string;
  genre: string;
  status: "Now showing" | "Coming soon";
  accent: string;
  posterLabel: string;
};

// Design-stage sample content only. Replace with verified/licensed provider data in Stage 2+.
export const sampleMovies: Movie[] = [
  { id: "m1", title: "The Last Horizon", language: "Tamil", genre: "Action · Drama", status: "Now showing", accent: "ember", posterLabel: "THE LAST\nHORIZON" },
  { id: "m2", title: "Neon City", language: "Telugu", genre: "Sci-fi · Thriller", status: "Now showing", accent: "violet", posterLabel: "NEON\nCITY" },
  { id: "m3", title: "Blue Monsoon", language: "Malayalam", genre: "Drama", status: "Coming soon", accent: "blue", posterLabel: "BLUE\nMONSOON" },
  { id: "m4", title: "The Silent Code", language: "Hindi", genre: "Mystery · Thriller", status: "Coming soon", accent: "gold", posterLabel: "THE SILENT\nCODE" }
];