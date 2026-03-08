import { describe, it, expect } from "vitest";
import { generateLayout, type WordInput, type LayoutResult } from "./index";

function placed(result: LayoutResult) {
  return result.result.filter((w) => w.orientation !== "none");
}

function unplaced(result: LayoutResult) {
  return result.result.filter((w) => w.orientation === "none");
}

describe("generateLayout", () => {
  it("returns empty result for empty input", () => {
    const result = generateLayout([]);
    expect(result.rows).toBe(0);
    expect(result.cols).toBe(0);
    expect(result.result).toHaveLength(0);
    expect(result.unplaced).toBe(0);
  });

  it("filters out single-character words", () => {
    const result = generateLayout([
      { answer: "A" },
      { answer: "HELLO" },
      { answer: "WORLD" },
    ]);
    expect(result.result).toHaveLength(2);
  });

  it("places two intersecting words", () => {
    const result = generateLayout([
      { answer: "HELLO" },
      { answer: "WORLD" },
    ]);
    expect(placed(result)).toHaveLength(2);
    expect(result.unplaced).toBe(0);
    expect(result.rows).toBeGreaterThan(0);
    expect(result.cols).toBeGreaterThan(0);
  });

  it("places all words in a simple set", () => {
    const result = generateLayout([
      { answer: "HELLO", clue: "Greeting" },
      { answer: "WORLD", clue: "Planet" },
      { answer: "HOWDY", clue: "Casual greeting" },
      { answer: "LOVER", clue: "Romantic" },
      { answer: "DWELL", clue: "Reside" },
    ]);
    expect(placed(result)).toHaveLength(5);
    expect(result.unplaced).toBe(0);
  });

  it("handles words with few shared letters", () => {
    const result = generateLayout([
      { answer: "JAZZ" },
      { answer: "FUZZY" },
      { answer: "BUZZING" },
      { answer: "PIZZA" },
      { answer: "QUIZ" },
      { answer: "ZIGZAG" },
    ]);
    // At least 5 out of 6 should be placed (these are hard Z-words)
    expect(placed(result).length).toBeGreaterThanOrEqual(5);
  });

  it("places 15 words", () => {
    const words: WordInput[] = [
      "APPLE", "BANANA", "CHERRY", "DATE", "ELDERBERRY",
      "FIG", "GRAPE", "HONEYDEW", "KIWI", "LEMON",
      "MANGO", "NECTARINE", "ORANGE", "PAPAYA", "RASPBERRY",
    ].map((w) => ({ answer: w }));

    const result = generateLayout(words);
    expect(placed(result)).toHaveLength(15);
    expect(result.unplaced).toBe(0);
  });

  it("uppercases all answers", () => {
    const result = generateLayout([
      { answer: "hello" },
      { answer: "world" },
    ]);
    for (const w of result.result) {
      expect(w.answer).toBe(w.answer.toUpperCase());
    }
  });

  it("assigns position numbers to placed words", () => {
    const result = generateLayout([
      { answer: "HELLO" },
      { answer: "WORLD" },
    ]);
    for (const w of placed(result)) {
      expect(w.position).toBeDefined();
      expect(w.position).toBeGreaterThan(0);
    }
  });

  it("assigns startx, starty, and orientation to placed words", () => {
    const result = generateLayout([
      { answer: "HELLO" },
      { answer: "WORLD" },
    ]);
    for (const w of placed(result)) {
      expect(w.startx).toBeDefined();
      expect(w.starty).toBeDefined();
      expect(["across", "down"]).toContain(w.orientation);
    }
  });

  it("produces a valid grid where letters match word positions", () => {
    const result = generateLayout([
      { answer: "EXTRAORDINARY" },
      { answer: "INTERNATIONAL" },
      { answer: "RHINOCEROS" },
      { answer: "ELEPHANT" },
      { answer: "CAT" },
      { answer: "ANT" },
    ]);

    for (const w of placed(result)) {
      const isDown = w.orientation === "down";
      for (let k = 0; k < w.answer.length; k++) {
        const r = (w.starty! - 1) + (isDown ? k : 0);
        const c = (w.startx! - 1) + (isDown ? 0 : k);
        expect(result.table[r][c]).toBe(w.answer[k]);
      }
    }
  });

  it("generates a table_string", () => {
    const result = generateLayout([
      { answer: "HELLO" },
      { answer: "WORLD" },
    ]);
    expect(result.table_string).toBeTruthy();
    expect(typeof result.table_string).toBe("string");
  });

  it("respects maxAttempts option", () => {
    const result = generateLayout(
      [{ answer: "HELLO" }, { answer: "WORLD" }],
      { maxAttempts: 1 }
    );
    // Should still produce a result with just 1 attempt
    expect(result.result).toHaveLength(2);
  });

  it("respects timeoutMs option", () => {
    const start = Date.now();
    generateLayout(
      [{ answer: "HELLO" }, { answer: "WORLD" }],
      { timeoutMs: 100, maxAttempts: 100000 }
    );
    const elapsed = Date.now() - start;
    // Should not run much longer than the timeout
    expect(elapsed).toBeLessThan(500);
  });

  it("does not create words that abut end-to-end", () => {
    const result = generateLayout([
      { answer: "HELLO" },
      { answer: "WORLD" },
      { answer: "ORANGE" },
      { answer: "ELEPHANT" },
    ]);

    // For each placed word, check that the cell before and after is empty
    for (const w of placed(result)) {
      const isDown = w.orientation === "down";
      const sr = w.starty! - 1;
      const sc = w.startx! - 1;

      // Cell before
      const br = sr - (isDown ? 1 : 0);
      const bc = sc - (isDown ? 0 : 1);
      if (br >= 0 && bc >= 0) {
        expect(result.table[br][bc]).toBe("-");
      }

      // Cell after
      const ar = sr + (isDown ? w.answer.length : 0);
      const ac = sc + (isDown ? 0 : w.answer.length);
      if (ar < result.rows && ac < result.cols) {
        expect(result.table[ar][ac]).toBe("-");
      }
    }
  });
});
