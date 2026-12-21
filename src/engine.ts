import {
  BOX_COUNT,
  GRID_SIZE,
  PRIZES,
  PRIZE_BOARD_COLUMNS,
  PRIZE_BOARD_ROWS,
  ROUND_OFFER_RATIOS,
  ROUND_OPEN_COUNTS,
  TOTAL_ROUNDS,
  type RoundRatio,
} from './config';

export type GameState = 'SELECT_BOX' | 'OPENING' | 'GAME_OVER';

export const ActionStatus = {
  OK: 'ok',
  INVALID: 'invalid',
  CONFIRMATION_REQUIRED: 'confirmation_required',
  FINAL_DECISION_REQUIRED: 'final_decision_required',
} as const;

export type ActionStatus = (typeof ActionStatus)[keyof typeof ActionStatus];

export interface RoundEndOffer {
  roundNumber: number;
  ratio: RoundRatio;
  offer: number;
}

export interface Settlement {
  dealt: boolean;
  dealRound: number | null;
  /** 获得金额（分） */
  winnings: number;
  /** 玩家箱真实金额（分） */
  playerBoxAmount: number;
  /** 盈亏对比（分） */
  profitLoss: number;
  highestOffer: number | null;
  roundEndOffers: RoundEndOffer[];
}

export interface ActionResult {
  ok: boolean;
  status: ActionStatus;
  error: string | null;
  /** 开箱类操作成功时开出的金额（分） */
  openedAmount: number | null;
  settlement: Settlement | null;
}

export interface BoxView {
  boxId: number;
  row: number;
  column: number;
  opened: boolean;
  /** 已开箱金额（分），未开为 null */
  amount: number | null;
}

export interface PrizeBoardItem {
  /** 金额（分） */
  amount: number;
  label: string;
  row: number;
  column: number;
  opened: boolean;
  isPlayer: boolean;
  taken: boolean;
}

export interface GameSnapshot {
  state: GameState;
  roundNumber: number | null;
  totalRounds: number;
  openedThisRound: number;
  roundTarget: number | null;
  /** 本轮目标已开满，等待玩家选择接受报价或进入下一轮 */
  roundComplete: boolean;
  remainingOnField: number;
  remainingTotal: number;
  /** 当前期望（整数，单位：元） */
  expectation: number | null;
  offerRatio: RoundRatio | null;
  /** 当前报价（整数，单位：元） */
  offer: number | null;
  canAcceptOffer: boolean;
  finalDecisionAvailable: boolean;
  highestOffer: number | null;
  roundEndOffers: RoundEndOffer[];
  boxes: BoxView[];
  prizeBoard: PrizeBoardItem[];
  settlement: Settlement | null;
}

export interface GameEngineOptions {
  seed?: number;
  rng?: () => number;
}

interface OfferRecord {
  source: string;
  roundNumber: number;
  ratio: RoundRatio;
  offer: number;
}

/** 四舍五入取整（半数向上），仅接受整数分子/分母。 */
export function roundHalfUpFraction(numerator: number, denominator: number): number {
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator)) {
    throw new Error('roundHalfUpFraction 仅接受整数');
  }
  if (denominator <= 0) {
    throw new Error('denominator 必须为正整数');
  }
  if (numerator >= 0) {
    return Math.floor((2 * numerator + denominator) / (2 * denominator));
  }
  return -Math.floor((2 * -numerator + denominator) / (2 * denominator));
}

/** 整数千分位格式化。 */
export function formatInteger(value: number): string {
  const sign = value < 0 ? '-' : '';
  const digits = Math.abs(Math.trunc(value)).toString();
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 金额文本：仅 0.01 带小数，其余为带千分位的整数（入参单位为分）。 */
export function formatAmount(cents: number): string {
  if (cents % 100 === 0) {
    return formatInteger(cents / 100);
  }
  return (cents / 100).toFixed(2);
}

/** 报价比例文本，如 20%。 */
export function formatRatio(ratio: RoundRatio): string {
  return ratio.label;
}

/** mulberry32：轻量确定性伪随机数生成器，仅用于可复现布局。 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function okResult(extra: Partial<ActionResult> = {}): ActionResult {
  return {
    ok: true,
    status: ActionStatus.OK,
    error: null,
    openedAmount: null,
    settlement: null,
    ...extra,
  };
}

function invalidResult(
  error: string,
  status: ActionStatus = ActionStatus.INVALID,
): ActionResult {
  return {
    ok: false,
    status,
    error,
    openedAmount: null,
    settlement: null,
  };
}

export class GameEngine {
  static readonly STATE_SELECT: GameState = 'SELECT_BOX';
  static readonly STATE_OPENING: GameState = 'OPENING';
  static readonly STATE_OVER: GameState = 'GAME_OVER';

  private readonly _rng: () => number;
  private _state: GameState = 'SELECT_BOX';
  private _selectedBoxId: number | null = null;
  private _playerAmount: number | null = null;
  private _boxValues = new Map<number, number>();
  private _opened = new Map<number, number>();
  private _roundIndex = 0;
  private _openedThisRound = 0;
  private _roundComplete = false;
  private _offerRecords: OfferRecord[] = [];
  private _roundEndOffers: RoundEndOffer[] = [];
  private _highestOffer: number | null = null;
  private _settlement: Settlement | null = null;

  constructor(options: GameEngineOptions = {}) {
    if (options.rng) {
      this._rng = options.rng;
    } else if (options.seed !== undefined) {
      this._rng = createSeededRng(options.seed);
    } else {
      this._rng = Math.random;
    }
    this.reset();
  }

  get state(): GameState {
    return this._state;
  }

  get selectedBoxId(): number | null {
    return this._selectedBoxId;
  }

  get roundNumber(): number | null {
    return this._state === 'SELECT_BOX' ? null : this._roundIndex + 1;
  }

  get roundTarget(): number | null {
    return this._state === 'SELECT_BOX' ? null : ROUND_OPEN_COUNTS[this._roundIndex];
  }

  get openedThisRound(): number {
    return this._openedThisRound;
  }

  get roundComplete(): boolean {
    return this._roundComplete;
  }

  get offerRatio(): RoundRatio | null {
    return this._state === 'SELECT_BOX' ? null : ROUND_OFFER_RATIOS[this._roundIndex];
  }

  get highestOffer(): number | null {
    return this._highestOffer;
  }

  get roundEndOffers(): RoundEndOffer[] {
    return [...this._roundEndOffers];
  }

  get settlement(): Settlement | null {
    return this._settlement;
  }

  /** 玩家箱真实金额只在结算后揭示（分）。 */
  get playerBoxAmount(): number | null {
    return this._state === 'GAME_OVER' ? this._playerAmount : null;
  }

  get finalDecisionAvailable(): boolean {
    return (
      this._state === 'OPENING' &&
      this._roundIndex === TOTAL_ROUNDS - 1 &&
      this._openedThisRound >= 1 &&
      this.remainingFieldCount() === 1
    );
  }

  newGame(): GameSnapshot {
    this.reset();
    return this.snapshot();
  }

  selectPlayerBox(boxId: unknown): ActionResult {
    if (this._state !== 'SELECT_BOX') {
      return invalidResult('当前不在选箱阶段，不能选择玩家箱');
    }
    if (!this.isValidBoxId(boxId)) {
      return invalidResult(`箱子编号无效，请输入 1~${BOX_COUNT} 的整数`);
    }

    const prizes = [...PRIZES];
    const pick = Math.floor(this._rng() * prizes.length);
    this._playerAmount = prizes.splice(pick, 1)[0];
    for (let i = prizes.length - 1; i > 0; i--) {
      const j = Math.floor(this._rng() * (i + 1));
      [prizes[i], prizes[j]] = [prizes[j], prizes[i]];
    }
    this._boxValues = new Map();
    for (let id = 1; id <= BOX_COUNT; id++) {
      this._boxValues.set(id, prizes[id - 1]);
    }
    this._opened = new Map();
    this._roundIndex = 0;
    this._openedThisRound = 0;
    this._roundComplete = false;
    this._offerRecords = [];
    this._roundEndOffers = [];
    this._highestOffer = null;
    this._settlement = null;
    this._selectedBoxId = boxId as number;
    this._state = 'OPENING';
    return okResult();
  }

  canAcceptOffer(): boolean {
    return this._state === 'OPENING' && this._openedThisRound >= 1;
  }

  currentExpectation(): number | null {
    if (this._state !== 'OPENING') {
      return null;
    }
    const { sum, count } = this.remainingSummary();
    return roundHalfUpFraction(sum, count * 100);
  }

  currentOffer(): number | null {
    if (this._state !== 'OPENING') {
      return null;
    }
    const { sum, count } = this.remainingSummary();
    const ratio = ROUND_OFFER_RATIOS[this._roundIndex];
    return roundHalfUpFraction(sum * ratio.numerator, count * 100 * ratio.denominator);
  }

  openBox(boxId: unknown): ActionResult {
    if (this._state !== 'OPENING') {
      return invalidResult('当前不在开箱阶段，不能打开箱子');
    }
    if (!this.isValidBoxId(boxId)) {
      return invalidResult(`箱子编号无效，请输入 1~${BOX_COUNT} 的整数`);
    }
    if (this._opened.has(boxId)) {
      return invalidResult(`箱子 ${boxId} 已经打开过了`);
    }
    if (this.finalDecisionAvailable) {
      return invalidResult(
        '第 6 轮只剩最后 1 个场上箱子，请选择接受报价或确认开箱',
        ActionStatus.FINAL_DECISION_REQUIRED,
      );
    }
    if (this._roundComplete) {
      return invalidResult('本轮已开满目标箱子，请接受报价或进入下一轮');
    }

    const value = this._boxValues.get(boxId)!;
    this._opened.set(boxId, value);
    this._openedThisRound += 1;

    const roundIndex = this._roundIndex;
    const roundNumber = roundIndex + 1;
    const ratio = ROUND_OFFER_RATIOS[roundIndex];
    const offer = this.currentOffer()!;
    this.recordOffer('open', roundNumber, ratio, offer);

    const target = ROUND_OPEN_COUNTS[roundIndex];
    if (roundIndex < TOTAL_ROUNDS - 1 && this._openedThisRound >= target) {
      this._roundComplete = true;
      this._roundEndOffers.push({ roundNumber, ratio, offer });
    }

    return okResult({ openedAmount: value });
  }

  /** 本轮开满后由玩家决定继续时才进入下一轮并切换报价比例。 */
  continueToNextRound(): ActionResult {
    if (this._state !== 'OPENING') {
      return invalidResult('当前不在开箱阶段，不能进入下一轮');
    }
    if (!this._roundComplete) {
      return invalidResult('本轮尚未开满目标箱子，不能进入下一轮');
    }

    this._roundIndex += 1;
    this._openedThisRound = 0;
    this._roundComplete = false;
    if (this._roundIndex === TOTAL_ROUNDS - 1) {
      const entryRatio = ROUND_OFFER_RATIOS[this._roundIndex];
      const entryOffer = this.currentOffer()!;
      this.recordOffer('round6_entry', this._roundIndex + 1, entryRatio, entryOffer);
    }
    return okResult();
  }

  acceptOffer(confirmed = false): ActionResult {
    if (this._state !== 'OPENING') {
      return invalidResult('当前不在开箱阶段，不能接受报价');
    }
    if (!this.canAcceptOffer()) {
      return invalidResult('本轮尚未打开任何箱子，不能接受报价');
    }
    if (!confirmed) {
      return invalidResult('接受报价前需要二次确认', ActionStatus.CONFIRMATION_REQUIRED);
    }

    const offer = this.currentOffer()!;
    this.settle(true, this._roundIndex + 1, offer * 100);
    return okResult({ settlement: this._settlement });
  }

  finalOpenAndSettle(boxId: unknown): ActionResult {
    if (this._state !== 'OPENING') {
      return invalidResult('当前不在开箱阶段，不能进行终局开箱');
    }
    if (this._roundIndex !== TOTAL_ROUNDS - 1) {
      return invalidResult('只有第 6 轮才能进行终局开箱结算');
    }
    if (this._openedThisRound < 1 || this.remainingFieldCount() !== 1) {
      return invalidResult(
        '第 6 轮必须先打开 1 个场上箱子，并只剩最后 1 个时才能终局开箱',
      );
    }
    if (!this.isValidBoxId(boxId)) {
      return invalidResult(`箱子编号无效，请输入 1~${BOX_COUNT} 的整数`);
    }
    if (this._opened.has(boxId)) {
      return invalidResult(`箱子 ${boxId} 已经打开过了`);
    }

    const lastValue = this._boxValues.get(boxId)!;
    this._opened.set(boxId, lastValue);
    this._openedThisRound += 1;
    const playerAmount = this._playerAmount!;
    this.settle(false, null, playerAmount);
    return okResult({ openedAmount: lastValue, settlement: this._settlement });
  }

  snapshot(): GameSnapshot {
    const opening = this._state === 'OPENING';

    let roundNumber: number | null;
    let roundTarget: number | null;
    let offerRatio: RoundRatio | null;
    if (this._state === 'SELECT_BOX') {
      roundNumber = null;
      roundTarget = null;
      offerRatio = null;
    } else {
      roundNumber = this._roundIndex + 1;
      roundTarget = ROUND_OPEN_COUNTS[this._roundIndex];
      offerRatio = ROUND_OFFER_RATIOS[this._roundIndex];
    }

    const remainingOnField =
      this._state === 'SELECT_BOX' ? BOX_COUNT : this.remainingFieldCount();
    const remainingTotal = remainingOnField + (this._state === 'GAME_OVER' ? 0 : 1);

    const boxes: BoxView[] = [];
    for (let id = 1; id <= BOX_COUNT; id++) {
      boxes.push({
        boxId: id,
        row: Math.floor((id - 1) / GRID_SIZE),
        column: (id - 1) % GRID_SIZE,
        opened: this._opened.has(id),
        amount: this._opened.has(id) ? this._opened.get(id)! : null,
      });
    }

    let expectation: number | null = null;
    let offer: number | null = null;
    if (opening) {
      const { sum, count } = this.remainingSummary();
      expectation = roundHalfUpFraction(sum, count * 100);
      const ratio = ROUND_OFFER_RATIOS[this._roundIndex];
      offer = roundHalfUpFraction(sum * ratio.numerator, count * 100 * ratio.denominator);
    }

    return {
      state: this._state,
      roundNumber,
      totalRounds: TOTAL_ROUNDS,
      openedThisRound: this._openedThisRound,
      roundTarget,
      roundComplete: this._roundComplete,
      remainingOnField,
      remainingTotal,
      expectation,
      offerRatio,
      offer,
      canAcceptOffer: this.canAcceptOffer(),
      finalDecisionAvailable: this.finalDecisionAvailable,
      highestOffer: this._highestOffer,
      roundEndOffers: [...this._roundEndOffers],
      boxes,
      prizeBoard: this.buildPrizeBoard(),
      settlement: this._settlement,
    };
  }

  private reset(): void {
    this._state = 'SELECT_BOX';
    this._selectedBoxId = null;
    this._playerAmount = null;
    this._boxValues = new Map();
    this._opened = new Map();
    this._roundIndex = 0;
    this._openedThisRound = 0;
    this._roundComplete = false;
    this._offerRecords = [];
    this._roundEndOffers = [];
    this._highestOffer = null;
    this._settlement = null;
  }

  private isValidBoxId(boxId: unknown): boxId is number {
    return (
      typeof boxId === 'number' &&
      Number.isInteger(boxId) &&
      boxId >= 1 &&
      boxId <= BOX_COUNT
    );
  }

  private remainingFieldCount(): number {
    return BOX_COUNT - this._opened.size;
  }

  private remainingSummary(): { sum: number; count: number } {
    let sum = 0;
    let count = 0;
    if (this._playerAmount !== null) {
      sum += this._playerAmount;
      count += 1;
    }
    for (const [boxId, value] of this._boxValues) {
      if (!this._opened.has(boxId)) {
        sum += value;
        count += 1;
      }
    }
    return { sum, count };
  }

  private recordOffer(
    source: string,
    roundNumber: number,
    ratio: RoundRatio,
    offer: number,
  ): void {
    this._offerRecords.push({ source, roundNumber, ratio, offer });
    if (this._highestOffer === null || offer > this._highestOffer) {
      this._highestOffer = offer;
    }
  }

  private settle(dealt: boolean, dealRound: number | null, winnings: number): void {
    const playerAmount = this._playerAmount!;
    this._settlement = {
      dealt,
      dealRound,
      winnings,
      playerBoxAmount: playerAmount,
      profitLoss: winnings - playerAmount,
      highestOffer: this._highestOffer,
      roundEndOffers: [...this._roundEndOffers],
    };
    this._state = 'GAME_OVER';
  }

  private buildPrizeBoard(): PrizeBoardItem[] {
    const openedAmounts = new Set(this._opened.values());
    const revealPlayer = this._state === 'GAME_OVER';
    const columns = [
      PRIZES.slice(0, PRIZE_BOARD_ROWS),
      PRIZES.slice(PRIZE_BOARD_ROWS),
    ];
    const items: PrizeBoardItem[] = [];
    for (let column = 0; column < PRIZE_BOARD_COLUMNS; column++) {
      const amounts = columns[column];
      for (let row = 0; row < amounts.length; row++) {
        const amount = amounts[row];
        const opened = openedAmounts.has(amount);
        const isPlayer = revealPlayer && amount === this._playerAmount;
        items.push({
          amount,
          label: formatAmount(amount),
          row,
          column,
          opened,
          isPlayer,
          taken: opened || isPlayer,
        });
      }
    }
    return items;
  }
}
