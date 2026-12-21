import { describe, expect, it } from 'vitest';
import { BOX_COUNT, PRIZES, ROUND_OFFER_RATIOS, ROUND_OPEN_COUNTS } from '../src/config';
import {
  ActionStatus,
  GameEngine,
  formatAmount,
  formatInteger,
  roundHalfUpFraction,
} from '../src/engine';

function makeOpeningEngine(seed = 42): GameEngine {
  const engine = new GameEngine({ seed });
  const result = engine.selectPlayerBox(1);
  expect(result.ok).toBe(true);
  return engine;
}

function remainingCents(engine: GameEngine): number[] {
  const internal = engine as any;
  const values: number[] = [internal._playerAmount];
  for (const [boxId, value] of internal._boxValues.entries()) {
    if (!internal._opened.has(boxId)) {
      values.push(value);
    }
  }
  return values;
}

function expectedExpectation(engine: GameEngine): number {
  const values = remainingCents(engine);
  const sum = values.reduce((a, b) => a + b, 0);
  return roundHalfUpFraction(sum, values.length * 100);
}

function expectedOffer(engine: GameEngine): number {
  const values = remainingCents(engine);
  const sum = values.reduce((a, b) => a + b, 0);
  const ratio = ROUND_OFFER_RATIOS[(engine as any)._roundIndex];
  return roundHalfUpFraction(sum * ratio.numerator, values.length * 100 * ratio.denominator);
}

function openNext(engine: GameEngine, count = 1): number[] {
  const ids: number[] = [];
  for (let i = 0; i < count; i++) {
    const box = engine.snapshot().boxes.find((item) => !item.opened)!;
    const result = engine.openBox(box.boxId);
    expect(result.ok).toBe(true);
    ids.push(box.boxId);
  }
  return ids;
}

function engineAtRound6(): GameEngine {
  const engine = makeOpeningEngine();
  for (let round = 1; round <= 5; round++) {
    openNext(engine, ROUND_OPEN_COUNTS[round - 1]);
    expect(engine.continueToNextRound().ok).toBe(true);
  }
  expect(engine.roundNumber).toBe(6);
  return engine;
}

describe('配置与基础工具', () => {
  it('奖池、轮次与比例配置正确', () => {
    expect(PRIZES).toHaveLength(26);
    expect([...PRIZES].sort((a, b) => a - b)).toEqual([...PRIZES]);
    expect(new Set(PRIZES).size).toBe(26);
    expect(PRIZES[0]).toBe(1);
    expect(PRIZES[25]).toBe(100000000);
    expect(ROUND_OPEN_COUNTS).toEqual([8, 6, 4, 3, 2, 2]);
    expect(ROUND_OPEN_COUNTS.reduce((a, b) => a + b, 0)).toBe(25);
    expect(ROUND_OFFER_RATIOS.map((ratio) => ratio.label)).toEqual([
      '20%',
      '32%',
      '44%',
      '56%',
      '68%',
      '80%',
    ]);
    expect(BOX_COUNT).toBe(25);
  });

  it('格式化与四舍五入工具', () => {
    expect(roundHalfUpFraction(1, 2)).toBe(1);
    expect(roundHalfUpFraction(3, 2)).toBe(2);
    expect(roundHalfUpFraction(5, 2)).toBe(3);
    expect(roundHalfUpFraction(7, 2)).toBe(4);
    expect(roundHalfUpFraction(2629507, 100)).toBe(26295);
    expect(roundHalfUpFraction(-3, 2)).toBe(-2);
    expect(() => roundHalfUpFraction(1.5, 2)).toThrow();
    expect(() => roundHalfUpFraction(1, 0)).toThrow();
    expect(formatAmount(1)).toBe('0.01');
    expect(formatAmount(100)).toBe('1');
    expect(formatAmount(100000)).toBe('1,000');
    expect(formatAmount(75000000)).toBe('750,000');
    expect(formatAmount(100000000)).toBe('1,000,000');
    expect(formatInteger(26296)).toBe('26,296');
    expect(formatInteger(1000000)).toBe('1,000,000');
  });
});

describe('选箱阶段', () => {
  it('初始状态与选箱阶段快照', () => {
    const engine = new GameEngine({ seed: 1 });
    const snap = engine.snapshot();
    expect(engine.state).toBe(GameEngine.STATE_SELECT);
    expect(engine.selectedBoxId).toBeNull();
    expect(engine.roundNumber).toBeNull();
    expect(engine.roundTarget).toBeNull();
    expect(engine.offerRatio).toBeNull();
    expect(engine.currentExpectation()).toBeNull();
    expect(engine.currentOffer()).toBeNull();
    expect(engine.canAcceptOffer()).toBe(false);
    expect(engine.finalDecisionAvailable).toBe(false);
    expect(engine.highestOffer).toBeNull();
    expect(engine.roundEndOffers).toEqual([]);
    expect(engine.settlement).toBeNull();
    expect(engine.playerBoxAmount).toBeNull();
    expect(snap.state).toBe('SELECT_BOX');
    expect(snap.boxes).toHaveLength(25);
    expect(snap.boxes.every((box) => !box.opened && box.amount === null)).toBe(true);
    expect(snap.boxes.map((box) => box.boxId)).toEqual(
      Array.from({ length: 25 }, (_, index) => index + 1),
    );
    expect(snap.boxes.map((box) => [box.row, box.column])).toEqual(
      Array.from({ length: 25 }, (_, index) => [Math.floor(index / 5), index % 5]),
    );
    expect(snap.prizeBoard).toHaveLength(26);
    expect(snap.prizeBoard.every((item) => !item.opened && !item.isPlayer)).toBe(true);
    expect(snap.remainingOnField).toBe(25);
    expect(snap.remainingTotal).toBe(26);
    expect(snap.expectation).toBeNull();
    expect(snap.offer).toBeNull();
  });

  it('非法选箱编号不改状态', () => {
    const engine = new GameEngine({ seed: 1 });
    const before = JSON.stringify(engine.snapshot());
    for (const bad of [0, 26, -1, 100, '3', 1.5, true, null, undefined]) {
      const result = engine.selectPlayerBox(bad);
      expect(result.ok).toBe(false);
      expect(result.status).toBe(ActionStatus.INVALID);
      expect(result.error).toBeTruthy();
      expect(JSON.stringify(engine.snapshot())).toBe(before);
      expect(engine.state).toBe('SELECT_BOX');
    }
  });

  it('选箱前不能开箱', () => {
    const engine = new GameEngine({ seed: 1 });
    const before = JSON.stringify(engine.snapshot());
    const result = engine.openBox(1);
    expect(result.ok).toBe(false);
    expect(result.status).toBe(ActionStatus.INVALID);
    expect(JSON.stringify(engine.snapshot())).toBe(before);
  });

  it('选箱后隐藏玩家箱金额并重新分配 25 个展示箱', () => {
    const engine = new GameEngine({ seed: 42 });
    const result = engine.selectPlayerBox(7);
    expect(result.ok).toBe(true);
    expect(engine.state).toBe('OPENING');
    expect(engine.selectedBoxId).toBe(7);

    const internal = engine as any;
    const playerAmount: number = internal._playerAmount;
    expect(PRIZES).toContain(playerAmount);
    expect(engine.playerBoxAmount).toBeNull();
    expect([...internal._boxValues.keys()].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 25 }, (_, index) => index + 1),
    );

    const fieldValues: number[] = [...internal._boxValues.values()].sort((a, b) => a - b);
    const expectedField = PRIZES.filter((prize) => prize !== playerAmount).sort(
      (a, b) => a - b,
    );
    expect(fieldValues).toEqual(expectedField);
    const sumPrizes = PRIZES.reduce((a, b) => a + b, 0);
    const sumField = fieldValues.reduce((a, b) => a + b, 0);
    expect(sumField + playerAmount).toBe(sumPrizes);

    const snap = engine.snapshot();
    expect(snap.roundNumber).toBe(1);
    expect(snap.totalRounds).toBe(6);
    expect(snap.openedThisRound).toBe(0);
    expect(snap.roundTarget).toBe(8);
    expect(snap.offerRatio?.label).toBe('20%');
    expect(snap.canAcceptOffer).toBe(false);
    expect(snap.finalDecisionAvailable).toBe(false);
    expect(snap.highestOffer).toBeNull();
    expect(snap.remainingOnField).toBe(25);
    expect(snap.remainingTotal).toBe(26);
    expect(snap.boxes.every((box) => !box.opened && box.amount === null)).toBe(true);
  });

  it('只能选箱一次', () => {
    const engine = makeOpeningEngine();
    const before = JSON.stringify(engine.snapshot());
    const result = engine.selectPlayerBox(2);
    expect(result.ok).toBe(false);
    expect(result.status).toBe(ActionStatus.INVALID);
    expect(JSON.stringify(engine.snapshot())).toBe(before);
  });

  it('随机种子可复现布局', () => {
    const layout = (seed: number) => {
      const engine = new GameEngine({ seed });
      engine.selectPlayerBox(1);
      const internal = engine as any;
      return [
        internal._playerAmount,
        Array.from({ length: 25 }, (_, index) => internal._boxValues.get(index + 1)),
      ];
    };
    expect(layout(123)).toEqual(layout(123));
    expect(layout(123)).not.toEqual(layout(124));
  });
});

describe('开箱与实时报价', () => {
  it('第 1 轮开局期望 131478、报价 26296', () => {
    const engine = makeOpeningEngine();
    expect(engine.currentExpectation()).toBe(131478);
    expect(engine.currentOffer()).toBe(26296);
    const snap = engine.snapshot();
    expect(snap.expectation).toBe(131478);
    expect(snap.offer).toBe(26296);
  });

  it('第 1 轮开局报价不计入历史最高', () => {
    const engine = makeOpeningEngine();
    expect(engine.currentOffer()).toBe(26296);
    expect(engine.highestOffer).toBeNull();
    expect(engine.snapshot().highestOffer).toBeNull();
  });

  it('非法与重复开箱被拒绝', () => {
    const engine = makeOpeningEngine();
    const before = JSON.stringify(engine.snapshot());
    for (const bad of [0, 26, -1, '2', 1.5, true, null]) {
      const result = engine.openBox(bad);
      expect(result.ok).toBe(false);
      expect(result.status).toBe(ActionStatus.INVALID);
      expect(JSON.stringify(engine.snapshot())).toBe(before);
    }

    const first = engine.openBox(1);
    expect(first.ok).toBe(true);
    expect(first.openedAmount).toBe((engine as any)._boxValues.get(1));
    const after = engine.snapshot();
    expect(after.boxes[0].opened).toBe(true);
    expect(after.boxes[0].amount).toBe(first.openedAmount);

    const again = engine.openBox(1);
    expect(again.ok).toBe(false);
    expect(again.status).toBe(ActionStatus.INVALID);
    expect(JSON.stringify(engine.snapshot())).toBe(JSON.stringify(after));
  });

  it('每开一箱实时刷新期望与报价并更新历史最高', () => {
    const engine = makeOpeningEngine();
    const offers: number[] = [];
    for (let count = 1; count <= 7; count++) {
      const box = engine.snapshot().boxes.find((item) => !item.opened)!;
      const result = engine.openBox(box.boxId);
      expect(result.ok).toBe(true);
      const snap = engine.snapshot();
      const offer = expectedOffer(engine);
      offers.push(offer);
      expect(snap.openedThisRound).toBe(count);
      expect(snap.expectation).toBe(expectedExpectation(engine));
      expect(snap.offer).toBe(offer);
      expect(engine.currentExpectation()).toBe(snap.expectation);
      expect(engine.currentOffer()).toBe(snap.offer);
      expect(snap.canAcceptOffer).toBe(true);
      expect(snap.highestOffer).toBe(Math.max(...offers));
    }
  });

  it('金额板 2 列 × 13 行布局与已开标记', () => {
    const engine = makeOpeningEngine();
    const board = engine.snapshot().prizeBoard;
    expect(board).toHaveLength(26);
    const left = board.filter((item) => item.column === 0).sort((a, b) => a.row - b.row);
    const right = board.filter((item) => item.column === 1).sort((a, b) => a.row - b.row);
    expect(left).toHaveLength(13);
    expect(right).toHaveLength(13);
    expect(left.map((item) => item.amount)).toEqual(PRIZES.slice(0, 13));
    expect(right.map((item) => item.amount)).toEqual(PRIZES.slice(13));
    expect(left.map((item) => item.row)).toEqual(Array.from({ length: 13 }, (_, i) => i));
    expect(right.map((item) => item.row)).toEqual(Array.from({ length: 13 }, (_, i) => i));
    expect(left[0].label).toBe('0.01');
    expect(right[12].label).toBe('1,000,000');
    for (const item of board) {
      expect(item.label).toBe(formatAmount(item.amount));
      expect(item.opened).toBe(false);
      expect(item.isPlayer).toBe(false);
      expect(item.taken).toBe(false);
    }

    const opened = engine.openBox(1);
    const after = engine.snapshot().prizeBoard;
    const openedItems = after.filter((item) => item.opened);
    expect(openedItems).toHaveLength(1);
    expect(openedItems[0].amount).toBe(opened.openedAmount);
    expect(openedItems[0].taken).toBe(true);
    expect(after.every((item) => !item.isPlayer)).toBe(true);
  });
});

describe('接受报价与轮次推进', () => {
  it('本轮未开箱不能接受报价', () => {
    const engine = makeOpeningEngine();
    const before = JSON.stringify(engine.snapshot());
    for (const confirmed of [false, true]) {
      const result = engine.acceptOffer(confirmed);
      expect(result.ok).toBe(false);
      expect(result.status).toBe(ActionStatus.INVALID);
      expect(JSON.stringify(engine.snapshot())).toBe(before);
    }
  });

  it('接受报价需二次确认，确认后结算', () => {
    const engine = makeOpeningEngine();
    openNext(engine, 1);
    const snap = engine.snapshot();
    const offer = snap.offer!;
    expect(snap.canAcceptOffer).toBe(true);
    const before = JSON.stringify(snap);

    const pending = engine.acceptOffer();
    expect(pending.ok).toBe(false);
    expect(pending.status).toBe(ActionStatus.CONFIRMATION_REQUIRED);
    expect(pending.error).toBeTruthy();
    expect(JSON.stringify(engine.snapshot())).toBe(before);

    const result = engine.acceptOffer(true);
    expect(result.ok).toBe(true);
    const settlement = result.settlement!;
    const playerAmount = (engine as any)._playerAmount as number;
    expect(settlement.dealt).toBe(true);
    expect(settlement.dealRound).toBe(1);
    expect(settlement.winnings).toBe(offer * 100);
    expect(settlement.playerBoxAmount).toBe(playerAmount);
    expect(settlement.profitLoss).toBe(offer * 100 - playerAmount);
    expect(settlement.highestOffer).toBe(offer);
    expect(settlement.roundEndOffers).toEqual([]);
    expect(engine.state).toBe('GAME_OVER');
    expect(engine.settlement).toEqual(settlement);
    expect(engine.playerBoxAmount).toBe(playerAmount);
    expect(engine.canAcceptOffer()).toBe(false);
    expect(engine.finalDecisionAvailable).toBe(false);
    expect(engine.currentOffer()).toBeNull();
    expect(engine.currentExpectation()).toBeNull();

    const finalSnap = engine.snapshot();
    expect(finalSnap.settlement).toEqual(settlement);
    expect(finalSnap.offer).toBeNull();
    expect(finalSnap.expectation).toBeNull();
    expect(finalSnap.canAcceptOffer).toBe(false);
    expect(
      finalSnap.prizeBoard.some((item) => item.isPlayer && item.amount === playerAmount),
    ).toBe(true);
  });

  it('开满本轮目标后等待玩家决定，进入下一轮才切换报价比例', () => {
    const engine = makeOpeningEngine();
    expect(engine.continueToNextRound().ok).toBe(false);
    for (let count = 1; count <= 7; count++) {
      const box = engine.snapshot().boxes.find((item) => !item.opened)!;
      expect(engine.openBox(box.boxId).ok).toBe(true);
      const snap = engine.snapshot();
      expect(snap.roundNumber).toBe(1);
      expect(snap.openedThisRound).toBe(count);
      expect(snap.roundComplete).toBe(false);
      expect(snap.canAcceptOffer).toBe(true);
    }

    const lastBox = engine.snapshot().boxes.find((item) => !item.opened)!;
    expect(engine.openBox(lastBox.boxId).ok).toBe(true);
    const snap = engine.snapshot();
    expect(snap.roundNumber).toBe(1);
    expect(snap.openedThisRound).toBe(8);
    expect(snap.roundComplete).toBe(true);
    expect(snap.canAcceptOffer).toBe(true);
    expect(snap.roundEndOffers).toHaveLength(1);

    const values = remainingCents(engine);
    const sum = values.reduce((a, b) => a + b, 0);
    const record = snap.roundEndOffers[0];
    expect(record.roundNumber).toBe(1);
    expect(record.ratio.label).toBe('20%');
    expect(record.offer).toBe(roundHalfUpFraction(sum * 20, values.length * 100 * 100));
    expect(snap.offer).toBe(expectedOffer(engine));
    expect(snap.expectation).toBe(expectedExpectation(engine));

    const openOffers = (engine as any)._offerRecords
      .filter((item: any) => item.source === 'open')
      .map((item: any) => item.offer);
    expect(openOffers).toHaveLength(8);
    expect(snap.highestOffer).toBe(Math.max(...openOffers));

    const blockedBox = snap.boxes.find((item) => !item.opened)!;
    const blockedOpen = engine.openBox(blockedBox.boxId);
    expect(blockedOpen.ok).toBe(false);
    expect(blockedOpen.status).toBe(ActionStatus.INVALID);
    expect(JSON.stringify(engine.snapshot())).toBe(JSON.stringify(snap));

    expect(engine.continueToNextRound().ok).toBe(true);
    const next = engine.snapshot();
    expect(next.roundNumber).toBe(2);
    expect(next.openedThisRound).toBe(0);
    expect(next.roundTarget).toBe(6);
    expect(next.offerRatio?.label).toBe('32%');
    expect(next.roundComplete).toBe(false);
    expect(next.canAcceptOffer).toBe(false);
    expect(next.roundEndOffers).toHaveLength(1);
    expect(next.offer).toBe(expectedOffer(engine));
    expect(next.expectation).toBe(expectedExpectation(engine));

    const blocked = engine.acceptOffer(true);
    expect(blocked.ok).toBe(false);
    expect(blocked.status).toBe(ActionStatus.INVALID);
    expect(JSON.stringify(engine.snapshot())).toBe(JSON.stringify(next));
  });

  it('逐轮推进到第 6 轮入口并记录 80% 报价', () => {
    const engine = makeOpeningEngine();
    for (let round = 1; round <= 5; round++) {
      expect(engine.roundNumber).toBe(round);
      expect(engine.roundTarget).toBe(ROUND_OPEN_COUNTS[round - 1]);
      expect(engine.offerRatio?.label).toBe(ROUND_OFFER_RATIOS[round - 1].label);
      expect(engine.openedThisRound).toBe(0);
      expect(engine.canAcceptOffer()).toBe(false);
      openNext(engine, ROUND_OPEN_COUNTS[round - 1]);
      expect(engine.roundComplete).toBe(true);
      expect(engine.continueToNextRound().ok).toBe(true);
    }

    const snap = engine.snapshot();
    expect(snap.roundNumber).toBe(6);
    expect(snap.openedThisRound).toBe(0);
    expect(snap.roundTarget).toBe(2);
    expect(snap.offerRatio?.label).toBe('80%');
    expect(snap.remainingOnField).toBe(2);
    expect(snap.remainingTotal).toBe(3);
    expect(snap.canAcceptOffer).toBe(false);
    expect(snap.finalDecisionAvailable).toBe(false);
    expect(snap.offer).toBe(expectedOffer(engine));
    expect(snap.roundEndOffers.map((item) => [item.roundNumber, item.ratio.label])).toEqual(
      [1, 2, 3, 4, 5].map((round) => [round, ROUND_OFFER_RATIOS[round - 1].label]),
    );

    const internal = engine as any;
    const openRecords = internal._offerRecords.filter((item: any) => item.source === 'open');
    const entryRecords = internal._offerRecords.filter(
      (item: any) => item.source === 'round6_entry',
    );
    expect(openRecords).toHaveLength(23);
    expect(entryRecords).toHaveLength(1);
    expect(entryRecords[0].roundNumber).toBe(6);
    expect(entryRecords[0].ratio.label).toBe('80%');
    expect(entryRecords[0].offer).toBe(snap.offer);

    const cumulative = [8, 14, 18, 21, 23];
    snap.roundEndOffers.forEach((record, index) => {
      expect(record.offer).toBe(openRecords[cumulative[index] - 1].offer);
    });
    const allOffers = internal._offerRecords.map((item: any) => item.offer);
    expect(snap.highestOffer).toBe(Math.max(...allOffers));

    const blocked = engine.acceptOffer(true);
    expect(blocked.ok).toBe(false);
    expect(blocked.status).toBe(ActionStatus.INVALID);
    expect(JSON.stringify(engine.snapshot())).toBe(JSON.stringify(snap));
  });

  it('提前成交不记录未完成轮次', () => {
    const engine = makeOpeningEngine();
    openNext(engine, ROUND_OPEN_COUNTS[0]);
    expect(engine.continueToNextRound().ok).toBe(true);
    openNext(engine, ROUND_OPEN_COUNTS[1]);
    expect(engine.continueToNextRound().ok).toBe(true);
    openNext(engine, 1);
    const snap = engine.snapshot();
    expect(snap.roundNumber).toBe(3);
    const offer = snap.offer!;
    const recordsLen = (engine as any)._offerRecords.length;

    const result = engine.acceptOffer(true);
    expect(result.ok).toBe(true);
    expect((engine as any)._offerRecords.length).toBe(recordsLen);
    const settlement = result.settlement!;
    expect(settlement.dealt).toBe(true);
    expect(settlement.dealRound).toBe(3);
    expect(settlement.roundEndOffers.map((item) => item.roundNumber)).toEqual([1, 2]);
    expect(settlement.roundEndOffers).toEqual(snap.roundEndOffers);
    expect(settlement.winnings).toBe(offer * 100);
    expect(settlement.highestOffer).toBe(
      Math.max(...(engine as any)._offerRecords.map((item: any) => item.offer)),
    );
  });

  it('结算后所有操作被拒绝', () => {
    const engine = makeOpeningEngine();
    openNext(engine, 1);
    expect(engine.acceptOffer(true).ok).toBe(true);
    const before = JSON.stringify(engine.snapshot());
    const actions = [
      () => engine.selectPlayerBox(2),
      () => engine.openBox(2),
      () => engine.acceptOffer(true),
      () => engine.finalOpenAndSettle(2),
    ];
    for (const action of actions) {
      const result = action();
      expect(result.ok).toBe(false);
      expect(result.status).toBe(ActionStatus.INVALID);
      expect(result.error).toBeTruthy();
      expect(JSON.stringify(engine.snapshot())).toBe(before);
    }
  });
});

describe('第 6 轮终局', () => {
  it('第 6 轮首开前不能接受报价或终局结算', () => {
    const engine = engineAtRound6();
    const before = JSON.stringify(engine.snapshot());
    for (const result of [engine.acceptOffer(true), engine.acceptOffer()]) {
      expect(result.ok).toBe(false);
      expect(result.status).toBe(ActionStatus.INVALID);
      expect(JSON.stringify(engine.snapshot())).toBe(before);
    }
    const box = engine.snapshot().boxes.find((item) => !item.opened)!;
    const result = engine.finalOpenAndSettle(box.boxId);
    expect(result.ok).toBe(false);
    expect(result.status).toBe(ActionStatus.INVALID);
    expect(JSON.stringify(engine.snapshot())).toBe(before);
  });

  it('第 6 轮首开后启用接受报价与终局决策', () => {
    const engine = engineAtRound6();
    const first = engine.snapshot().boxes.find((item) => !item.opened)!;
    expect(engine.openBox(first.boxId).ok).toBe(true);
    const snap = engine.snapshot();
    expect(snap.roundNumber).toBe(6);
    expect(snap.openedThisRound).toBe(1);
    expect(snap.remainingOnField).toBe(1);
    expect(snap.remainingTotal).toBe(2);
    expect(snap.canAcceptOffer).toBe(true);
    expect(snap.finalDecisionAvailable).toBe(true);
    expect(snap.offer).toBe(expectedOffer(engine));
    expect(snap.expectation).toBe(expectedExpectation(engine));
    expect(snap.offerRatio?.label).toBe('80%');
    const allOffers = (engine as any)._offerRecords.map((item: any) => item.offer);
    expect(snap.highestOffer).toBe(Math.max(...allOffers));
    expect(
      (engine as any)._offerRecords.filter((item: any) => item.source === 'open'),
    ).toHaveLength(24);
  });

  it('第 6 轮最后 1 箱必须走终局决策', () => {
    const engine = engineAtRound6();
    const first = engine.snapshot().boxes.find((item) => !item.opened)!;
    expect(engine.openBox(first.boxId).ok).toBe(true);
    const snap = engine.snapshot();
    const last = snap.boxes.find((item) => !item.opened)!;
    const result = engine.openBox(last.boxId);
    expect(result.ok).toBe(false);
    expect(result.status).toBe(ActionStatus.FINAL_DECISION_REQUIRED);
    expect(result.error).toBeTruthy();
    expect(JSON.stringify(engine.snapshot())).toBe(JSON.stringify(snap));
    expect(engine.state).toBe('OPENING');
  });

  it('第 6 轮终局开箱直接结算玩家箱真实金额', () => {
    const engine = engineAtRound6();
    const first = engine.snapshot().boxes.find((item) => !item.opened)!;
    expect(engine.openBox(first.boxId).ok).toBe(true);
    const snap = engine.snapshot();
    const last = snap.boxes.find((item) => !item.opened)!;
    const recordsLen = (engine as any)._offerRecords.length;
    const highestBefore = engine.highestOffer;

    expect(engine.finalOpenAndSettle(first.boxId).ok).toBe(false);
    expect(JSON.stringify(engine.snapshot())).toBe(JSON.stringify(snap));
    expect(engine.finalOpenAndSettle(0).ok).toBe(false);
    expect(JSON.stringify(engine.snapshot())).toBe(JSON.stringify(snap));

    const result = engine.finalOpenAndSettle(last.boxId);
    expect(result.ok).toBe(true);
    expect(result.openedAmount).toBe((engine as any)._boxValues.get(last.boxId));
    expect((engine as any)._offerRecords.length).toBe(recordsLen);
    expect(engine.state).toBe('GAME_OVER');

    const settlement = result.settlement!;
    const playerAmount = (engine as any)._playerAmount as number;
    expect(settlement.dealt).toBe(false);
    expect(settlement.dealRound).toBeNull();
    expect(settlement.winnings).toBe(playerAmount);
    expect(settlement.playerBoxAmount).toBe(playerAmount);
    expect(settlement.profitLoss).toBe(0);
    expect(settlement.highestOffer).toBe(highestBefore);
    expect(settlement.roundEndOffers.map((item) => item.roundNumber)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect(engine.highestOffer).toBe(highestBefore);
    expect(engine.playerBoxAmount).toBe(playerAmount);

    const finalSnap = engine.snapshot();
    expect(finalSnap.settlement).toEqual(settlement);
    expect(finalSnap.remainingOnField).toBe(0);
    expect(finalSnap.boxes).toHaveLength(25);
    expect(finalSnap.boxes.every((box) => box.opened)).toBe(true);
    expect(finalSnap.offer).toBeNull();
    expect(finalSnap.expectation).toBeNull();
    expect(
      finalSnap.prizeBoard.some((item) => item.isPlayer && item.amount === playerAmount),
    ).toBe(true);
    const openedValues = finalSnap.boxes.map((box) => box.amount!);
    const sumPrizes = PRIZES.reduce((a, b) => a + b, 0);
    expect(openedValues.reduce((a, b) => a + b, 0) + playerAmount).toBe(sumPrizes);
    expect(openedValues.sort((a, b) => a - b)).toEqual(
      PRIZES.filter((prize) => prize !== playerAmount).sort((a, b) => a - b),
    );
  });

  it('第 6 轮首开后接受报价成交', () => {
    const engine = engineAtRound6();
    const first = engine.snapshot().boxes.find((item) => !item.opened)!;
    expect(engine.openBox(first.boxId).ok).toBe(true);
    const snap = engine.snapshot();
    const offer = snap.offer!;

    const result = engine.acceptOffer(true);
    expect(result.ok).toBe(true);
    const settlement = result.settlement!;
    const playerAmount = (engine as any)._playerAmount as number;
    expect(settlement.dealt).toBe(true);
    expect(settlement.dealRound).toBe(6);
    expect(settlement.winnings).toBe(offer * 100);
    expect(settlement.profitLoss).toBe(offer * 100 - playerAmount);
    expect(settlement.highestOffer).toBe(
      Math.max(...(engine as any)._offerRecords.map((item: any) => item.offer)),
    );
    expect(settlement.roundEndOffers.map((item) => item.roundNumber)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    const finalSnap = engine.snapshot();
    expect(finalSnap.remainingOnField).toBe(1);
    expect(engine.state).toBe('GAME_OVER');
  });

  it('完整对局历史最高与全部开箱守恒', () => {
    const engine = engineAtRound6();
    const first = engine.snapshot().boxes.find((item) => !item.opened)!;
    expect(engine.openBox(first.boxId).ok).toBe(true);
    const last = engine.snapshot().boxes.find((item) => !item.opened)!;
    expect(engine.finalOpenAndSettle(last.boxId).ok).toBe(true);

    const settlement = engine.settlement!;
    const internal = engine as any;
    expect(internal._offerRecords.filter((item: any) => item.source === 'open')).toHaveLength(
      24,
    );
    expect(
      internal._offerRecords.filter((item: any) => item.source === 'round6_entry'),
    ).toHaveLength(1);
    const expectedMax = Math.max(
      ...internal._offerRecords.map((item: any) => item.offer),
    );
    expect(engine.highestOffer).toBe(expectedMax);
    expect(settlement.highestOffer).toBe(expectedMax);
    expect(settlement.roundEndOffers).toHaveLength(5);
    expect(engine.snapshot().boxes.every((box) => box.opened)).toBe(true);
  });
});

describe('重置', () => {
  it('newGame 完全重置', () => {
    const engine = makeOpeningEngine(5);
    openNext(engine, 1);
    expect(engine.acceptOffer(true).ok).toBe(true);
    expect(engine.state).toBe('GAME_OVER');

    const snap = engine.newGame();
    expect(engine.state).toBe('SELECT_BOX');
    expect(engine.selectedBoxId).toBeNull();
    expect(engine.roundNumber).toBeNull();
    expect(engine.openedThisRound).toBe(0);
    expect(engine.highestOffer).toBeNull();
    expect(engine.roundEndOffers).toEqual([]);
    expect(engine.settlement).toBeNull();
    expect(engine.playerBoxAmount).toBeNull();
    expect(engine.canAcceptOffer()).toBe(false);
    expect(engine.finalDecisionAvailable).toBe(false);
    expect(engine.currentOffer()).toBeNull();
    expect(engine.currentExpectation()).toBeNull();
    expect(snap.state).toBe('SELECT_BOX');
    expect(snap.boxes.every((box) => !box.opened && box.amount === null)).toBe(true);
    expect(snap.prizeBoard.every((item) => !item.opened && !item.isPlayer)).toBe(true);

    expect(engine.selectPlayerBox(3).ok).toBe(true);
    expect(engine.roundNumber).toBe(1);
    expect(engine.openedThisRound).toBe(0);
    expect(engine.offerRatio?.label).toBe('20%');
    openNext(engine, 1);
    expect(engine.canAcceptOffer()).toBe(true);
  });
});
