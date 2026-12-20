// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { GameApp } from '../src/app';
import { GameEngine, formatAmount, formatInteger } from '../src/engine';
import { createApp, type AppElements } from '../src/ui';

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
    const next = Array.from(
      elements.boxGrid.querySelectorAll<HTMLButtonElement>('button[data-box-id]'),
    ).find((button) => !button.disabled);
    if (!next) {
      throw new Error('没有可点击的箱子');
    }
    next.click();
  }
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
    expect(elements.hint.textContent).toBe('请选择 1 个箱子作为你的隐藏玩家箱。');

    const buttons = elements.boxGrid.querySelectorAll<HTMLButtonElement>(
      'button[data-box-id]',
    );
    expect(buttons).toHaveLength(25);
    buttons.forEach((button, index) => {
      expect(button.textContent).toBe(String(index + 1));
      expect(button.disabled).toBe(false);
      expect(button.dataset.state).toBe('idle');
    });

    expect(elements.info.round.textContent).toBe('—');
    expect(elements.info.progress.textContent).toBe('—');
    expect(elements.info.expectation.textContent).toBe('—');
    expect(elements.info.ratio.textContent).toBe('—');
    expect(elements.info.offer.textContent).toBe('—');
    expect(elements.info.highest.textContent).toBe('—');
    expect(elements.offerCard.dataset.active).toBe('false');
    expect(elements.acceptButton.disabled).toBe(true);
    expect(elements.newGameButton.disabled).toBe(true);

    const cells = elements.prizeBoard.querySelectorAll<HTMLElement>('.prize-cell');
    expect(cells).toHaveLength(26);
    cells.forEach((cell) => expect(cell.dataset.state).toBe('available'));
    expect(elements.historyList.querySelectorAll('li')).toHaveLength(1);
    expect(elements.historyList.textContent).toContain('暂无');
  });

  it('选箱后进入第 1 轮并展示开局期望与报价', () => {
    const { engine, elements } = setup();
    clickBox(elements, 7);
    expect(engine.state).toBe('OPENING');
    expect(engine.selectedBoxId).toBe(7);
    expect(elements.info.round.textContent).toBe('1 / 6');
    expect(elements.info.progress.textContent).toBe('0 / 8');
    expect(elements.info.expectation.textContent).toBe('131,478');
    expect(elements.info.ratio.textContent).toBe('20%');
    expect(elements.info.offer.textContent).toBe('26,296');
    expect(elements.info.highest.textContent).toBe('—');
    expect(elements.offerCard.dataset.active).toBe('false');
    expect(elements.acceptButton.disabled).toBe(true);
    expect(elements.hint.textContent).toContain('第 1 轮');
    expect(elements.hint.textContent).toContain('至少开 1 个箱子');

    const buttons = elements.boxGrid.querySelectorAll<HTMLButtonElement>(
      'button[data-box-id]',
    );
    buttons.forEach((button) => {
      expect(button.disabled).toBe(false);
      expect(button.dataset.state).toBe('idle');
    });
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
    expect(elements.info.progress.textContent).toBe('1 / 8');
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
    expect(elements.historyList.textContent).toContain('暂无');
  });

  it('已开箱与禁用的箱子点击不改变状态', () => {
    const { engine, elements } = setup();
    clickBox(elements, 2);
    clickBox(elements, 1);
    const before = JSON.stringify(engine.snapshot());
    clickBox(elements, 1);
    expect(JSON.stringify(engine.snapshot())).toBe(before);
  });

  it('开满本轮目标自动进入下一轮并写入轮末报价历史', () => {
    const { engine, elements } = setup();
    clickBox(elements, 1);
    openCount(elements, 8);
    const snap = engine.snapshot();

    expect(snap.roundNumber).toBe(2);
    expect(snap.openedThisRound).toBe(0);
    expect(elements.info.round.textContent).toBe('2 / 6');
    expect(elements.info.progress.textContent).toBe('0 / 6');
    expect(elements.info.ratio.textContent).toBe('32%');
    expect(elements.info.offer.textContent).toBe(formatInteger(snap.offer!));
    expect(elements.offerCard.dataset.active).toBe('false');
    expect(elements.acceptButton.disabled).toBe(true);
    expect(elements.hint.textContent).toContain('第 2 轮');

    const items = elements.historyList.querySelectorAll('li');
    expect(items).toHaveLength(1);
    expect(items[0].children).toHaveLength(2);
    expect(items[0].children[0].textContent).toBe('第 1 轮（20%）');
    expect(items[0].children[1].textContent).toBe(
      formatInteger(snap.roundEndOffers[0].offer),
    );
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
    const snap = engine.snapshot();
    expect(elements.acceptButton.disabled).toBe(true);
    expect(elements.offerCard.dataset.active).toBe('false');
    expect(elements.info.offer.textContent).toBe('—');
    expect(elements.info.expectation.textContent).toBe('—');
    expect(elements.hint.textContent).toContain('本局已结束');
    expect(elements.hint.textContent).toContain(formatAmount(offer * 100));
    expect(elements.hint.textContent).toContain(formatAmount(playerAmount));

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

  it('第 6 轮首开前接受禁用，首开后启用，最后 1 箱暂不直接开箱', () => {
    const { engine, elements } = setup();
    clickBox(elements, 1);
    openCount(elements, 23);

    expect(engine.roundNumber).toBe(6);
    expect(elements.info.round.textContent).toBe('6 / 6');
    expect(elements.info.progress.textContent).toBe('0 / 2');
    expect(elements.info.ratio.textContent).toBe('80%');
    expect(elements.acceptButton.disabled).toBe(true);
    expect(elements.offerCard.dataset.active).toBe('false');
    expect(elements.historyList.querySelectorAll('li')).toHaveLength(5);
    expect(elements.hint.textContent).toContain('第 6 轮');

    openCount(elements, 1);
    expect(engine.openedThisRound).toBe(1);
    expect(elements.info.progress.textContent).toBe('1 / 2');
    expect(elements.acceptButton.disabled).toBe(false);
    expect(elements.offerCard.dataset.active).toBe('true');
    expect(elements.hint.textContent).toContain('只剩最后 1 个');

    const lastButton = Array.from(
      elements.boxGrid.querySelectorAll<HTMLButtonElement>('button[data-box-id]'),
    ).find((button) => !button.disabled)!;
    const before = JSON.stringify(engine.snapshot());
    lastButton.click();
    expect(JSON.stringify(engine.snapshot())).toBe(before);
    expect(engine.state).toBe('OPENING');
    expect(elements.finalDialog.hasAttribute('open')).toBe(false);
  });
});
