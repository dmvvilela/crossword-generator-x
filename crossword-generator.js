// Hybrid Crossword Generator
// Combines greedy scored placement with backtracking fallback
// MIT License

/**
 * Generate a crossword layout from a list of words.
 *
 * @param {Array<{answer: string, clue?: string}>} wordsInput
 * @param {object} [opts]
 * @param {number} [opts.maxAttempts=50]       - retry attempts with shuffled order
 * @param {number} [opts.timeoutMs=10000]      - max time before returning best result
 * @param {number[]} [opts.weights]            - [connections, centrality, balance, length]
 * @param {number} [opts.gridFactor=3]         - grid size = longestWord * factor
 * @returns {{table: string[][], result: Array, rows: number, cols: number, table_string: string, unplaced: number}}
 */
function generateLayout(wordsInput, opts = {}) {
  const {
    maxAttempts = 50,
    timeoutMs = 10000,
    weights = [0.7, 0.15, 0.1, 0.05],
    gridFactor = 3,
  } = opts;

  // Normalize input
  const wordsTemplate = wordsInput
    .filter((w) => w.answer && w.answer.length > 1)
    .map((w) => ({
      answer: w.answer.toUpperCase().trim(),
      clue: w.clue || "",
    }));

  if (wordsTemplate.length === 0) {
    return {
      table: [],
      result: [],
      rows: 0,
      cols: 0,
      table_string: "",
      unplaced: 0,
    };
  }

  let bestLayout = null;
  let bestUnplaced = Infinity;
  const startTime = Date.now();

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (Date.now() - startTime > timeoutMs) break;

    // Deep copy so each attempt starts fresh
    const words = wordsTemplate.map((w) => ({ ...w }));

    // Shuffle word order for variety across attempts (attempt 0 = original order)
    if (attempt > 0) shuffle(words);

    const longestWord = Math.max(...words.map((w) => w.answer.length));
    const gridSize = longestWord * gridFactor;
    const table = initTable(gridSize, gridSize);

    // Phase 1: Greedy scored placement
    greedyPlace(table, gridSize, gridSize, words, weights);

    // Phase 2: Backtracking pass for any unplaced words
    const unplacedWords = words.filter((w) => w.orientation === "none");
    if (unplacedWords.length > 0) {
      backtrackPlace(table, gridSize, gridSize, words);
    }

    // Clean up
    removeIsolatedWords(table, words);
    const layout = trimAndFinalize(table, words);

    const unplaced = layout.result.filter(
      (w) => w.orientation === "none"
    ).length;

    if (unplaced < bestUnplaced) {
      bestUnplaced = unplaced;
      bestLayout = layout;
      if (unplaced === 0) break; // Perfect — all words placed
    }
  }

  bestLayout.unplaced = bestUnplaced;
  bestLayout.table_string = tableToString(bestLayout.table);
  return bestLayout;
}

// ---------------------------------------------------------------------------
// Greedy placement (from crossword-layout-generator approach)
// ---------------------------------------------------------------------------

function greedyPlace(table, rows, cols, words, weights) {
  let verticalCount = 0;
  let totalCount = 0;

  for (let round = 0; round < words.length; round++) {
    let best = null;

    for (let i = 0; i < words.length; i++) {
      if (words[i].startx != null) continue; // already placed

      const candidate = findBestPosition(
        table,
        rows,
        cols,
        words[i].answer,
        i,
        weights,
        verticalCount,
        totalCount
      );

      if (candidate && (!best || candidate.score > best.score)) {
        best = candidate;
      }
    }

    if (!best) break;

    placeWord(table, words, best);
    if (best.orientation === "down") verticalCount++;
    totalCount++;
  }

  // Mark remaining as unplaced
  for (const w of words) {
    if (w.startx == null) w.orientation = "none";
  }
}

function findBestPosition(
  table,
  rows,
  cols,
  word,
  wordIndex,
  weights,
  verticalCount,
  totalCount
) {
  let best = null;

  // Try both orientations
  for (let orientation = 0; orientation <= 1; orientation++) {
    const isVertical = orientation === 1;
    const maxI = isVertical ? rows - word.length + 1 : rows;
    const maxJ = isVertical ? cols : cols - word.length + 1;

    for (let i = 0; i < maxI; i++) {
      for (let j = 0; j < maxJ; j++) {
        const result = evaluatePosition(
          table,
          rows,
          cols,
          word,
          i,
          j,
          isVertical,
          weights,
          verticalCount,
          totalCount
        );
        if (result && (!best || result.score > best.score)) {
          best = {
            score: result.score,
            wordIndex,
            row: i,
            col: j,
            orientation: isVertical ? "down" : "across",
          };
        }
      }
    }
  }

  return best;
}

function evaluatePosition(
  table,
  rows,
  cols,
  word,
  startRow,
  startCol,
  isVertical,
  weights,
  verticalCount,
  totalCount
) {
  let connections = 0;
  let atleastOneEmpty = false;
  let prevWasConnection = false;

  for (let k = 0; k < word.length; k++) {
    const r = isVertical ? startRow + k : startRow;
    const c = isVertical ? startCol : startCol + k;
    const char = word.charAt(k);
    const cell = table[r][c];

    // Character conflict
    if (cell !== "-" && cell !== char) return null;

    // Adjacency conflict (no parallel neighbors for empty cells)
    if (cell === "-") {
      if (!isVertical) {
        if (r + 1 < rows && table[r + 1][c] !== "-") return null;
        if (r - 1 >= 0 && table[r - 1][c] !== "-") return null;
      } else {
        if (c + 1 < cols && table[r][c + 1] !== "-") return null;
        if (c - 1 >= 0 && table[r][c - 1] !== "-") return null;
      }
      prevWasConnection = false;
      atleastOneEmpty = true;
    } else {
      // Cell matches — it's a connection
      if (prevWasConnection) return null; // No two consecutive shared cells
      prevWasConnection = true;
      connections++;
    }
  }

  if (!atleastOneEmpty) return null;

  // Bookend checks: cells immediately before/after the word must be empty
  if (isVertical) {
    if (startRow - 1 >= 0 && table[startRow - 1][startCol] !== "-") return null;
    if (
      startRow + word.length < rows &&
      table[startRow + word.length][startCol] !== "-"
    )
      return null;
  } else {
    if (startCol - 1 >= 0 && table[startRow][startCol - 1] !== "-") return null;
    if (
      startCol + word.length < cols &&
      table[startRow][startCol + word.length] !== "-"
    )
      return null;
  }

  // Compute score
  const midR = isVertical ? startRow + word.length / 2 : startRow;
  const midC = isVertical ? startCol : startCol + word.length / 2;

  const score1 = connections / (word.length / 2); // connections
  const score2 =
    1 -
    (Math.abs(midR - rows / 2) + Math.abs(midC - cols / 2)) /
      (rows / 2 + cols / 2); // centrality
  const score3 =
    verticalCount > totalCount / 2
      ? isVertical
        ? 0
        : 1
      : verticalCount < totalCount / 2
        ? isVertical
          ? 1
          : 0
        : 0.5; // balance
  const score4 = word.length / rows; // word length bonus

  const score = weightedAverage(weights, [score1, score2, score3, score4]);
  return { score };
}

// ---------------------------------------------------------------------------
// Backtracking pass (from cwg approach) — tries to place remaining words
// ---------------------------------------------------------------------------

function backtrackPlace(table, rows, cols, words) {
  const unplacedIndices = [];
  for (let i = 0; i < words.length; i++) {
    if (words[i].orientation === "none") unplacedIndices.push(i);
  }

  // Build letter map from currently placed words
  backtrackRecursive(table, rows, cols, words, unplacedIndices, 0);
}

function backtrackRecursive(table, rows, cols, words, unplacedIndices, depth) {
  if (depth >= unplacedIndices.length) return true;

  const wordIdx = unplacedIndices[depth];
  const word = words[wordIdx].answer;
  const positions = findAllValidPositions(table, rows, cols, word);
  shuffle(positions);

  for (const pos of positions) {
    // Place
    applyPlacement(table, words, wordIdx, pos);

    // Recurse
    if (backtrackRecursive(table, rows, cols, words, unplacedIndices, depth + 1)) {
      return true;
    }

    // Undo
    restoreRegion(table, pos);
    words[wordIdx].startx = undefined;
    words[wordIdx].starty = undefined;
    words[wordIdx].orientation = "none";
  }

  return false;
}

function findAllValidPositions(table, rows, cols, word) {
  const positions = [];

  for (let orientation = 0; orientation <= 1; orientation++) {
    const isVertical = orientation === 1;
    const maxI = isVertical ? rows - word.length + 1 : rows;
    const maxJ = isVertical ? cols : cols - word.length + 1;

    for (let i = 0; i < maxI; i++) {
      for (let j = 0; j < maxJ; j++) {
        if (isValidPlacement(table, rows, cols, word, i, j, isVertical)) {
          positions.push({
            row: i,
            col: j,
            orientation: isVertical ? "down" : "across",
          });
        }
      }
    }
  }

  return positions;
}

function isValidPlacement(table, rows, cols, word, startRow, startCol, isVertical) {
  let atleastOneEmpty = false;
  let prevWasConnection = false;
  let hasConnection = false;

  for (let k = 0; k < word.length; k++) {
    const r = isVertical ? startRow + k : startRow;
    const c = isVertical ? startCol : startCol + k;
    const char = word.charAt(k);
    const cell = table[r][c];

    if (cell !== "-" && cell !== char) return false;

    if (cell === "-") {
      if (!isVertical) {
        if (r + 1 < rows && table[r + 1][c] !== "-") return false;
        if (r - 1 >= 0 && table[r - 1][c] !== "-") return false;
      } else {
        if (c + 1 < cols && table[r][c + 1] !== "-") return false;
        if (c - 1 >= 0 && table[r][c - 1] !== "-") return false;
      }
      prevWasConnection = false;
      atleastOneEmpty = true;
    } else {
      if (prevWasConnection) return false;
      prevWasConnection = true;
      hasConnection = true;
    }
  }

  if (!atleastOneEmpty) return false;

  // During backtracking, we require at least one connection to existing words
  if (!hasConnection) return false;

  // Bookend checks
  if (isVertical) {
    if (startRow - 1 >= 0 && table[startRow - 1][startCol] !== "-") return false;
    if (
      startRow + word.length < rows &&
      table[startRow + word.length][startCol] !== "-"
    )
      return false;
  } else {
    if (startCol - 1 >= 0 && table[startRow][startCol - 1] !== "-") return false;
    if (
      startCol + word.length < cols &&
      table[startRow][startCol + word.length] !== "-"
    )
      return false;
  }

  return true;
}

// ---------------------------------------------------------------------------
// Grid state save/restore for backtracking
// ---------------------------------------------------------------------------

function applyPlacement(table, words, wordIdx, pos) {
  const word = words[wordIdx].answer;
  const isVertical = pos.orientation === "down";
  const savedCells = [];

  for (let k = 0; k < word.length; k++) {
    const r = isVertical ? pos.row + k : pos.row;
    const c = isVertical ? pos.col : pos.col + k;
    savedCells.push({ r, c, val: table[r][c] });
    table[r][c] = word.charAt(k);
  }

  words[wordIdx].startx = pos.col + 1;
  words[wordIdx].starty = pos.row + 1;
  words[wordIdx].orientation = pos.orientation;

  // Stash saved cells on the pos object for restoring
  pos._savedCells = savedCells;
}

function restoreRegion(table, pos) {
  if (pos._savedCells) {
    for (const cell of pos._savedCells) {
      table[cell.r][cell.c] = cell.val;
    }
  }
}

// ---------------------------------------------------------------------------
// Post-processing
// ---------------------------------------------------------------------------

function removeIsolatedWords(table, words) {
  const rows = table.length;
  const cols = table[0].length;

  // Count intersections per word
  const hitMap = initTable(rows, cols);

  for (const word of words) {
    if (word.orientation === "none" || word.startx == null) continue;
    const isVertical = word.orientation === "down";
    const sr = word.starty - 1;
    const sc = word.startx - 1;

    for (let k = 0; k < word.answer.length; k++) {
      const r = isVertical ? sr + k : sr;
      const c = isVertical ? sc : sc + k;
      if (hitMap[r][c] === "-") hitMap[r][c] = 1;
      else if (typeof hitMap[r][c] === "number") hitMap[r][c]++;
    }
  }

  for (const word of words) {
    if (word.orientation === "none" || word.startx == null) continue;
    const isVertical = word.orientation === "down";
    const sr = word.starty - 1;
    const sc = word.startx - 1;
    let hasIntersection = false;

    for (let k = 0; k < word.answer.length; k++) {
      const r = isVertical ? sr + k : sr;
      const c = isVertical ? sc : sc + k;
      if (hitMap[r][c] > 1) {
        hasIntersection = true;
        break;
      }
    }

    if (!hasIntersection) {
      // Remove from table
      for (let k = 0; k < word.answer.length; k++) {
        const r = isVertical ? sr + k : sr;
        const c = isVertical ? sc : sc + k;
        table[r][c] = "-";
      }
      delete word.startx;
      delete word.starty;
      word.orientation = "none";
    }
  }
}

function trimAndFinalize(table, words) {
  const rows = table.length;
  const cols = table[0].length;

  let left = cols,
    top = rows,
    right = -1,
    bottom = -1;

  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      if (table[i][j] !== "-") {
        if (j < left) left = j;
        if (j > right) right = j;
        if (i < top) top = i;
        if (i > bottom) bottom = i;
      }
    }
  }

  if (right === -1) {
    return { table: [], result: words, rows: 0, cols: 0 };
  }

  const trimmedRows = bottom - top + 1;
  const trimmedCols = right - left + 1;
  const trimmed = initTable(trimmedRows, trimmedCols);

  for (let i = top; i <= bottom; i++) {
    for (let j = left; j <= right; j++) {
      trimmed[i - top][j - left] = table[i][j];
    }
  }

  for (const w of words) {
    if (w.startx != null) {
      w.startx -= left;
      w.starty -= top;
    }
  }

  // Assign position numbers
  const positions = {};
  for (const w of words) {
    if (w.orientation !== "none" && w.startx != null) {
      const key = w.starty + "," + w.startx;
      if (key in positions) {
        w.position = positions[key];
      } else {
        positions[key] = Object.keys(positions).length + 1;
        w.position = positions[key];
      }
    }
  }

  return {
    table: trimmed,
    result: words,
    rows: trimmedRows,
    cols: trimmedCols,
  };
}

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

function initTable(rows, cols) {
  const table = [];
  for (let i = 0; i < rows; i++) {
    table[i] = [];
    for (let j = 0; j < cols; j++) {
      table[i][j] = "-";
    }
  }
  return table;
}

function placeWord(table, words, placement) {
  const word = words[placement.wordIndex].answer;
  const isVertical = placement.orientation === "down";

  for (let k = 0; k < word.length; k++) {
    const r = isVertical ? placement.row + k : placement.row;
    const c = isVertical ? placement.col : placement.col + k;
    table[r][c] = word.charAt(k);
  }

  words[placement.wordIndex].startx = placement.col + 1;
  words[placement.wordIndex].starty = placement.row + 1;
  words[placement.wordIndex].orientation = placement.orientation;
}

function weightedAverage(weights, values) {
  let sum = 0;
  for (let i = 0; i < weights.length; i++) {
    sum += weights[i] * values[i];
  }
  return Math.max(0, Math.min(1, sum));
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function tableToString(table) {
  return table.map((row) => row.join("")).join("\n");
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

if (typeof module !== "undefined") {
  module.exports = { generateLayout };
}
