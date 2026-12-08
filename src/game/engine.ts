export const COLUMN_COUNT = 9;
export const MAX_ROW_COUNT = 14;

export const BUBBLE_COLORS = [
  '#164DE5', // Sapphire Blue (exact from screenshot)
  '#FFD500', // Sunshine Yellow (exact from screenshot)
  '#00C922', // Emerald Green (exact from screenshot)
  '#FF2E55', // Candy Red
  '#A33BFF', // Royal Purple
] as const;

export type BubbleColor = (typeof BUBBLE_COLORS)[number];
export type BubbleBoard = Array<Array<BubbleColor | null>>;
export type GridCell = { row: number; column: number };
export type Point = { x: number; y: number };
export type ShotTrace = { points: Point[]; landingCell: GridCell | null };
export type BoosterType = 'bomb' | 'laser' | 'rainbow' | 'fireball' | null;

export function createInitialBoard(level: number): BubbleBoard {
  const BLUE = '#164DE5' as const;
  const YELLOW = '#FFD500' as const;
  const GREEN = '#00C922' as const;

  // Level 1: exact artistic formation from the reference screenshot
  if (level === 1) {
    const board: BubbleBoard = Array.from({ length: MAX_ROW_COUNT }, () =>
      Array(COLUMN_COUNT).fill(null),
    );

    // Row 0
    board[0][2] = GREEN;
    board[0][3] = GREEN;
    board[0][5] = GREEN;
    board[0][6] = GREEN;

    // Row 1
    board[1][1] = BLUE;
    board[1][2] = GREEN;
    board[1][3] = GREEN;
    board[1][4] = YELLOW;
    board[1][5] = GREEN;
    board[1][6] = GREEN;
    board[1][7] = BLUE;

    // Row 2
    board[2][2] = BLUE;
    board[2][3] = YELLOW;
    board[2][4] = YELLOW;
    board[2][5] = BLUE;

    // Row 3
    board[3][1] = YELLOW;
    board[3][3] = YELLOW;
    board[3][4] = BLUE;
    board[3][6] = YELLOW;

    // Row 4
    board[4][0] = BLUE;
    board[4][1] = BLUE;
    board[4][2] = YELLOW;
    board[4][3] = BLUE;
    board[4][4] = YELLOW;
    board[4][5] = BLUE;
    board[4][6] = YELLOW;
    board[4][7] = BLUE;
    board[4][8] = BLUE;

    // Row 5
    board[5][0] = BLUE;
    board[5][2] = YELLOW;
    board[5][3] = BLUE;
    board[5][4] = YELLOW;
    board[5][5] = BLUE;
    board[5][7] = BLUE;

    // Left lower trail & right wing accents (exact from screenshot)
    board[6][0] = BLUE;
    board[6][1] = YELLOW;
    board[6][2] = BLUE;
    board[6][3] = BLUE;
    board[6][5] = GREEN;
    board[6][7] = BLUE;
    board[6][8] = GREEN;

    board[7][1] = YELLOW;
    board[7][2] = BLUE;
    board[7][8] = BLUE;

    board[8][1] = YELLOW;
    board[8][2] = BLUE;

    board[9][0] = YELLOW;
    board[9][1] = YELLOW;
    board[9][2] = BLUE;

    board[10][0] = YELLOW;
    board[10][1] = YELLOW;
    board[10][2] = BLUE;

    return board;
  }

  // Progressive difficulty scaling across all 50 levels
  // Color palette scaling:
  // Levels 1-5: 3 colors (Sapphire Blue, Sunshine Yellow, Emerald Green)
  // Levels 6-18: 4 colors (+ Candy Red)
  // Levels 19-50: 5 colors (+ Royal Purple)
  const colorCount = level <= 5 ? 3 : level <= 18 ? 4 : 5;
  const palette = BUBBLE_COLORS.slice(0, colorCount);

  // Maximum active rows (leaves plenty of aiming clear zone above launcher)
  const activeRows = Math.min(5 + Math.floor((level - 1) / 7), 9);

  // Archetype pattern selector (varied geometries every level)
  const patternId = (level - 2) % 8;
  const isMilestone = level % 10 === 0 || level === 25 || level === 50;

  const board: BubbleBoard = Array.from({ length: MAX_ROW_COUNT }, () =>
    Array(COLUMN_COUNT).fill(null),
  );

  for (let row = 0; row < activeRows; row++) {
    for (let column = 0; column < COLUMN_COUNT; column++) {
      const midCol = (COLUMN_COUNT - 1) / 2; // 4
      const distFromCenter = Math.abs(column - midCol);

      let includeCell = true;

      if (isMilestone) {
        // Milestone / Boss layout: Grand Fortress with central heart and side pillars
        if (row === 0) {
          includeCell = true; // solid ceiling
        } else if (row >= 1 && row <= 3) {
          includeCell = distFromCenter <= 3;
        } else if (row >= 4 && row <= 6) {
          // Hollow wings with dense core
          includeCell = distFromCenter <= 1 || distFromCenter === 3 || distFromCenter === 4;
        } else {
          // Pointed stalactite tips
          includeCell = distFromCenter === 0 || distFromCenter === 4;
        }
      } else {
        switch (patternId) {
          case 0:
            // Diamond Crown & Wings
            if (row === 0) includeCell = column !== 0 && column !== COLUMN_COUNT - 1;
            else if (row >= 1 && row <= 3) includeCell = distFromCenter !== 1;
            else if (row >= 4 && row <= 6) includeCell = distFromCenter <= 1 || distFromCenter === 3;
            else includeCell = distFromCenter === 0;
            break;

          case 1:
            // Triple Stalactite Pillars (invites precision bank shots)
            if (row === 0) includeCell = true;
            else if (row === 1) includeCell = column % 2 === 0;
            else if (row <= 4) includeCell = column === 1 || column === 2 || column === 4 || column === 6 || column === 7;
            else if (row <= 7) includeCell = column === 1 || column === 4 || column === 7;
            else includeCell = column === 4;
            break;

          case 2:
            // Hourglass & Funnel
            if (row === 0) includeCell = true;
            else if (row === 1) includeCell = distFromCenter <= 3;
            else if (row === 2) includeCell = distFromCenter <= 2;
            else if (row === 3) includeCell = distFromCenter <= 1; // narrow waist
            else if (row === 4) includeCell = distFromCenter <= 2;
            else if (row <= 6) includeCell = distFromCenter <= 3 && distFromCenter >= 1;
            else includeCell = distFromCenter === 2;
            break;

          case 3:
            // Inverted Chevron / V-Formation
            if (row === 0) includeCell = true;
            else if (row === 1) includeCell = distFromCenter >= 1;
            else if (row === 2) includeCell = distFromCenter >= 2 || distFromCenter === 0;
            else if (row <= 5) includeCell = distFromCenter === row - 1 || distFromCenter === row;
            else includeCell = distFromCenter === 3;
            break;

          case 4:
            // Diagonal Wave & Checker Ribbon
            if (row === 0) includeCell = true;
            else if (row <= 4) includeCell = (column + row) % 2 === 0 || distFromCenter <= 1;
            else if (row <= 6) includeCell = (column + row) % 2 === 1 && distFromCenter <= 3;
            else includeCell = column === 2 || column === 6;
            break;

          case 5:
            // Castle Battlements & Twin Turrets
            if (row === 0) includeCell = column % 2 === 0 || column === 1 || column === 7;
            else if (row <= 3) includeCell = column <= 2 || column >= 6 || (row === 1 && distFromCenter <= 1);
            else if (row <= 6) includeCell = column <= 1 || column >= 7 || (row === 4 && column === 4);
            else includeCell = column === 1 || column === 7;
            break;

          case 6:
            // Honeycomb Shield with Hollow Core
            if (row === 0) includeCell = true;
            else if (row === 1) includeCell = distFromCenter <= 3;
            else if (row >= 2 && row <= 4) includeCell = distFromCenter === 2 || distFromCenter === 3;
            else if (row <= 6) includeCell = distFromCenter <= 2;
            else includeCell = distFromCenter <= 1;
            break;

          case 7:
          default:
            // Spiraling Terrace
            if (row === 0) includeCell = true;
            else if (row <= 2) includeCell = (row % 2 === 0 ? column >= 2 : column <= 6);
            else if (row <= 5) includeCell = distFromCenter <= 2 && distFromCenter >= (row % 2);
            else if (row <= 7) includeCell = distFromCenter <= 1;
            else includeCell = column === 4;
            break;
        }
      }

      if (includeCell) {
        // Macro-cluster coloring: group adjacent cells into cohesive 2-4 bubble color blocks
        const blockX = Math.floor((column + (row % 2) * 0.5) / 1.8);
        const blockY = Math.floor(row / 1.6);
        const clusterIndex = Math.abs(
          Math.floor(
            Math.sin(blockX * 12.9898 + blockY * 78.233 + level * 19.317) * 43758.5453
          )
        ) % palette.length;

        board[row][column] = palette[clusterIndex];
      }
    }
  }

  // Ensure top row always has at least 5 anchor bubbles so the board never drops instantly
  const topCount = board[0].filter(Boolean).length;
  if (topCount < 5) {
    for (let c = 0; c < COLUMN_COUNT; c++) {
      if (!board[0][c] && (c % 2 === 0 || c === 1 || c === 7)) {
        board[0][c] = palette[(c + level) % palette.length];
      }
    }
  }

  // Clean up any stray disconnected bubbles that might float without top connection
  removeFloatingBubbles(board);

  return board;
}

export function createClassicBoard(rows: number = 5, colorCount: number = 5): BubbleBoard {
  const palette = BUBBLE_COLORS.slice(0, Math.min(colorCount, BUBBLE_COLORS.length));
  return Array.from({ length: MAX_ROW_COUNT }, (_, row) =>
    Array.from({ length: COLUMN_COUNT }, () => {
      if (row >= rows) return null;
      return palette[Math.floor(Math.random() * palette.length)];
    }),
  );
}

export function pushNewRow(
  board: BubbleBoard,
  availableColors: BubbleColor[],
): { board: BubbleBoard; pushedOffBoard: boolean } {
  const newBoard: BubbleBoard = Array.from({ length: MAX_ROW_COUNT }, () =>
    Array(COLUMN_COUNT).fill(null),
  );

  const palette = availableColors.length > 0 ? availableColors : BUBBLE_COLORS;
  newBoard[0] = Array.from({ length: COLUMN_COUNT }, () => {
    return palette[Math.floor(Math.random() * palette.length)];
  });

  let pushedOffBoard = false;

  for (let r = 0; r < MAX_ROW_COUNT - 1; r++) {
    for (let c = 0; c < COLUMN_COUNT; c++) {
      if (board[r][c] !== null) {
        newBoard[r + 1][c] = board[r][c];
      }
    }
  }

  for (let c = 0; c < COLUMN_COUNT; c++) {
    if (board[MAX_ROW_COUNT - 1][c] !== null) {
      pushedOffBoard = true;
    }
  }

  return { board: newBoard, pushedOffBoard };
}

export function gridSpacing(width: number): number {
  return width / (COLUMN_COUNT + 0.6);
}

export function bubbleDiameter(width: number): number {
  return gridSpacing(width) * 0.92;
}

export function cellCenter(cell: GridCell, width: number, diameter: number): Point {
  const spacing = gridSpacing(width);
  const rowOffset = cell.row % 2 === 0 ? 0 : 0.5;
  const startX = (width - ((COLUMN_COUNT - 1) + 0.5) * spacing) / 2 + spacing * 0.25;

  return {
    x: startX + (cell.column + rowOffset) * spacing,
    y: diameter * 0.58 + cell.row * spacing * 0.866,
  };
}

export function getNeighbors({ row, column }: GridCell): GridCell[] {
  const diagonalColumns = row % 2 === 0 ? [column - 1, column] : [column, column + 1];
  const neighbors: GridCell[] = [
    { row, column: column - 1 },
    { row, column: column + 1 },
    ...diagonalColumns.map((neighborColumn) => ({ row: row - 1, column: neighborColumn })),
    ...diagonalColumns.map((neighborColumn) => ({ row: row + 1, column: neighborColumn })),
  ];

  return neighbors.filter(
    (neighbor) =>
      neighbor.row >= 0 &&
      neighbor.row < MAX_ROW_COUNT &&
      neighbor.column >= 0 &&
      neighbor.column < COLUMN_COUNT,
  );
}

function findColorGroup(board: BubbleBoard, start: GridCell, color: BubbleColor): GridCell[] {
  const group: GridCell[] = [];
  const queue = [start];
  const visited = new Set<string>();

  while (queue.length > 0) {
    const cell = queue.pop()!;
    const key = `${cell.row}:${cell.column}`;

    if (visited.has(key) || board[cell.row][cell.column] !== color) continue;
    visited.add(key);
    group.push(cell);
    queue.push(...getNeighbors(cell));
  }

  return group;
}

export type PlacementResult = {
  board: BubbleBoard;
  popped: number;
  dropped: number;
  poppedCells: GridCell[];
  droppedBubbles: { cell: GridCell; color: BubbleColor }[];
};

function removeFloatingBubbles(board: BubbleBoard): {
  droppedCount: number;
  droppedBubbles: { cell: GridCell; color: BubbleColor }[];
} {
  const connected = new Set<string>();
  const queue: GridCell[] = board[0]
    .map((color, column) => (color ? { row: 0, column } : null))
    .filter((cell): cell is GridCell => cell !== null);

  while (queue.length > 0) {
    const cell = queue.pop()!;
    const key = `${cell.row}:${cell.column}`;

    if (connected.has(key) || !board[cell.row][cell.column]) continue;
    connected.add(key);
    queue.push(...getNeighbors(cell));
  }

  const droppedBubbles: { cell: GridCell; color: BubbleColor }[] = [];
  board.forEach((row, rowIndex) => {
    row.forEach((color, column) => {
      if (!color || connected.has(`${rowIndex}:${column}`)) return;
      droppedBubbles.push({ cell: { row: rowIndex, column }, color });
      board[rowIndex][column] = null;
    });
  });

  return { droppedCount: droppedBubbles.length, droppedBubbles };
}

export function resolvePlacement(
  source: BubbleBoard,
  cell: GridCell,
  color: BubbleColor,
): PlacementResult {
  const board = source.map((row) => [...row]);

  if (board[cell.row][cell.column]) {
    return { board, popped: 0, dropped: 0, poppedCells: [], droppedBubbles: [] };
  }

  board[cell.row][cell.column] = color;
  const group = findColorGroup(board, cell, color);

  if (group.length < 3) {
    return { board, popped: 0, dropped: 0, poppedCells: [], droppedBubbles: [] };
  }

  group.forEach(({ row, column }) => {
    board[row][column] = null;
  });

  const { droppedCount, droppedBubbles } = removeFloatingBubbles(board);
  return {
    board,
    popped: group.length,
    dropped: droppedCount,
    poppedCells: group,
    droppedBubbles,
  };
}

export function resolveBoosterPlacement(
  source: BubbleBoard,
  cell: GridCell,
  booster: BoosterType,
): PlacementResult {
  const board = source.map((row) => [...row]);

  if (booster === 'bomb') {
    const toRemove = new Set<string>();
    toRemove.add(`${cell.row}:${cell.column}`);
    getNeighbors(cell).forEach((n) => {
      toRemove.add(`${n.row}:${n.column}`);
      getNeighbors(n).forEach((n2) => toRemove.add(`${n2.row}:${n2.column}`));
    });

    const poppedCells: GridCell[] = [];
    toRemove.forEach((key) => {
      const [r, c] = key.split(':').map(Number);
      if (r >= 0 && r < MAX_ROW_COUNT && c >= 0 && c < COLUMN_COUNT && board[r][c]) {
        poppedCells.push({ row: r, column: c });
        board[r][c] = null;
      }
    });

    const { droppedCount, droppedBubbles } = removeFloatingBubbles(board);
    return { board, popped: poppedCells.length, dropped: droppedCount, poppedCells, droppedBubbles };
  }

  if (booster === 'laser' || booster === 'fireball') {
    const poppedCells: GridCell[] = [];
    for (let c = 0; c < COLUMN_COUNT; c++) {
      if (board[cell.row][c]) {
        poppedCells.push({ row: cell.row, column: c });
        board[cell.row][c] = null;
      }
    }
    const { droppedCount, droppedBubbles } = removeFloatingBubbles(board);
    return { board, popped: poppedCells.length, dropped: droppedCount, poppedCells, droppedBubbles };
  }

  if (booster === 'rainbow') {
    const neighbors = getNeighbors(cell);
    const targetNeighbor = neighbors.find((n) => board[n.row][n.column]);
    if (targetNeighbor) {
      const neighborColor = board[targetNeighbor.row][targetNeighbor.column]!;
      board[cell.row][cell.column] = neighborColor;
      const group = findColorGroup(board, cell, neighborColor);
      group.forEach(({ row, column }) => {
        board[row][column] = null;
      });
      const { droppedCount, droppedBubbles } = removeFloatingBubbles(board);
      return { board, popped: group.length, dropped: droppedCount, poppedCells: group, droppedBubbles };
    }
  }

  return { board, popped: 0, dropped: 0, poppedCells: [], droppedBubbles: [] };
}

export function countBubbles(board: BubbleBoard): number {
  return board.reduce((total, row) => total + row.filter(Boolean).length, 0);
}

export function getBoardColors(board: BubbleBoard): BubbleColor[] {
  const colors = new Set(board.flat().filter((color): color is BubbleColor => color !== null));
  return BUBBLE_COLORS.filter((color) => colors.has(color));
}

export function traceShot(
  board: BubbleBoard,
  width: number,
  height: number,
  direction: Point,
): ShotTrace {
  const diameter = bubbleDiameter(width);
  const radius = diameter / 2;
  const spacing = gridSpacing(width);
  const directionLength = Math.hypot(direction.x, direction.y) || 1;
  let velocityX = direction.x / directionLength;
  let velocityY = Math.min(direction.y / directionLength, -0.2);
  const normalizedLength = Math.hypot(velocityX, velocityY);
  velocityX /= normalizedLength;
  velocityY /= normalizedLength;

  let x = width / 2;
  let y = height - diameter * 0.7;
  let distanceSincePoint = 0;
  const points: Point[] = [{ x, y }];
  const step = Math.max(2, spacing / 12);
  const maxSteps = Math.ceil((height * 4) / step);

  for (let index = 0; index < maxSteps; index += 1) {
    x += velocityX * step;
    y += velocityY * step;
    distanceSincePoint += step;

    if (x < radius || x > width - radius) {
      x = Math.max(radius, Math.min(width - radius, x));
      velocityX *= -1;
    }

    if (distanceSincePoint >= spacing * 0.72) {
      points.push({ x, y });
      distanceSincePoint = 0;
    }

    if (y <= radius) {
      points.push({ x, y: radius });
      let closestCol = -1;
      let minDiff = Number.POSITIVE_INFINITY;
      for (let c = 0; c < COLUMN_COUNT; c++) {
        if (!board[0][c]) {
          const center = cellCenter({ row: 0, column: c }, width, diameter);
          const diff = Math.abs(center.x - x);
          if (diff < minDiff) {
            closestCol = c;
            minDiff = diff;
          }
        }
      }
      if (closestCol !== -1) {
        return { points, landingCell: { row: 0, column: closestCol } };
      }
      // If row 0 is full, find nearest open neighbor below top bubbles
      return {
        points,
        landingCell: nearestOpenNeighbor(
          board,
          Array.from({ length: COLUMN_COUNT }, (_, i) => ({ row: 0, column: i })),
          { x, y: radius },
          width,
          diameter,
        ),
      };
    }

    // Check collision with all bubbles on board. Rows whose centre is more
    // than one bubble diameter away vertically cannot collide this step
    // (a hit needs distance < 0.88 * diameter), so skip them outright.
    let hitBubble: GridCell | null = null;
    let minDistance = Number.POSITIVE_INFINITY;
    const hitBubbles: GridCell[] = [];

    for (let row = 0; row < MAX_ROW_COUNT; row += 1) {
      const rowY = diameter * 0.58 + row * spacing * 0.866;
      if (Math.abs(rowY - y) > diameter) continue;
      for (let column = 0; column < COLUMN_COUNT; column += 1) {
        if (!board[row][column]) continue;
        const center = cellCenter({ row, column }, width, diameter);
        const dist = Math.hypot(center.x - x, center.y - y);

        // Precision sphere collision: 0.88 * diameter allows clean pass-through for 1-bubble gaps
        // while solidly stopping on touching bubbles (distance <= 0.58 * diameter)
        if (dist < diameter * 0.88) {
          hitBubbles.push({ row, column });
          if (dist < minDistance) {
            hitBubble = { row, column };
            minDistance = dist;
          }
        }
      }
    }

    if (hitBubble) {
      points.push({ x, y });
      return {
        points,
        landingCell: nearestOpenNeighbor(board, hitBubbles, { x, y }, width, diameter),
      };
    }
  }

  points.push({ x, y });
  return { points, landingCell: nearestOpenCell(board, { x, y }, width, diameter) };
}

export function nearestOpenNeighbor(
  board: BubbleBoard,
  hitCell: GridCell | GridCell[],
  point: Point,
  width: number,
  diameter: number,
): GridCell | null {
  const cells = Array.isArray(hitCell) ? hitCell : [hitCell];
  const candidateMap = new Map<string, GridCell>();

  for (const c of cells) {
    const emptyNeighbors = getNeighbors(c).filter((n) => !board[n.row][n.column]);
    for (const empty of emptyNeighbors) {
      candidateMap.set(`${empty.row}:${empty.column}`, empty);
    }
  }

  const emptyCandidates = Array.from(candidateMap.values());
  if (emptyCandidates.length > 0) {
    let closest = emptyCandidates[0];
    let minDistance = Number.POSITIVE_INFINITY;
    for (const cell of emptyCandidates) {
      const center = cellCenter(cell, width, diameter);
      const dist = (center.x - point.x) ** 2 + (center.y - point.y) ** 2;
      if (dist < minDistance) {
        closest = cell;
        minDistance = dist;
      }
    }
    return closest;
  }

  // Fallback if all adjacent cells are filled
  return nearestOpenCell(board, point, width, diameter);
}

function nearestOpenCell(
  board: BubbleBoard,
  point: Point,
  width: number,
  diameter: number,
): GridCell | null {
  let closest: GridCell | null = null;
  let closestDistance = Number.POSITIVE_INFINITY;

  for (let row = 0; row < MAX_ROW_COUNT; row += 1) {
    for (let column = 0; column < COLUMN_COUNT; column += 1) {
      if (board[row][column]) continue;
      const cell = { row, column };
      const attached = getNeighbors(cell).some(({ row: neighborRow, column: neighborColumn }) =>
        board[neighborRow][neighborColumn],
      );
      if (row !== 0 && !attached) continue;

      const center = cellCenter(cell, width, diameter);
      const distance = (center.x - point.x) ** 2 + (center.y - point.y) ** 2;

      if (distance < closestDistance) {
        closest = cell;
        closestDistance = distance;
      }
    }
  }

  return closest;
}

export function hasReachedDangerLine(
  board: BubbleBoard,
  width: number,
  height: number,
  diameter: number,
): boolean {
  // Only trigger loss if bubbles completely overflow to the absolute bottom
  const overflowLimit = height - diameter * 1.3;
  const spacing = width > 0 ? gridSpacing(width) : diameter / 0.92;

  return board.some((row, rowIndex) => {
    const rowY = diameter * 0.58 + rowIndex * spacing * 0.866;
    return rowY >= overflowLimit && row.some((color) => color !== null);
  });
}

export type ChallengeType = {
  id: string;
  title: string;
  subtitle: string;
  difficulty: 'Hard' | 'Complicated' | 'Extreme';
  shots: number;
  timeLimit?: number; // seconds
  rewardCoins: number;
  rewardBooster: 'bomb' | 'laser' | 'rainbow';
  icon: string;
};

export const CHALLENGES_LIST: ChallengeType[] = [
  {
    id: 'ch_stalactite',
    title: 'Stalactite Maze',
    subtitle: 'Bank-shots through narrow needle corridors!',
    difficulty: 'Hard',
    shots: 18,
    rewardCoins: 350,
    rewardBooster: 'bomb',
    icon: '🗡️',
  },
  {
    id: 'ch_fortress',
    title: 'Iron Fortress',
    subtitle: 'Triple-layer shield guarding the master crystal.',
    difficulty: 'Complicated',
    shots: 22,
    rewardCoins: 500,
    rewardBooster: 'laser',
    icon: '🏰',
  },
  {
    id: 'ch_color_chaos',
    title: 'Color Chaos',
    subtitle: '5-color intertwined honeycomb with strict shot economy.',
    difficulty: 'Extreme',
    shots: 16,
    rewardCoins: 750,
    rewardBooster: 'rainbow',
    icon: '🌪️',
  },
  {
    id: 'ch_speed_rush',
    title: 'Time Rush',
    subtitle: 'Race the clock! 50 seconds to clear the core.',
    difficulty: 'Complicated',
    shots: 26,
    timeLimit: 50,
    rewardCoins: 600,
    rewardBooster: 'bomb',
    icon: '⏱️',
  },
];

export function createChallengeBoard(challengeId: string): BubbleBoard {
  const board: BubbleBoard = Array.from({ length: MAX_ROW_COUNT }, () =>
    Array(COLUMN_COUNT).fill(null),
  );

  const [BLUE, YELLOW, GREEN, RED, PURPLE] = BUBBLE_COLORS;

  if (challengeId === 'ch_stalactite') {
    // 3 long needles with single-gap bank lanes
    for (let c = 0; c < COLUMN_COUNT; c++) board[0][c] = BLUE;
    for (let r = 1; r <= 8; r++) {
      board[r][1] = r % 2 === 0 ? GREEN : YELLOW;
      board[r][4] = r % 2 === 0 ? RED : PURPLE;
      board[r][7] = r % 2 === 0 ? YELLOW : GREEN;
    }
    board[5][2] = BLUE;
    board[5][6] = BLUE;
  } else if (challengeId === 'ch_fortress') {
    // Grand fortress with outer ring of red & central diamond of yellow/purple
    for (let c = 0; c < COLUMN_COUNT; c++) board[0][c] = RED;
    for (let c = 1; c < COLUMN_COUNT - 1; c++) board[1][c] = RED;
    for (let r = 2; r <= 6; r++) {
      board[r][0] = RED;
      board[r][1] = RED;
      board[r][7] = RED;
      board[r][8] = RED;
    }
    board[2][4] = YELLOW;
    board[3][3] = PURPLE;
    board[3][4] = PURPLE;
    board[3][5] = PURPLE;
    board[4][2] = GREEN;
    board[4][3] = YELLOW;
    board[4][4] = YELLOW;
    board[4][5] = YELLOW;
    board[4][6] = GREEN;
    board[5][3] = BLUE;
    board[5][4] = BLUE;
    board[5][5] = BLUE;
    board[6][4] = PURPLE;
  } else if (challengeId === 'ch_color_chaos') {
    // Intricate 5-color spiral
    for (let r = 0; r <= 7; r++) {
      for (let c = 0; c < COLUMN_COUNT; c++) {
        if ((r + c) % 3 !== 0) {
          const colorIdx = (r * 2 + c) % 5;
          board[r][c] = BUBBLE_COLORS[colorIdx];
        }
      }
    }
  } else {
    // Time Rush: Dense 6-row honeycomb needing rapid matching
    for (let r = 0; r <= 5; r++) {
      for (let c = 0; c < COLUMN_COUNT; c++) {
        if (r === 0 || (r + c) % 2 === 0 || c % 3 === 0) {
          const colorIdx = (Math.floor(r / 2) + Math.floor(c / 2)) % 4;
          board[r][c] = BUBBLE_COLORS[colorIdx];
        }
      }
    }
  }

  return board;
}