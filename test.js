const { generateLayout } = require("./crossword-generator");
const clg = require("crossword-layout-generator");

// Test cases — including tricky ones where one algorithm typically fails

const testCases = [
  {
    name: "Basic (easy overlap)",
    words: [
      { answer: "HELLO", clue: "Greeting" },
      { answer: "WORLD", clue: "Planet" },
      { answer: "HOWDY", clue: "Casual greeting" },
      { answer: "LOVER", clue: "Romantic" },
      { answer: "DWELL", clue: "Reside" },
    ],
  },
  {
    name: "Hard (few shared letters)",
    words: [
      { answer: "JAZZ", clue: "Music genre" },
      { answer: "FUZZY", clue: "Not clear" },
      { answer: "BUZZING", clue: "Sound" },
      { answer: "PIZZA", clue: "Italian food" },
      { answer: "QUIZ", clue: "Test" },
      { answer: "ZIGZAG", clue: "Pattern" },
    ],
  },
  {
    name: "Mixed lengths",
    words: [
      { answer: "EXTRAORDINARY", clue: "Remarkable" },
      { answer: "CAT", clue: "Pet" },
      { answer: "INTERNATIONAL", clue: "Global" },
      { answer: "DO", clue: "Perform" },
      { answer: "RHINOCEROS", clue: "Large animal" },
      { answer: "ELEPHANT", clue: "Big animal" },
      { answer: "ANT", clue: "Small insect" },
    ],
  },
  {
    name: "Many words stress test",
    words: [
      { answer: "APPLE" }, { answer: "BANANA" }, { answer: "CHERRY" },
      { answer: "DATE" }, { answer: "ELDERBERRY" }, { answer: "FIG" },
      { answer: "GRAPE" }, { answer: "HONEYDEW" }, { answer: "KIWI" },
      { answer: "LEMON" }, { answer: "MANGO" }, { answer: "NECTARINE" },
      { answer: "ORANGE" }, { answer: "PAPAYA" }, { answer: "RASPBERRY" },
    ],
  },
];

console.log("=".repeat(70));
console.log("CROSSWORD GENERATOR COMPARISON");
console.log("=".repeat(70));

for (const tc of testCases) {
  console.log(`\n${"─".repeat(70)}`);
  console.log(`TEST: ${tc.name} (${tc.words.length} words)`);
  console.log(`${"─".repeat(70)}`);

  // --- Original crossword-layout-generator ---
  const clgWords = tc.words.map((w) => ({ ...w }));
  const t0 = performance.now();
  const clgResult = clg.generateLayout(clgWords);
  const clgTime = (performance.now() - t0).toFixed(1);
  const clgPlaced = clgResult.result.filter((w) => w.orientation !== "none").length;
  const clgUnplaced = clgResult.result.length - clgPlaced;

  console.log(`\n  crossword-layout-generator:`);
  console.log(`    Placed: ${clgPlaced}/${clgResult.result.length} | Unplaced: ${clgUnplaced} | Time: ${clgTime}ms`);
  console.log(`    Grid: ${clgResult.rows}x${clgResult.cols}`);

  // --- Hybrid generator ---
  const hybridWords = tc.words.map((w) => ({ ...w }));
  const t1 = performance.now();
  const hybridResult = generateLayout(hybridWords, { maxAttempts: 50, timeoutMs: 5000 });
  const hybridTime = (performance.now() - t1).toFixed(1);
  const hybridPlaced = hybridResult.result.filter((w) => w.orientation !== "none").length;
  const hybridUnplaced = hybridResult.result.length - hybridPlaced;

  console.log(`\n  hybrid generator:`);
  console.log(`    Placed: ${hybridPlaced}/${hybridResult.result.length} | Unplaced: ${hybridUnplaced} | Time: ${hybridTime}ms`);
  console.log(`    Grid: ${hybridResult.rows}x${hybridResult.cols}`);

  // Show the hybrid grid
  if (hybridResult.table.length > 0) {
    console.log(`\n  Layout:`);
    for (const row of hybridResult.table) {
      console.log(`    ${row.map((c) => (c === "-" ? "·" : c)).join(" ")}`);
    }
  }

  // Winner
  if (hybridUnplaced < clgUnplaced) {
    console.log(`\n  ✓ Hybrid placed ${clgUnplaced - hybridUnplaced} more word(s)`);
  } else if (hybridUnplaced === clgUnplaced && hybridUnplaced === 0) {
    console.log(`\n  ✓ Both placed all words`);
  } else if (hybridUnplaced === clgUnplaced) {
    console.log(`\n  = Tie (both left ${hybridUnplaced} unplaced)`);
  } else {
    console.log(`\n  ✗ Original was better by ${hybridUnplaced - clgUnplaced} word(s)`);
  }
}

console.log(`\n${"=".repeat(70)}`);
console.log("DONE");
console.log("=".repeat(70));
