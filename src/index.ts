// Hybrid Crossword Generator
// Combines greedy scored placement with backtracking fallback
// MIT License

export type Orientation = "across" | "down" | "none";

export interface WordInput {
  answer: string;
  clue?: string;
}

export interface WordResult {
  answer: string;
  clue: string;
  startx?: number;
  starty?: number;
  orientation: Orientation;
  position?: number;
}

export interface LayoutOptions {
  maxAttempts?: number;
  timeoutMs?: number;
  weights?: [number, number, number, number];
  gridFactor?: number;
}

export interface LayoutResult {
  table: string[][];
  result: WordResult[];
  rows: number;
  cols: number;
  table_string: string;
  unplaced: number;
}

interface Placement {
  score: number;
  wordIndex: number;
  row: number;
  col: number;
  orientation: "across" | "down";
}

interface BacktrackPosition {
  row: number;
  col: number;
  orientation: "across" | "down";
  _savedCells?: { r: number; c: number; val: string }[];
}

type Grid = string[][];

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export function generateLayout(
  wordsInput: WordInput[],
  opts: LayoutOptions = {}
): LayoutResult {
  const {
    maxAttempts = 50,
    timeoutMs = 10000,
    weights = [0.7, 0.15, 0.1, 0.05],
    gridFactor = 3,
  } = opts;

  const wordsTemplate = wordsInput
    .filter((w) => w.answer && w.answer.length > 1)
    .map((w) => ({
      answer: w.answer.toUpperCase().trim(),
      clue: w.clue || "",
    }));

  if (wordsTemplate.length === 0) {
    return { table: [], result: [], rows: 0, cols: 0, table_string: "", unplaced: 0 };
  }

  let bestLayout: LayoutResult | null = null;
  let bestUnplaced = Infinity;
  const startTime = Date.now();

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (Date.now() - startTime > timeoutMs) break;

    const words: WordResult[] = wordsTemplate.map((w) => ({
      ...w,
      orientation: "none" as Orientation,
    }));

    if (attempt > 0) shuffle(words);

    const longestWord = Math.max(...words.map((w) => w.answer.length));
    const gridSize = longestWord * gridFactor;
    const table = initTable(gridSize, gridSize);

    greedyPlace(table, gridSize, gridSize, words, weights);

    const hasUnplaced = words.some((w) => w.orientation === "none");
    if (hasUnplaced) {
      backtrackPlace(table, gridSize, gridSize, words);
    }

    removeIsolatedWords(table, words);
    const layout = trimAndFinalize(table, words);

    const unplaced = layout.result.filter((w) => w.orientation === "none").length;

    if (unplaced < bestUnplaced) {
      bestUnplaced = unplaced;
      bestLayout = layout;
      if (unplaced === 0) break;
    }
  }

  bestLayout!.unplaced = bestUnplaced;
  bestLayout!.table_string = tableToString(bestLayout!.table);
  return bestLayout!;
}

// ---------------------------------------------------------------------------
// Greedy placement
// ---------------------------------------------------------------------------

function greedyPlace(
  table: Grid,
  rows: number,
  cols: number,
  words: WordResult[],
  weights: [number, number, number, number]
): void {
  let verticalCount = 0;
  let totalCount = 0;

  for (let round = 0; round < words.length; round++) {
    let best: Placement | null = null;

    for (let i = 0; i < words.length; i++) {
      if (words[i].startx != null) continue;

      const candidate = findBestPosition(
        table, rows, cols, words[i].answer, i, weights, verticalCount, totalCount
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

  for (const w of words) {
    if (w.startx == null) w.orientation = "none";
  }
}

function findBestPosition(
  table: Grid,
  rows: number,
  cols: number,
  word: string,
  wordIndex: number,
  weights: [number, number, number, number],
  verticalCount: number,
  totalCount: number
): Placement | null {
  let best: Placement | null = null;

  for (let orientation = 0; orientation <= 1; orientation++) {
    const isVertical = orientation === 1;
    const maxI = isVertical ? rows - word.length + 1 : rows;
    const maxJ = isVertical ? cols : cols - word.length + 1;

    for (let i = 0; i < maxI; i++) {
      for (let j = 0; j < maxJ; j++) {
        const score = evaluatePosition(
          table, rows, cols, word, i, j, isVertical, weights, verticalCount, totalCount
        );
        if (score !== null && (!best || score > best.score)) {
          best = {
            score,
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
  table: Grid,
  rows: number,
  cols: number,
  word: string,
  startRow: number,
  startCol: number,
  isVertical: boolean,
  weights: [number, number, number, number],
  verticalCount: number,
  totalCount: number
): number | null {
  let connections = 0;
  let atleastOneEmpty = false;
  let prevWasConnection = false;

  for (let k = 0; k < word.length; k++) {
    const r = isVertical ? startRow + k : startRow;
    const c = isVertical ? startCol : startCol + k;
    const char = word.charAt(k);
    const cell = table[r][c];

    if (cell !== "-" && cell !== char) return null;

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
      if (prevWasConnection) return null;
      prevWasConnection = true;
      connections++;
    }
  }

  if (!atleastOneEmpty) return null;

  // Bookend checks
  if (isVertical) {
    if (startRow - 1 >= 0 && table[startRow - 1][startCol] !== "-") return null;
    if (startRow + word.length < rows && table[startRow + word.length][startCol] !== "-")
      return null;
  } else {
    if (startCol - 1 >= 0 && table[startRow][startCol - 1] !== "-") return null;
    if (startCol + word.length < cols && table[startRow][startCol + word.length] !== "-")
      return null;
  }

  const midR = isVertical ? startRow + word.length / 2 : startRow;
  const midC = isVertical ? startCol : startCol + word.length / 2;

  const score1 = connections / (word.length / 2);
  const score2 =
    1 - (Math.abs(midR - rows / 2) + Math.abs(midC - cols / 2)) / (rows / 2 + cols / 2);
  const score3 =
    verticalCount > totalCount / 2
      ? isVertical ? 0 : 1
      : verticalCount < totalCount / 2
        ? isVertical ? 1 : 0
        : 0.5;
  const score4 = word.length / rows;

  return weightedAverage(weights, [score1, score2, score3, score4]);
}

// ---------------------------------------------------------------------------
// Backtracking pass
// ---------------------------------------------------------------------------

function backtrackPlace(table: Grid, rows: number, cols: number, words: WordResult[]): void {
  const unplacedIndices: number[] = [];
  for (let i = 0; i < words.length; i++) {
    if (words[i].orientation === "none") unplacedIndices.push(i);
  }

  backtrackRecursive(table, rows, cols, words, unplacedIndices, 0);
}

function backtrackRecursive(
  table: Grid,
  rows: number,
  cols: number,
  words: WordResult[],
  unplacedIndices: number[],
  depth: number
): boolean {
  if (depth >= unplacedIndices.length) return true;

  const wordIdx = unplacedIndices[depth];
  const word = words[wordIdx].answer;
  const positions = findAllValidPositions(table, rows, cols, word);
  shuffle(positions);

  for (const pos of positions) {
    applyPlacement(table, words, wordIdx, pos);

    if (backtrackRecursive(table, rows, cols, words, unplacedIndices, depth + 1)) {
      return true;
    }

    restoreRegion(table, pos);
    words[wordIdx].startx = undefined;
    words[wordIdx].starty = undefined;
    words[wordIdx].orientation = "none";
  }

  return false;
}

function findAllValidPositions(
  table: Grid,
  rows: number,
  cols: number,
  word: string
): BacktrackPosition[] {
  const positions: BacktrackPosition[] = [];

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

function isValidPlacement(
  table: Grid,
  rows: number,
  cols: number,
  word: string,
  startRow: number,
  startCol: number,
  isVertical: boolean
): boolean {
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
  if (!hasConnection) return false;

  if (isVertical) {
    if (startRow - 1 >= 0 && table[startRow - 1][startCol] !== "-") return false;
    if (startRow + word.length < rows && table[startRow + word.length][startCol] !== "-")
      return false;
  } else {
    if (startCol - 1 >= 0 && table[startRow][startCol - 1] !== "-") return false;
    if (startCol + word.length < cols && table[startRow][startCol + word.length] !== "-")
      return false;
  }

  return true;
}

// ---------------------------------------------------------------------------
// Grid state save/restore for backtracking
// ---------------------------------------------------------------------------

function applyPlacement(
  table: Grid,
  words: WordResult[],
  wordIdx: number,
  pos: BacktrackPosition
): void {
  const word = words[wordIdx].answer;
  const isVertical = pos.orientation === "down";
  const savedCells: { r: number; c: number; val: string }[] = [];

  for (let k = 0; k < word.length; k++) {
    const r = isVertical ? pos.row + k : pos.row;
    const c = isVertical ? pos.col : pos.col + k;
    savedCells.push({ r, c, val: table[r][c] });
    table[r][c] = word.charAt(k);
  }

  words[wordIdx].startx = pos.col + 1;
  words[wordIdx].starty = pos.row + 1;
  words[wordIdx].orientation = pos.orientation;
  pos._savedCells = savedCells;
}

function restoreRegion(table: Grid, pos: BacktrackPosition): void {
  if (pos._savedCells) {
    for (const cell of pos._savedCells) {
      table[cell.r][cell.c] = cell.val;
    }
  }
}

// ---------------------------------------------------------------------------
// Post-processing
// ---------------------------------------------------------------------------

function removeIsolatedWords(table: Grid, words: WordResult[]): void {
  const rows = table.length;
  const cols = table[0].length;
  const hitMap: (string | number)[][] = initTable(rows, cols);

  for (const word of words) {
    if (word.orientation === "none" || word.startx == null) continue;
    const isVertical = word.orientation === "down";
    const sr = word.starty! - 1;
    const sc = word.startx - 1;

    for (let k = 0; k < word.answer.length; k++) {
      const r = isVertical ? sr + k : sr;
      const c = isVertical ? sc : sc + k;
      if (hitMap[r][c] === "-") hitMap[r][c] = 1;
      else if (typeof hitMap[r][c] === "number") (hitMap[r][c] as number)++;
    }
  }

  for (const word of words) {
    if (word.orientation === "none" || word.startx == null) continue;
    const isVertical = word.orientation === "down";
    const sr = word.starty! - 1;
    const sc = word.startx - 1;
    let hasIntersection = false;

    for (let k = 0; k < word.answer.length; k++) {
      const r = isVertical ? sr + k : sr;
      const c = isVertical ? sc : sc + k;
      if ((hitMap[r][c] as number) > 1) {
        hasIntersection = true;
        break;
      }
    }

    if (!hasIntersection) {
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

function trimAndFinalize(
  table: Grid,
  words: WordResult[]
): LayoutResult {
  const rows = table.length;
  const cols = table[0].length;

  let left = cols;
  let top = rows;
  let right = -1;
  let bottom = -1;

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
    return { table: [], result: words, rows: 0, cols: 0, table_string: "", unplaced: 0 };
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
      w.starty! -= top;
    }
  }

  const positions: Record<string, number> = {};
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
    table_string: "",
    unplaced: 0,
  };
}

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

function initTable(rows: number, cols: number): string[][] {
  const table: string[][] = [];
  for (let i = 0; i < rows; i++) {
    table[i] = [];
    for (let j = 0; j < cols; j++) {
      table[i][j] = "-";
    }
  }
  return table;
}

function placeWord(table: Grid, words: WordResult[], placement: Placement): void {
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

function weightedAverage(weights: number[], values: number[]): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i++) {
    sum += weights[i] * values[i];
  }
  return Math.max(0, Math.min(1, sum));
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function tableToString(table: string[][]): string {
  return table.map((row) => row.join("")).join("\n");
}
