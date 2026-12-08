import { describe, expect, it } from "vitest";
import { sampleMovies } from "../../src/data/movies";

describe("stage 1 sample catalogue", () => {
  it("contains only explicitly classified sample movie content", () => {
    expect(sampleMovies.length).toBeGreaterThan(0);
    expect(sampleMovies.every((movie) => movie.id && movie.title && movie.language)).toBe(true);
  });
});