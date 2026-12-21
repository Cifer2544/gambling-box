// 奖池金额（单位：分），共 26 个，严格升序
export const PRIZES: readonly number[] = [
  1, // 0.01
  100, // 1
  500, // 5
  1000, // 10
  2500, // 25
  5000, // 50
  7500, // 75
  10000, // 100
  20000, // 200
  30000, // 300
  40000, // 400
  50000, // 500
  75000, // 750
  100000, // 1000
  500000, // 5000
  1000000, // 10000
  2500000, // 25000
  5000000, // 50000
  7500000, // 75000
  10000000, // 100000
  20000000, // 200000
  30000000, // 300000
  40000000, // 400000
  50000000, // 500000
  75000000, // 750000
  100000000, // 1000000
];

export const ROUND_OPEN_COUNTS: readonly number[] = [8, 6, 4, 3, 2, 2];

export interface RoundRatio {
  numerator: number;
  denominator: number;
  label: string;
}

export const ROUND_OFFER_RATIOS: readonly RoundRatio[] = [
  { numerator: 20, denominator: 100, label: '20%' },
  { numerator: 32, denominator: 100, label: '32%' },
  { numerator: 44, denominator: 100, label: '44%' },
  { numerator: 56, denominator: 100, label: '56%' },
  { numerator: 68, denominator: 100, label: '68%' },
  { numerator: 80, denominator: 100, label: '80%' },
];

export const BOX_COUNT = 25;
export const GRID_SIZE = 5;
export const TOTAL_ROUNDS = ROUND_OPEN_COUNTS.length;
export const PRIZE_BOARD_ROWS = PRIZES.length / 2; // 13
export const PRIZE_BOARD_COLUMNS = 2;
/** 高额箱金额阈值（单位：分），即 10 万元。 */
export const HIGH_VALUE_THRESHOLD_CENTS = 10_000_000;
