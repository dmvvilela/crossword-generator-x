const { generateLayout } = require("./dist/index.js");
const clg = require("crossword-layout-generator");
const { generateCrossword } = require("crossword-generator");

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
console.log("CROSSWORD GENERATOR COMPARISON (3-way)");
console.log("=".repeat(70));

for (const tc of testCases) {
  console.log(`\n${"─".repeat(70)}`);
  console.log(`TEST: ${tc.name} (${tc.words.length} words)`);
  console.log(`${"─".repeat(70)}`);

  // --- crossword-layout-generator (greedy scored) ---
  const clgWords = tc.words.map((w) => ({ ...w }));
  const t0 = performance.now();
  const clgResult = clg.generateLayout(clgWords);
  const clgTime = (performance.now() - t0).toFixed(1);
  const clgPlaced = clgResult.result.filter((w) => w.orientation !== "none").length;

  console.log(`\n  crossword-layout-generator (greedy scored):`);
  console.log(`    Placed: ${clgPlaced}/${clgResult.result.length} | Time: ${clgTime}ms | Grid: ${clgResult.rows}x${clgResult.cols}`);

  // --- crossword-generator (monte carlo) ---
  const cgWords = tc.words.map((w) => w.answer);
  const t1 = performance.now();
  let cgPlaced = 0;
  let cgTotal = tc.words.length;
  let cgTime = "0";
  let cgGrid = "?x?";
  try {
    const cgResult = generateCrossword(cgWords, { maxAttempts: 1000 });
    cgTime = (performance.now() - t1).toFixed(1);
    cgPlaced = cgResult.placedWords ? cgResult.placedWords.length : 0;
    cgGrid = `${cgResult.grid?.length || "?"}x${cgResult.grid?.[0]?.length || "?"}`;
  } catch (e) {
    cgTime = (performance.now() - t1).toFixed(1);
    cgPlaced = 0;
  }

  console.log(`\n  crossword-generator (monte carlo 1000x):`);
  console.log(`    Placed: ${cgPlaced}/${cgTotal} | Time: ${cgTime}ms | Grid: ${cgGrid}`);

  // --- Our hybrid ---
  const hybridWords = tc.words.map((w) => ({ ...w }));
  const t2 = performance.now();
  const hybridResult = generateLayout(hybridWords, { maxAttempts: 50, timeoutMs: 5000 });
  const hybridTime = (performance.now() - t2).toFixed(1);
  const hybridPlaced = hybridResult.result.filter((w) => w.orientation !== "none").length;

  console.log(`\n  hybrid (greedy + backtracking, 50x):`);
  console.log(`    Placed: ${hybridPlaced}/${hybridResult.result.length} | Time: ${hybridTime}ms | Grid: ${hybridResult.rows}x${hybridResult.cols}`);

  // Show the hybrid grid
  if (hybridResult.table.length > 0) {
    console.log(`\n  Layout:`);
    for (const row of hybridResult.table) {
      console.log(`    ${row.map((c) => (c === "-" ? "·" : c)).join(" ")}`);
    }
  }

  // Determine winner
  const scores = [
    { name: "crossword-layout-generator", placed: clgPlaced },
    { name: "crossword-generator", placed: cgPlaced },
    { name: "hybrid", placed: hybridPlaced },
  ].sort((a, b) => b.placed - a.placed);

  if (scores[0].placed === scores[1].placed && scores[1].placed === scores[2].placed) {
    console.log(`\n  = All three placed ${scores[0].placed} words`);
  } else {
    console.log(`\n  Winner: ${scores[0].name} (${scores[0].placed}/${tc.words.length})`);
  }
}

console.log(`\n${"=".repeat(70)}`);
console.log("DONE");
console.log("=".repeat(70));
