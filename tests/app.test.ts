// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { GameApp, formatProfitLoss } from '../src/app';
import { GameEngine, formatAmount, formatInteger } from '../src/engine';
import { createApp, type AppElements } from '../src/ui';

const SELECT_HINT = '请选择 1 个箱子';

function setup(seed = 7): { app: GameApp; engine: GameEngine; elements: AppElements } {
  document.body.replaceChildren();
  const root = document.createElement('div');
  root.id = 'app';
  document.body.append(root);
  const elements = createApp(root);
  const engine = new GameEngine({ seed });
  const app = new GameApp(engine, elements);
  return { app, engine, elements };
}

function boxButton(elements: AppElements, boxId: number): HTMLButtonElement {
  const button = elements.boxGrid.querySelector<HTMLButtonElement>(
    `button[data-box-id="${boxId}"]`,
  );
  if (!button) {
    throw new Error(`找不到箱子按钮 ${boxId}`);
  }
  return button;
}

function clickBox(elements: AppElements, boxId: number): void {
  boxButton(elements, boxId).click();
}

function openCount(elements: AppElements, count: number): void {
  for (let index = 0; index < count; index++) {
    let next = Array.from(
      elements.boxGrid.querySelectorAll<HTMLButtonElement>('button[data-box-id]'),
    ).find((button) => !button.disabled);
    if (!next) {
      if (elements.nextRoundButton.hidden) {
        throw new Error('没有可点击的箱子');
      }
      elements.nextRoundButton.click();
      next = Array.from(
        elements.boxGrid.querySelectorAll<HTMLButtonElement>('button[data-box-id]'),
      ).find((button) => !button.disabled);
    }
    if (!next) {
      throw new Error('没有可点击的箱子');
    }
    next.click();
  }
}

function advanceToFinalDecision(elements: AppElements, engine: GameEngine): void {
  clickBox(elements, 1);
  openCount(elements, 23);
  openCount(elements, 1);
  const lastButton = Array.from(
    elements.boxGrid.querySelectorAll<HTMLButtonElement>('button[data-box-id]'),
  ).find((button) => !button.disabled);
  if (!lastButton) {
    throw new Error('找不到最后 1 个场上箱子');
  }
  lastButton.click();
  expect(engine.finalDecisionAvailable).toBe(true);
  expect(elements.finalDialog.hasAttribute('open')).toBe(true);
}

function expectFreshGame(elements: AppElements, engine: GameEngine): void {
  expect(engine.state).toBe('SELECT_BOX');
  expect(engine.roundNumber).toBeNull();
  expect(engine.highestOffer).toBeNull();
  expect(engine.settlement).toBeNull();
  expect(elements.hint.textContent).toBe(SELECT_HINT);
  expect(elements.info.expectation.textContent).toBe('—');
  expect(elements.info.offer.textContent).toBe('—');
  expect(elements.info.highest.textContent).toBe('—');
  expect(elements.acceptButton.disabled).toBe(true);
  expect(elements.acceptWrap.dataset.locked).toBe('true');
  expect(elements.acceptWrap.dataset.tip).toBe('true');
  expect(elements.acceptWrap.dataset.showTip).toBeUndefined();
  expect(elements.nextRoundButton.hidden).toBe(true);
  expect(elements.offerCard.dataset.active).toBe('false');
  expect(elements.historyDialogList.querySelectorAll('li')).toHaveLength(1);
  expect(elements.historyDialogList.textContent).toContain('暂无');

  const buttons = elements.boxGrid.querySelectorAll<HTMLButtonElement>(
    'button[data-box-id]',
  );
  expect(buttons).toHaveLength(25);
  buttons.forEach((button, index) => {
    expect(button.textContent).toBe(String(index + 1));
    expect(button.disabled).toBe(false);
    expect(button.dataset.state).toBe('idle');
  });
  const cells = elements.prizeBoard.querySelectorAll<HTMLElement>('.prize-cell');
  cells.forEach((cell) => expect(cell.dataset.state).toBe('available'));
}

function dialogButton(dialog: HTMLDialogElement, action: string): HTMLButtonElement {
  const button = dialog.querySelector<HTMLButtonElement>(
    `[data-dialog-action="${action}"]`,
  );
  if (!button) {
    throw new Error(`找不到弹窗按钮 ${action}`);
  }
  return button;
}

function isDialogOpen(dialog: HTMLDialogElement): boolean {
  return dialog.hasAttribute('open');
}

describe('GameApp 接入引擎', () => {
  it('初始静态骨架渲染与选箱提示', () => {
    const { engine, elements } = setup();
    expect(engine.state).toBe('SELECT_BOX');
    expect(elements.hint.textContent).toBe(SELECT_HINT);
    const header = document.querySelector<HTMLElement>('.app-header')!;
    expect(document.querySelector('.app-title')?.textContent).toBe('Gambling Box');
    expect(header.textContent).toContain('6 轮开箱 · 随时接受报价');
    expect(header.textContent).not.toContain('固定奖池');
    expect(elements.acceptButton.textContent).toBe('接受报价');
    expect(elements.nextRoundButton.textContent).toBe('进入下一轮');
    expect(elements.nextRoundButton.hidden).toBe(true);
    expect(elements.newGameButton.textContent).toBe('重新开始？');
    expect(header.textContent).not.toContain('Web 版');
    expect(document.querySelector('.prize-panel')?.textContent).not.toContain('2 列 × 13 行');
    expect(document.querySelector('.box-stage')?.textContent).not.toContain('1 ~ 25 号');
    expect(document.querySelector('.box-stage .panel-title')).toBeNull();

    const buttons = elements.boxGrid.querySelectorAll<HTMLButtonElement>(
      'button[data-box-id]',
    );
    expect(buttons).toHaveLength(25);
    buttons.forEach((button, index) => {
      expect(button.textContent).toBe(String(index + 1));
      expect(button.disabled).toBe(false);
      expect(button.dataset.state).toBe('idle');
    });

    expect(elements.info.expectation.textContent).toBe('—');
    expect(elements.info.ratio.textContent).toBe('—');
    expect(elements.info.offer.textContent).toBe('—');
    expect(elements.info.highest.textContent).toBe('—');
    expect(elements.offerCard.dataset.active).toBe('false');
    expect(elements.acceptButton.disabled).toBe(true);
    expect(elements.newGameButton.disabled).toBe(false);

    const cells = elements.prizeBoard.querySelectorAll<HTMLElement>('.prize-cell');
    expect(cells).toHaveLength(26);
    cells.forEach((cell) => expect(cell.dataset.state).toBe('available'));
    expect(elements.historyDialogList.querySelectorAll('li')).toHaveLength(1);
    expect(elements.historyDialogList.textContent).toContain('暂无');
  });

  it('选箱后进入第 1 轮并展示开局期望与报价', () => {
    const { engine, elements } = setup();
    clickBox(elements, 7);
    expect(engine.state).toBe('OPENING');
    expect(engine.selectedBoxId).toBe(7);
    expect(elements.info.expectation.textContent).toBe('131,478');
    expect(elements.info.ratio.textContent).toBe('20%');
    expect(elements.info.offer.textContent).toBe('26,296');
    expect(elements.info.highest.textContent).toBe('—');
    expect(elements.offerCard.dataset.active).toBe('false');
    expect(elements.acceptButton.disabled).toBe(true);
    expect(elements.hint.textContent).toContain('第 1 轮');
    expect(elements.hint.textContent).toContain('目标打开 8 个箱子');

    const buttons = elements.boxGrid.querySelectorAll<HTMLButtonElement>(
      'button[data-box-id]',
    );
    buttons.forEach((button) => {
      expect(button.disabled).toBe(false);
      expect(button.dataset.state).toBe('idle');
    });
  });

  it('未开箱时悬浮或点击接受报价显示提示', () => {
    const { engine, elements } = setup();
    expect(elements.acceptWrap.dataset.locked).toBe('true');
    expect(elements.acceptWrap.dataset.tip).toBe('true');
    expect(elements.acceptTip.textContent).toBe('先打开 1 个箱子');

    elements.acceptWrap.click();
    expect(elements.hint.textContent).toBe('先打开 1 个箱子');
    expect(elements.acceptWrap.dataset.showTip).toBe('true');
    expect(isDialogOpen(elements.confirmDialog)).toBe(false);

    clickBox(elements, 2);
    expect(engine.state).toBe('OPENING');
    expect(elements.acceptWrap.dataset.locked).toBe('true');
    expect(elements.acceptWrap.dataset.tip).toBe('true');
    elements.acceptWrap.click();
    expect(elements.hint.textContent).toBe('先打开 1 个箱子');
    expect(elements.acceptWrap.dataset.showTip).toBe('true');

    clickBox(elements, 1);
    expect(elements.acceptWrap.dataset.locked).toBe('false');
    expect(elements.acceptWrap.dataset.tip).toBe('false');
    expect(elements.acceptWrap.dataset.showTip).toBeUndefined();
    expect(elements.acceptButton.disabled).toBe(false);
    expect(elements.hint.textContent).not.toBe('先打开 1 个箱子');
  });

  it('开箱后实时刷新箱子、金额板、信息区与报价高亮', () => {
    const { engine, elements } = setup();
    clickBox(elements, 3);
    clickBox(elements, 1);
    const snap = engine.snapshot();
    const opened = snap.boxes[0];
    const button = boxButton(elements, 1);

    expect(opened.opened).toBe(true);
    expect(button.disabled).toBe(true);
    expect(button.dataset.state).toBe('opened');
    expect(button.textContent).toBe(formatAmount(opened.amount!));
    expect(elements.info.expectation.textContent).toBe(formatInteger(snap.expectation!));
    expect(elements.info.offer.textContent).toBe(formatInteger(snap.offer!));
    expect(elements.info.highest.textContent).toBe(formatInteger(snap.offer!));
    expect(elements.acceptButton.disabled).toBe(false);
    expect(elements.offerCard.dataset.active).toBe('true');
    expect(elements.hint.textContent).toContain('已开 1/8 个箱子');

    const cell = elements.prizeBoard.querySelector<HTMLElement>(
      `[data-amount="${opened.amount}"]`,
    )!;
    expect(cell.dataset.state).toBe('opened');
    expect(elements.historyDialogList.textContent).toContain('暂无');
  });

  it('已开箱与禁用的箱子点击不改变状态', () => {
    const { engine, elements } = setup();
    clickBox(elements, 2);
    clickBox(elements, 1);
    const before = JSON.stringify(engine.snapshot());
    clickBox(elements, 1);
    expect(JSON.stringify(engine.snapshot())).toBe(before);
  });

  it('开满本轮目标后等待玩家决定，接受报价或进入下一轮', () => {
    const { engine, elements } = setup();
    clickBox(elements, 1);
    openCount(elements, 8);
    const snap = engine.snapshot();

    expect(snap.roundNumber).toBe(1);
    expect(snap.openedThisRound).toBe(8);
    expect(snap.roundComplete).toBe(true);
    expect(elements.info.ratio.textContent).toBe('20%');
    expect(elements.info.offer.textContent).toBe(formatInteger(snap.offer!));
    expect(elements.offerCard.dataset.active).toBe('true');
    expect(elements.acceptButton.disabled).toBe(false);
    expect(elements.acceptWrap.dataset.locked).toBe('false');
    expect(elements.hint.textContent).toBe('第 1 轮：接受报价或进入下一轮');
    expect(elements.nextRoundButton.hidden).toBe(false);

    const enabledBoxes = Array.from(
      elements.boxGrid.querySelectorAll<HTMLButtonElement>('button[data-box-id]'),
    ).filter((button) => !button.disabled);
    expect(enabledBoxes).toHaveLength(0);

    const items = elements.historyDialogList.querySelectorAll('li');
    expect(items).toHaveLength(1);
    expect(items[0].children).toHaveLength(2);
    expect(items[0].children[0].textContent).toBe('第 1 轮（20%）');
    expect(items[0].children[1].textContent).toBe(
      formatInteger(snap.roundEndOffers[0].offer),
    );

    elements.nextRoundButton.click();
    const next = engine.snapshot();
    expect(next.roundNumber).toBe(2);
    expect(next.openedThisRound).toBe(0);
    expect(next.roundComplete).toBe(false);
    expect(elements.info.ratio.textContent).toBe('32%');
    expect(elements.info.offer.textContent).toBe(formatInteger(next.offer!));
    expect(elements.offerCard.dataset.active).toBe('false');
    expect(elements.acceptButton.disabled).toBe(true);
    expect(elements.acceptWrap.dataset.locked).toBe('true');
    expect(elements.acceptWrap.dataset.tip).toBe('true');
    expect(elements.nextRoundButton.hidden).toBe(true);
    expect(elements.hint.textContent).toContain('第 2 轮');
    const idleButtons = Array.from(
      elements.boxGrid.querySelectorAll<HTMLButtonElement>('button[data-box-id]'),
    ).filter((button) => !button.disabled);
    expect(idleButtons).toHaveLength(17);
  });

  it('接受报价需二次确认，取消不改状态', () => {
    const { engine, elements } = setup();
    clickBox(elements, 2);
    expect(elements.acceptButton.disabled).toBe(true);
    elements.acceptButton.click();
    expect(isDialogOpen(elements.confirmDialog)).toBe(false);

    clickBox(elements, 1);
    const before = JSON.stringify(engine.snapshot());
    const offer = engine.snapshot().offer!;
    expect(elements.acceptButton.disabled).toBe(false);

    elements.acceptButton.click();
    expect(isDialogOpen(elements.confirmDialog)).toBe(true);
    expect(elements.confirmMessage.textContent).toBe(
      `确认以 ${formatInteger(offer)} 成交吗？`,
    );

    dialogButton(elements.confirmDialog, 'confirm-cancel').click();
    expect(isDialogOpen(elements.confirmDialog)).toBe(false);
    expect(JSON.stringify(engine.snapshot())).toBe(before);
    expect(engine.state).toBe('OPENING');
  });

  it('确认接受报价后进入结算态并锁定界面', () => {
    const { engine, elements } = setup();
    clickBox(elements, 2);
    clickBox(elements, 1);
    const offer = engine.snapshot().offer!;
    const openedAmount = engine.snapshot().boxes[0].amount!;
    const playerAmount = (engine as any)._playerAmount as number;

    elements.acceptButton.click();
    dialogButton(elements.confirmDialog, 'confirm-ok').click();

    expect(isDialogOpen(elements.confirmDialog)).toBe(false);
    expect(engine.state).toBe('GAME_OVER');
    expect(isDialogOpen(elements.settlementDialog)).toBe(true);
    expect(elements.settlement.dealt.textContent).toBe('是（接受报价）');
    expect(elements.settlement['deal-round'].textContent).toBe('第 1 轮');
    expect(elements.settlement.winnings.textContent).toBe(formatAmount(offer * 100));
    expect(elements.settlement.player.textContent).toBe(formatAmount(playerAmount));
    expect(elements.settlement['profit-loss'].textContent).toBe(
      formatProfitLoss(offer * 100 - playerAmount),
    );
    expect(elements.settlement.highest.textContent).toBe(formatInteger(offer));
    expect(elements.settlementOffers.textContent).toContain('暂无（未完成任何轮次）');
    const snap = engine.snapshot();
    expect(elements.acceptButton.disabled).toBe(true);
    expect(elements.offerCard.dataset.active).toBe('false');
    expect(elements.info.offer.textContent).toBe('—');
    expect(elements.info.expectation.textContent).toBe('—');
    expect(elements.hint.textContent).toContain('本局已结束');
    expect(elements.hint.textContent).toContain(formatAmount(offer * 100));
    expect(elements.hint.textContent).toContain('盈亏');

    const unopened = snap.boxes.filter((box) => !box.opened);
    for (const box of unopened) {
      const button = boxButton(elements, box.boxId);
      expect(button.disabled).toBe(true);
      expect(button.dataset.state).toBe('locked');
      expect(button.textContent).toBe(String(box.boxId));
    }
    const openedButton = boxButton(elements, 1);
    expect(openedButton.disabled).toBe(true);
    expect(openedButton.dataset.state).toBe('opened');
    expect(openedButton.textContent).toBe(formatAmount(openedAmount));

    const playerCell = elements.prizeBoard.querySelector<HTMLElement>(
      '[data-state="player"]',
    );
    expect(playerCell).not.toBeNull();
    expect(playerCell?.dataset.amount).toBe(String(playerAmount));
    const openedCells = elements.prizeBoard.querySelectorAll('[data-state="opened"]');
    expect(openedCells).toHaveLength(1);
  });

  it('第 6 轮首开前接受禁用，首开后启用并可发起终局决策', () => {
    const { engine, elements } = setup();
    clickBox(elements, 1);
    openCount(elements, 23);
    expect(engine.roundNumber).toBe(5);
    expect(engine.snapshot().roundComplete).toBe(true);
    expect(elements.nextRoundButton.hidden).toBe(false);
    elements.nextRoundButton.click();

    expect(engine.roundNumber).toBe(6);
    expect(elements.info.ratio.textContent).toBe('80%');
    expect(elements.acceptButton.disabled).toBe(true);
    expect(elements.offerCard.dataset.active).toBe('false');
    expect(elements.historyDialogList.querySelectorAll('li')).toHaveLength(5);
    expect(elements.hint.textContent).toContain('第 6 轮');

    openCount(elements, 1);
    expect(engine.openedThisRound).toBe(1);
    expect(elements.acceptButton.disabled).toBe(false);
    expect(elements.offerCard.dataset.active).toBe('true');
    expect(elements.hint.textContent).toContain('最后 1 个箱子');

    const lastButton = Array.from(
      elements.boxGrid.querySelectorAll<HTMLButtonElement>('button[data-box-id]'),
    ).find((button) => !button.disabled)!;
    const before = JSON.stringify(engine.snapshot());
    lastButton.click();
    expect(JSON.stringify(engine.snapshot())).toBe(before);
    expect(engine.state).toBe('OPENING');
    expect(isDialogOpen(elements.finalDialog)).toBe(true);
    expect(elements.finalOffer.textContent).toBe(
      `当前报价：${formatInteger(engine.snapshot().offer!)}`,
    );
  });

  it('三栏布局：金额板在左、箱子在中、信息区在右', () => {
    setup();
    expect(document.querySelectorAll('.panel')).toHaveLength(0);
    const layout = document.querySelector<HTMLElement>('.layout')!;
    expect(layout.children).toHaveLength(4);
    const hint = layout.children[0];
    const left = layout.children[1];
    const center = layout.children[2];
    const right = layout.children[3];
    expect(hint.id).toBe('hint');
    expect(left.classList.contains('layout-left')).toBe(true);
    expect(left.querySelector('#prize-board')).not.toBeNull();
    expect(left.querySelector('#box-grid')).toBeNull();
    expect(center.classList.contains('layout-center')).toBe(true);
    expect(center.querySelector('#box-grid')).not.toBeNull();
    expect(center.querySelector('.panel')).toBeNull();
    expect(center.querySelector('#prize-board')).toBeNull();
    expect(right.classList.contains('layout-right')).toBe(true);
    expect(right.querySelector('[data-info="offer"]')).not.toBeNull();
  });

  it('终局决定选择接受报价走二次确认，取消不改变状态', () => {
    const { engine, elements } = setup();
    advanceToFinalDecision(elements, engine);
    const before = JSON.stringify(engine.snapshot());

    dialogButton(elements.finalDialog, 'final-accept').click();
    expect(isDialogOpen(elements.finalDialog)).toBe(false);
    expect(isDialogOpen(elements.confirmDialog)).toBe(true);
    expect(elements.confirmMessage.textContent).toBe(
      `确认以 ${formatInteger(engine.snapshot().offer!)} 成交吗？`,
    );

    dialogButton(elements.confirmDialog, 'confirm-cancel').click();
    expect(isDialogOpen(elements.confirmDialog)).toBe(false);
    expect(JSON.stringify(engine.snapshot())).toBe(before);
    expect(engine.state).toBe('OPENING');
    expect(engine.finalDecisionAvailable).toBe(true);
    expect(isDialogOpen(elements.settlementDialog)).toBe(false);
    expect(elements.acceptButton.disabled).toBe(false);
    expect(elements.offerCard.dataset.active).toBe('true');
  });

  it('终局决定接受报价确认成交并展示结算弹窗', () => {
    const { engine, elements } = setup();
    advanceToFinalDecision(elements, engine);
    const snap = engine.snapshot();
    const offer = snap.offer!;
    const playerAmount = (engine as any)._playerAmount as number;

    dialogButton(elements.finalDialog, 'final-accept').click();
    dialogButton(elements.confirmDialog, 'confirm-ok').click();

    expect(engine.state).toBe('GAME_OVER');
    expect(isDialogOpen(elements.confirmDialog)).toBe(false);
    expect(isDialogOpen(elements.finalDialog)).toBe(false);
    expect(isDialogOpen(elements.settlementDialog)).toBe(true);
    expect(elements.settlement.dealt.textContent).toBe('是（接受报价）');
    expect(elements.settlement['deal-round'].textContent).toBe('第 6 轮');
    expect(elements.settlement.winnings.textContent).toBe(formatAmount(offer * 100));
    expect(elements.settlement.player.textContent).toBe(formatAmount(playerAmount));
    const profitLoss = offer * 100 - playerAmount;
    expect(elements.settlement['profit-loss'].textContent).toBe(
      formatProfitLoss(profitLoss),
    );
    expect(elements.settlement['profit-loss'].dataset.tone).toBe(
      profitLoss > 0 ? 'profit' : profitLoss < 0 ? 'loss' : 'neutral',
    );
    expect(elements.settlement.highest.textContent).toBe(formatInteger(snap.highestOffer!));
    const offers = elements.settlementOffers.querySelectorAll('li');
    expect(offers).toHaveLength(5);
    expect(offers[0].children[0].textContent).toBe('第 1 轮（20%）');
    expect(offers[4].children[0].textContent).toBe('第 5 轮（68%）');
    expect(elements.settlementOffers.textContent).not.toContain('暂无');
  });

  it('终局决定确认开箱直接结算玩家箱真实金额', () => {
    const { engine, elements } = setup();
    advanceToFinalDecision(elements, engine);
    const lastBox = engine.snapshot().boxes.find((box) => !box.opened)!;
    const lastAmount = (engine as any)._boxValues.get(lastBox.boxId) as number;
    const playerAmount = (engine as any)._playerAmount as number;
    const highestBefore = engine.highestOffer;

    dialogButton(elements.finalDialog, 'final-open').click();

    expect(isDialogOpen(elements.finalDialog)).toBe(false);
    expect(engine.state).toBe('GAME_OVER');
    expect(isDialogOpen(elements.settlementDialog)).toBe(true);
    expect(elements.settlement.dealt.textContent).toBe('否（终局开箱）');
    expect(elements.settlement['deal-round'].textContent).toBe('无');
    expect(elements.settlement.winnings.textContent).toBe(formatAmount(playerAmount));
    expect(elements.settlement.player.textContent).toBe(formatAmount(playerAmount));
    expect(elements.settlement['profit-loss'].textContent).toBe('持平 0');
    expect(elements.settlement['profit-loss'].dataset.tone).toBe('neutral');
    expect(elements.settlement.highest.textContent).toBe(formatInteger(highestBefore!));
    expect(elements.settlementOffers.querySelectorAll('li')).toHaveLength(5);

    const finalSnap = engine.snapshot();
    expect(finalSnap.boxes.every((box) => box.opened)).toBe(true);
    expect(finalSnap.boxes.find((box) => box.boxId === lastBox.boxId)?.amount).toBe(
      lastAmount,
    );
    const allBoxButtons = elements.boxGrid.querySelectorAll<HTMLButtonElement>(
      'button[data-box-id]',
    );
    expect(allBoxButtons).toHaveLength(25);
    allBoxButtons.forEach((button) => {
      expect(button.disabled).toBe(true);
      expect(button.dataset.state).toBe('opened');
    });
    const playerCell = elements.prizeBoard.querySelector<HTMLElement>(
      '[data-state="player"]',
    );
    expect(playerCell?.dataset.amount).toBe(String(playerAmount));
    expect(elements.prizeBoard.querySelectorAll('[data-state="opened"]')).toHaveLength(25);
  });

  it('结算弹窗关闭保留结算态，主界面再来一局可重置', () => {
    const { engine, elements } = setup();
    clickBox(elements, 4);
    clickBox(elements, 1);
    elements.acceptButton.click();
    dialogButton(elements.confirmDialog, 'confirm-ok').click();
    expect(engine.state).toBe('GAME_OVER');
    expect(isDialogOpen(elements.settlementDialog)).toBe(true);

    dialogButton(elements.settlementDialog, 'settlement-close').click();
    expect(isDialogOpen(elements.settlementDialog)).toBe(false);
    expect(engine.state).toBe('GAME_OVER');
    expect(elements.hint.textContent).toContain('本局已结束');

    elements.newGameButton.click();
    expectFreshGame(elements, engine);
  });

  it('结算弹窗内再来一局与对局中途再来一局均可完全重置', () => {
    const first = setup();
    advanceToFinalDecision(first.elements, first.engine);
    dialogButton(first.elements.finalDialog, 'final-open').click();
    expect(isDialogOpen(first.elements.settlementDialog)).toBe(true);
    dialogButton(first.elements.settlementDialog, 'settlement-new-game').click();
    expect(isDialogOpen(first.elements.settlementDialog)).toBe(false);
    expectFreshGame(first.elements, first.engine);

    const second = setup();
    clickBox(second.elements, 5);
    clickBox(second.elements, 1);
    expect(second.engine.state).toBe('OPENING');
    second.elements.newGameButton.click();
    expectFreshGame(second.elements, second.engine);
  });
});
