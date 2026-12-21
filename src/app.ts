import {
  ActionStatus,
  GameEngine,
  formatAmount,
  formatInteger,
  formatRatio,
  type GameSnapshot,
  type RoundEndOffer,
  type Settlement,
} from './engine';
import { HIGH_VALUE_THRESHOLD_CENTS } from './config';
import { getMushroomAdvice } from './advisor';
import { createApp, type AppElements } from './ui';

export function formatProfitLoss(profitLoss: number): string {
  if (profitLoss > 0) {
    return `赚 +${formatAmount(profitLoss)}`;
  }
  if (profitLoss < 0) {
    return `亏 -${formatAmount(-profitLoss)}`;
  }
  return '持平 0';
}

export class GameApp {
  private readonly engine: GameEngine;
  private readonly elements: AppElements;
  private readonly boxButtons = new Map<number, HTMLButtonElement>();
  private readonly prizeCells = new Map<number, HTMLElement>();
  private readonly confirmCancelButton: HTMLButtonElement;
  private readonly confirmOkButton: HTMLButtonElement;
  private readonly finalAcceptButton: HTMLButtonElement;
  private readonly finalOpenButton: HTMLButtonElement;
  private readonly settlementCloseButton: HTMLButtonElement;
  private readonly settlementNewGameButton: HTMLButtonElement;
  private readonly historyButton: HTMLButtonElement;
  private readonly historyCloseButton: HTMLButtonElement;
  private readonly gameRulesHost: HTMLElement;
  private started = false;
  private introShown = false;

  constructor(engine: GameEngine, elements: AppElements) {
    this.engine = engine;
    this.elements = elements;
    this.gameRulesHost = elements.rulesPanel.parentElement!;
    this.collectElements();
    this.confirmCancelButton = this.findDialogButton(
      elements.confirmDialog,
      'confirm-cancel',
    );
    this.confirmOkButton = this.findDialogButton(elements.confirmDialog, 'confirm-ok');
    this.finalAcceptButton = this.findDialogButton(elements.finalDialog, 'final-accept');
    this.finalOpenButton = this.findDialogButton(elements.finalDialog, 'final-open');
    this.settlementCloseButton = this.findDialogButton(
      elements.settlementDialog,
      'settlement-close',
    );
    this.settlementNewGameButton = this.findDialogButton(
      elements.settlementDialog,
      'settlement-new-game',
    );
    this.historyButton = elements.historyButton;
    this.historyCloseButton = this.findDialogButton(
      elements.historyDialog,
      'history-close',
    );
    this.bindEvents();
    this.refresh();
  }

  refresh(): void {
    const snapshot = this.engine.snapshot();
    this.renderHint(snapshot);
    this.renderInfo(snapshot);
    this.renderAdvice(snapshot);
    this.renderBoxes(snapshot);
    this.renderPrizeBoard(snapshot);
    this.renderOfferList(
      this.elements.historyDialogList,
      snapshot.roundEndOffers,
      '暂无（完成整轮后记录）',
    );

    const locked = !snapshot.canAcceptOffer;
    this.elements.acceptButton.disabled = locked;
    this.elements.acceptWrap.dataset.locked = String(locked);
    this.elements.acceptWrap.dataset.tip = String(
      locked && snapshot.state !== 'GAME_OVER',
    );
    delete this.elements.acceptWrap.dataset.showTip;
    this.elements.nextRoundButton.hidden = !snapshot.roundComplete;
  }

  private collectElements(): void {
    for (const button of this.elements.boxGrid.querySelectorAll<HTMLButtonElement>(
      'button[data-box-id]',
    )) {
      const boxId = Number(button.dataset.boxId);
      if (Number.isInteger(boxId)) {
        this.boxButtons.set(boxId, button);
      }
    }
    for (const cell of this.elements.prizeBoard.querySelectorAll<HTMLElement>(
      '[data-amount]',
    )) {
      const amount = Number(cell.dataset.amount);
      if (Number.isInteger(amount)) {
        this.prizeCells.set(amount, cell);
      }
    }
  }

  private bindEvents(): void {
    this.elements.boxGrid.addEventListener('click', (event) => this.handleBoxClick(event));
    this.elements.acceptButton.addEventListener('click', () => this.handleAcceptClick());
    this.elements.acceptWrap.addEventListener('click', () =>
      this.handleAcceptWrapClick(),
    );
    this.elements.newGameButton.addEventListener('click', () => this.handleNewGame());
    this.elements.nextRoundButton.addEventListener('click', () => this.handleNextRound());
    this.confirmCancelButton.addEventListener('click', () =>
      this.closeDialog(this.elements.confirmDialog),
    );
    this.confirmOkButton.addEventListener('click', () => this.handleConfirmAccept());
    this.finalAcceptButton.addEventListener('click', () => this.handleFinalAccept());
    this.finalOpenButton.addEventListener('click', () => this.handleFinalOpen());
    this.settlementCloseButton.addEventListener('click', () =>
      this.closeDialog(this.elements.settlementDialog),
    );
    this.settlementNewGameButton.addEventListener('click', () => {
      this.closeDialog(this.elements.settlementDialog);
      this.handleNewGame();
    });
    this.historyButton.addEventListener('click', () => {
      this.closeCornerMenu();
      this.openHistoryDialog();
    });
    this.elements.rulesButton.addEventListener('click', () => {
      this.closeCornerMenu();
      this.toggleRules();
    });
    this.elements.cornerMenuToggle.addEventListener('click', () => this.toggleCornerMenu());
    this.elements.startButton.addEventListener('click', () => this.handleStart());
    this.elements.startScreen.addEventListener('click', () => this.revealIntro());
    document.addEventListener('click', (event) => this.handleDocumentClick(event));
    this.historyCloseButton.addEventListener('click', () =>
      this.closeDialog(this.elements.historyDialog),
    );
  }

  private handleBoxClick(event: Event): void {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const button = target.closest<HTMLButtonElement>('button[data-box-id]');
    if (!button || button.disabled) {
      return;
    }
    const boxId = Number(button.dataset.boxId);
    if (!Number.isInteger(boxId)) {
      return;
    }

    const snapshot = this.engine.snapshot();
    if (snapshot.state === 'SELECT_BOX') {
      if (this.engine.selectPlayerBox(boxId).ok) {
        this.refresh();
      }
      return;
    }
    if (snapshot.state === 'OPENING') {
      const result = this.engine.openBox(boxId);
      if (result.ok) {
        this.refresh();
        return;
      }
      if (result.status === ActionStatus.FINAL_DECISION_REQUIRED) {
        this.showFinalDecisionDialog();
      }
    }
  }

  private handleAcceptClick(): void {
    const snapshot = this.engine.snapshot();
    if (!snapshot.canAcceptOffer || snapshot.offer === null) {
      return;
    }
    this.elements.confirmMessage.textContent = `确认以 ${formatInteger(snapshot.offer)} 成交吗？`;
    this.openDialog(this.elements.confirmDialog);
  }

  private handleAcceptWrapClick(): void {
    const snapshot = this.engine.snapshot();
    if (snapshot.canAcceptOffer || snapshot.state === 'GAME_OVER') {
      return;
    }
    this.elements.hint.textContent = '先打开 1 个箱子';
    this.elements.acceptWrap.dataset.showTip = 'true';
  }

  private handleConfirmAccept(): void {
    this.closeDialog(this.elements.confirmDialog);
    const result = this.engine.acceptOffer(true);
    if (result.ok) {
      this.refresh();
      if (result.settlement) {
        this.showSettlementDialog(result.settlement);
      }
    }
  }

  private showFinalDecisionDialog(): void {
    const snapshot = this.engine.snapshot();
    if (!snapshot.finalDecisionAvailable || snapshot.offer === null) {
      return;
    }
    this.elements.finalOffer.textContent = `当前报价：${formatInteger(snapshot.offer)}`;
    this.openDialog(this.elements.finalDialog);
  }

  private handleFinalAccept(): void {
    this.closeDialog(this.elements.finalDialog);
    this.handleAcceptClick();
  }

  private handleFinalOpen(): void {
    this.closeDialog(this.elements.finalDialog);
    const snapshot = this.engine.snapshot();
    if (!snapshot.finalDecisionAvailable) {
      return;
    }
    const lastBox = snapshot.boxes.find((box) => !box.opened);
    if (!lastBox) {
      return;
    }
    const result = this.engine.finalOpenAndSettle(lastBox.boxId);
    if (result.ok) {
      this.refresh();
      if (result.settlement) {
        this.showSettlementDialog(result.settlement);
      }
    }
  }

  private handleNextRound(): void {
    if (this.engine.continueToNextRound().ok) {
      this.refresh();
    }
  }

  private handleNewGame(): void {
    this.closeDialog(this.elements.confirmDialog);
    this.closeDialog(this.elements.finalDialog);
    this.closeDialog(this.elements.settlementDialog);
    this.closeDialog(this.elements.historyDialog);
    this.closeCornerMenu();
    this.engine.newGame();
    this.refresh();
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }

  private revealIntro(): void {
    if (this.introShown) {
      return;
    }
    this.introShown = true;
    const shell = this.elements.startScreen.parentElement;
    if (shell) {
      shell.dataset.intro = 'shown';
    }
  }

  private handleStart(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    this.closeRules();
    this.closeCornerMenu();
    const screen = this.elements.startScreen;
    screen.classList.add('is-leaving');
    const shell = screen.parentElement;
    if (shell) {
      shell.dataset.screen = 'game';
    }
    window.setTimeout(() => {
      screen.hidden = true;
      screen.classList.remove('is-leaving');
    }, 460);
  }

  private closeCornerMenu(): void {
    this.elements.cornerMenuList.hidden = true;
    this.elements.cornerMenuToggle.setAttribute('aria-expanded', 'false');
  }

  private toggleCornerMenu(): void {
    const { cornerMenuList, cornerMenuToggle } = this.elements;
    const willOpen = cornerMenuList.hidden;
    if (!willOpen) {
      this.closeCornerMenu();
      return;
    }
    this.closeRules();
    cornerMenuList.hidden = false;
    cornerMenuToggle.setAttribute('aria-expanded', 'true');
  }

  private closeRules(): void {
    const panel = this.elements.rulesPanel;
    panel.hidden = true;
    delete this.elements.startScreen.dataset.rulesOpen;
    delete this.gameRulesHost.dataset.rulesOpen;
    this.elements.rulesButton.dataset.active = 'false';
    this.elements.rulesButton.setAttribute('aria-expanded', 'false');
  }

  private handleDocumentClick(event: MouseEvent): void {
    const target = event.target;
    if (target instanceof Node && !this.elements.cornerMenu.contains(target)) {
      this.closeCornerMenu();
    }
    if (this.elements.rulesPanel.hidden) {
      return;
    }
    if (target instanceof Node && this.elements.rulesButton.contains(target)) {
      return;
    }
    this.closeRules();
  }

  private toggleRules(): void {
    const panel = this.elements.rulesPanel;
    const willOpen = panel.hidden;
    if (!willOpen) {
      this.closeRules();
      return;
    }
    const targetHost = this.started
      ? this.gameRulesHost
      : this.elements.startRulesHost;
    if (panel.parentElement !== targetHost) {
      targetHost.append(panel);
    }
    panel.hidden = false;
    if (this.started) {
      targetHost.dataset.rulesOpen = 'true';
    } else {
      this.elements.startScreen.dataset.rulesOpen = 'true';
    }
    targetHost.scrollTop = 0;
    this.elements.rulesButton.dataset.active = 'true';
    this.elements.rulesButton.setAttribute('aria-expanded', 'true');
  }

  private openHistoryDialog(): void {
    const snapshot = this.engine.snapshot();
    this.renderOfferList(
      this.elements.historyDialogList,
      snapshot.roundEndOffers,
      '暂无（完成整轮后记录）',
    );
    this.openDialog(this.elements.historyDialog);
  }

  private showSettlementDialog(settlement: Settlement): void {
    const fields = this.elements.settlement;
    fields.dealt.textContent = settlement.dealt ? '是（接受报价）' : '否（终局开箱）';
    fields['deal-round'].textContent =
      settlement.dealRound === null ? '无' : `第 ${settlement.dealRound} 轮`;
    fields.winnings.textContent = formatAmount(settlement.winnings);
    fields.player.textContent = formatAmount(settlement.playerBoxAmount);
    fields['profit-loss'].textContent = formatProfitLoss(settlement.profitLoss);
    const tone =
      settlement.profitLoss > 0
        ? 'profit'
        : settlement.profitLoss < 0
          ? 'loss'
          : 'neutral';
    fields['profit-loss'].dataset.tone = tone;
    fields.highest.textContent =
      settlement.highestOffer === null ? '—' : formatInteger(settlement.highestOffer);
    this.renderOfferList(
      this.elements.settlementOffers,
      settlement.roundEndOffers,
      '暂无（未完成任何轮次）',
    );
    this.openDialog(this.elements.settlementDialog);
  }

  private renderHint(snapshot: GameSnapshot): void {
    const { hint } = this.elements;
    if (snapshot.state === 'SELECT_BOX') {
      hint.textContent = '请选择 1 个箱子';
      return;
    }
    if (snapshot.state === 'GAME_OVER') {
      hint.textContent = this.gameOverHint(snapshot);
      return;
    }

    const round = snapshot.roundNumber ?? 1;
    const target = snapshot.roundTarget ?? 0;
    if (snapshot.finalDecisionAvailable) {
      hint.textContent = '第 6 轮：最后 1 个箱子，接受报价或开箱';
      return;
    }
    if (round === snapshot.totalRounds && snapshot.openedThisRound === 0) {
      hint.textContent = '第 6 轮：打开 1 个箱子后可接受报价';
      return;
    }
    if (snapshot.openedThisRound === 0) {
      hint.textContent = `第 ${round} 轮：目标打开 ${target} 个箱子`;
      return;
    }
    if (snapshot.roundComplete) {
      hint.textContent = `第 ${round} 轮：接受报价或进入下一轮`;
      return;
    }
    hint.textContent = `第 ${round} 轮：已开 ${snapshot.openedThisRound}/${target} 个箱子`;
  }

  private gameOverHint(snapshot: GameSnapshot): string {
    const settlement = snapshot.settlement;
    if (!settlement) {
      return '本局已结束。';
    }
    const outcome = settlement.dealt
      ? `接受报价成交${settlement.dealRound !== null ? `（第 ${settlement.dealRound} 轮）` : ''}`
      : '终局开箱';
    return `本局已结束：${outcome}，获得 ${formatAmount(settlement.winnings)}，盈亏 ${formatProfitLoss(settlement.profitLoss)}`;
  }

  private renderInfo(snapshot: GameSnapshot): void {
    const { info, offerCard } = this.elements;
    info.expectation.textContent =
      snapshot.expectation === null ? '—' : formatInteger(snapshot.expectation);
    info.ratio.textContent =
      snapshot.offerRatio === null ? '—' : formatRatio(snapshot.offerRatio);
    info.highest.textContent =
      snapshot.highestOffer === null ? '—' : formatInteger(snapshot.highestOffer);
    info.offer.textContent =
      snapshot.offer === null ? '—' : formatInteger(snapshot.offer);
    offerCard.dataset.active = String(snapshot.canAcceptOffer);
  }

  private renderAdvice(snapshot: GameSnapshot): void {
    const { advicePanel, adviceText, adviceProb } = this.elements;
    const advice = getMushroomAdvice(snapshot);
    if (!advice) {
      advicePanel.dataset.tier = 'idle';
      adviceProb.textContent = '';
      if (snapshot.state === 'SELECT_BOX') {
        adviceText.textContent = '先选择 1 个箱子开局';
      } else if (snapshot.state === 'GAME_OVER') {
        adviceText.textContent = '本局已结束，再来一局吧';
      } else {
        adviceText.textContent = '先开 1 个箱子，蘑菇猫再给建议';
      }
      return;
    }
    advicePanel.dataset.tier = advice.tier;
    adviceText.textContent = advice.text;
    adviceProb.textContent = `高于报价的箱子 ${Math.round(advice.probability * 100)}%`;
  }

  private renderBoxes(snapshot: GameSnapshot): void {
    const clickable =
      snapshot.state === 'SELECT_BOX' ||
      (snapshot.state === 'OPENING' && !snapshot.roundComplete);
    for (const box of snapshot.boxes) {
      const button = this.boxButtons.get(box.boxId);
      if (!button) {
        continue;
      }
      if (box.opened && box.amount !== null) {
        const text = formatAmount(box.amount);
        button.textContent = text;
        button.disabled = true;
        button.dataset.state = 'opened';
        button.dataset.high = String(box.amount >= HIGH_VALUE_THRESHOLD_CENTS);
        button.setAttribute('aria-label', `箱子 ${box.boxId} 已开出 ${text}`);
      } else {
        button.textContent = String(box.boxId);
        button.disabled = !clickable;
        button.dataset.state = clickable ? 'idle' : 'locked';
        delete button.dataset.high;
        button.setAttribute('aria-label', `箱子 ${box.boxId}`);
      }
    }
  }

  private renderPrizeBoard(snapshot: GameSnapshot): void {
    for (const item of snapshot.prizeBoard) {
      const cell = this.prizeCells.get(item.amount);
      if (!cell) {
        continue;
      }
      if (item.isPlayer) {
        cell.dataset.state = 'player';
      } else if (item.opened) {
        cell.dataset.state = 'opened';
      } else {
        cell.dataset.state = 'available';
      }
    }
  }

  private renderOfferList(
    list: HTMLUListElement,
    offers: RoundEndOffer[],
    emptyText: string,
  ): void {
    list.replaceChildren();
    if (offers.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'history-empty';
      empty.textContent = emptyText;
      list.append(empty);
      return;
    }
    for (const record of offers) {
      const item = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = `第 ${record.roundNumber} 轮（${record.ratio.label}）`;
      const value = document.createElement('span');
      value.textContent = formatInteger(record.offer);
      item.append(label, value);
      list.append(item);
    }
  }

  private findDialogButton(
    dialog: HTMLDialogElement,
    action: string,
  ): HTMLButtonElement {
    const button = dialog.querySelector<HTMLButtonElement>(
      `[data-dialog-action="${action}"]`,
    );
    if (!button) {
      throw new Error(`找不到弹窗按钮：${action}`);
    }
    return button;
  }

  private openDialog(dialog: HTMLDialogElement): void {
    if (typeof dialog.showModal === 'function') {
      try {
        dialog.showModal();
        return;
      } catch {
        // 测试环境（jsdom）可能未实现 showModal，降级为 open 属性
      }
    }
    dialog.setAttribute('open', '');
  }

  private closeDialog(dialog: HTMLDialogElement): void {
    if (typeof dialog.close === 'function') {
      try {
        dialog.close();
      } catch {
        // 忽略未打开等异常
      }
    }
    dialog.removeAttribute('open');
  }
}

export function mountGame(
  root: HTMLElement,
  engine: GameEngine = new GameEngine(),
): GameApp {
  return new GameApp(engine, createApp(root));
}
