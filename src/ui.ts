import {
  BOX_COUNT,
  PRIZES,
  PRIZE_BOARD_COLUMNS,
  PRIZE_BOARD_ROWS,
} from './config';
import { formatAmount } from './engine';

export type InfoField = 'expectation' | 'ratio' | 'offer' | 'highest';

export type SettlementField =
  | 'dealt'
  | 'deal-round'
  | 'winnings'
  | 'player'
  | 'profit-loss'
  | 'highest';

export interface AppElements {
  hint: HTMLParagraphElement;
  prizeBoard: HTMLDivElement;
  boxGrid: HTMLDivElement;
  info: Record<InfoField, HTMLElement>;
  offerCard: HTMLDivElement;
  advicePanel: HTMLElement;
  adviceText: HTMLParagraphElement;
  adviceProb: HTMLSpanElement;
  startScreen: HTMLElement;
  startButton: HTMLButtonElement;
  startRulesHost: HTMLElement;
  historyButton: HTMLButtonElement;
  rulesButton: HTMLButtonElement;
  cornerMenu: HTMLElement;
  cornerMenuToggle: HTMLButtonElement;
  cornerMenuList: HTMLElement;
  rulesPanel: HTMLElement;
  historyDialog: HTMLDialogElement;
  historyDialogList: HTMLUListElement;
  acceptWrap: HTMLDivElement;
  acceptButton: HTMLButtonElement;
  acceptTip: HTMLSpanElement;
  nextRoundButton: HTMLButtonElement;
  newGameButton: HTMLButtonElement;
  confirmDialog: HTMLDialogElement;
  confirmMessage: HTMLParagraphElement;
  finalDialog: HTMLDialogElement;
  finalOffer: HTMLParagraphElement;
  settlementDialog: HTMLDialogElement;
  settlement: Record<SettlementField, HTMLElement>;
  settlementOffers: HTMLUListElement;
}

function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function buildPrizePanel(): { panel: HTMLElement; board: HTMLDivElement } {
  const panel = createElement('section', 'prize-panel');
  const header = createElement('div', 'panel-header');
  header.append(createElement('h2', 'panel-title', '奖池金额'));

  const board = createElement('div', 'prize-board');
  board.id = 'prize-board';
  for (let row = 0; row < PRIZE_BOARD_ROWS; row++) {
    const rowNode = createElement('div', 'prize-row');
    for (let column = 0; column < PRIZE_BOARD_COLUMNS; column++) {
      const amount = PRIZES[column * PRIZE_BOARD_ROWS + row];
      const cell = createElement('div', 'prize-cell', formatAmount(amount));
      cell.dataset.amount = String(amount);
      cell.dataset.row = String(row);
      cell.dataset.column = String(column);
      rowNode.append(cell);
    }
    board.append(rowNode);
  }
  panel.append(header, board);
  return { panel, board };
}

function buildBoxStage(): { stage: HTMLElement; grid: HTMLDivElement } {
  const stage = createElement('section', 'box-stage');
  const grid = createElement('div', 'box-grid');
  grid.id = 'box-grid';
  for (let id = 1; id <= BOX_COUNT; id++) {
    const button = createElement('button', 'box-button', String(id));
    button.type = 'button';
    button.dataset.boxId = String(id);
    button.setAttribute('aria-label', `箱子 ${id}`);
    grid.append(button);
  }
  stage.append(grid);
  return { stage, grid };
}

function buildInfoPanel(): {
  panel: HTMLElement;
  info: Record<InfoField, HTMLElement>;
  offerCard: HTMLDivElement;
} {
  const panel = createElement('section', 'info-panel');

  const infoGrid = createElement('div', 'info-grid');
  const info = {} as Record<InfoField, HTMLElement>;
  const addRow = (label: string, field: InfoField): void => {
    const row = createElement('div', 'info-row');
    row.append(createElement('span', 'info-label', label));
    const value = createElement('span', 'info-value', '—');
    value.dataset.info = field;
    row.append(value);
    infoGrid.append(row);
    info[field] = value;
  };
  addRow('当前期望', 'expectation');
  addRow('报价比例', 'ratio');
  addRow('最高报价', 'highest');

  const offerCard = createElement('div', 'offer-card');
  offerCard.id = 'offer-card';
  const offerValue = createElement('strong', 'offer-value', '—');
  offerValue.dataset.info = 'offer';
  info.offer = offerValue;
  offerCard.append(createElement('span', 'offer-label', '当前报价'), offerValue);

  panel.append(infoGrid, offerCard);
  return { panel, info, offerCard };
}

function buildAdvicePanel(): {
  panel: HTMLElement;
  text: HTMLParagraphElement;
  prob: HTMLSpanElement;
} {
  const panel = createElement('section', 'advice-panel');
  panel.id = 'advice-panel';
  panel.dataset.tier = 'idle';
  panel.setAttribute('aria-label', '蘑菇猫的建议');

  const head = createElement('div', 'advice-head');
  const title = createElement('span', 'advice-title', '蘑菇猫🐾的建议');
  const prob = createElement('span', 'advice-prob', '');
  prob.id = 'advice-prob';
  head.append(title, prob);

  const text = createElement('p', 'advice-text', '先选择 1 个箱子开局');
  text.id = 'advice-text';
  text.setAttribute('role', 'status');
  panel.append(head, text);
  return { panel, text, prob };
}

function buildHistoryButton(): HTMLButtonElement {
  const button = createElement('button', 'button secondary history-button', '报价记录');
  button.type = 'button';
  button.id = 'history-button';
  button.dataset.action = 'history-open';
  return button;
}

function buildRulesPanel(): HTMLElement {
  const panel = createElement('section', 'rules-panel');
  panel.id = 'rules-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', '规则说明');

  const sections: Array<{ heading?: string; lines: string[] }> = [
    {
      lines: ['你可以随时接受报价获得当前金额'],
    },
    {
      heading: '1. 开局',
      lines: ['选择 1 个箱子作为你的最终金额，其余 25 个金额放进场上箱子内'],
    },
    {
      heading: '2. 开箱与报价',
      lines: [
        '共 6 轮，每轮丢弃 8 / 6 / 4 / 3 / 2 / 2 个箱子',
        '每轮先开 1 个即可接受报价；开满后选择接受报价或进入下一轮',
        '⭐ 报价 = 剩余未开金额平均值 × 本轮比例',
        '每轮比例：20% → 32% → 44% → 56% → 68% → 80%',
      ],
    },
  ];

  for (const { heading, lines } of sections) {
    const section = createElement('section', 'rules-section');
    if (heading) {
      section.append(createElement('h3', 'rules-section-title', heading));
    } else {
      section.classList.add('rules-section-intro');
    }
    for (const line of lines) {
      section.append(createElement('p', 'rules-text', line));
    }
    panel.append(section);
  }
  return panel;
}

function buildHistoryDialog(): {
  dialog: HTMLDialogElement;
  list: HTMLUListElement;
} {
  const dialog = createElement('dialog', 'dialog dialog-wide');
  dialog.id = 'history-dialog';
  dialog.setAttribute('aria-labelledby', 'history-dialog-title');

  const body = createElement('div', 'dialog-form');
  const title = createElement('h2', 'dialog-title', '报价记录');
  title.id = 'history-dialog-title';
  const note = createElement('p', 'dialog-note', '每轮结束时记录的报价。');
  const list = createElement('ul', 'history-list history-dialog-list');
  list.dataset.dialog = 'history-list';
  list.append(createElement('li', 'history-empty', '暂无（完成整轮后记录）'));

  const actions = createElement('div', 'dialog-actions');
  const close = createElement('button', 'button secondary', '关闭');
  close.type = 'button';
  close.dataset.dialogAction = 'history-close';
  actions.append(close);

  body.append(title, note, list, actions);
  dialog.append(body);
  return { dialog, list };
}

function buildConfirmDialog(): {
  dialog: HTMLDialogElement;
  message: HTMLParagraphElement;
} {
  const dialog = createElement('dialog', 'dialog');
  dialog.id = 'confirm-dialog';
  dialog.setAttribute('aria-labelledby', 'confirm-dialog-title');

  const body = createElement('div', 'dialog-form');

  const title = createElement('h2', 'dialog-title', '确认成交');
  title.id = 'confirm-dialog-title';
  const message = createElement('p', 'dialog-message', '确认接受当前报价吗？');
  message.dataset.dialog = 'confirm-message';

  const actions = createElement('div', 'dialog-actions');
  const cancel = createElement('button', 'button secondary', '取消');
  cancel.type = 'button';
  cancel.dataset.dialogAction = 'confirm-cancel';
  const confirm = createElement('button', 'button primary', '确认成交');
  confirm.type = 'button';
  confirm.dataset.dialogAction = 'confirm-ok';
  actions.append(cancel, confirm);

  body.append(title, message, actions);
  dialog.append(body);
  return { dialog, message };
}

function buildFinalDialog(): {
  dialog: HTMLDialogElement;
  offer: HTMLParagraphElement;
} {
  const dialog = createElement('dialog', 'dialog');
  dialog.id = 'final-dialog';
  dialog.setAttribute('aria-labelledby', 'final-dialog-title');

  const body = createElement('div', 'dialog-form');

  const title = createElement('h2', 'dialog-title', '终局决定');
  title.id = 'final-dialog-title';
  const offer = createElement('p', 'dialog-message', '当前报价：—');
  offer.dataset.dialog = 'final-offer';
  const note = createElement(
    'p',
    'dialog-note',
    '场上只剩最后 1 个箱子：接受报价立即成交，或确认开箱直接结算你的隐藏玩家箱。',
  );

  const actions = createElement('div', 'dialog-actions');
  const accept = createElement('button', 'button secondary', '接受报价');
  accept.type = 'button';
  accept.dataset.dialogAction = 'final-accept';
  const open = createElement('button', 'button primary', '确认开箱');
  open.type = 'button';
  open.dataset.dialogAction = 'final-open';
  actions.append(accept, open);

  body.append(title, offer, note, actions);
  dialog.append(body);
  return { dialog, offer };
}

function buildSettlementDialog(): {
  dialog: HTMLDialogElement;
  settlement: Record<SettlementField, HTMLElement>;
  offers: HTMLUListElement;
} {
  const dialog = createElement('dialog', 'dialog dialog-wide');
  dialog.id = 'settlement-dialog';
  dialog.setAttribute('aria-labelledby', 'settlement-dialog-title');

  const body = createElement('div', 'dialog-form');
  const title = createElement('h2', 'dialog-title', '本局结算');
  title.id = 'settlement-dialog-title';

  const grid = createElement('dl', 'settlement-grid');
  const settlement = {} as Record<SettlementField, HTMLElement>;
  const addRow = (label: string, field: SettlementField): void => {
    const item = createElement('div', 'settlement-item');
    item.append(createElement('dt', 'settlement-label', label));
    const value = createElement('dd', 'settlement-value', '—');
    value.dataset.settlement = field;
    item.append(value);
    grid.append(item);
    settlement[field] = value;
  };
  addRow('是否成交', 'dealt');
  addRow('成交轮次', 'deal-round');
  addRow('获得金额', 'winnings');
  addRow('玩家箱真实金额', 'player');
  addRow('盈亏对比', 'profit-loss');
  addRow('最高报价', 'highest');

  const subtitle = createElement('h3', 'settlement-subtitle', '报价记录');
  const offers = createElement('ul', 'history-list settlement-offers');
  offers.dataset.settlement = 'offers';
  offers.append(createElement('li', 'history-empty', '暂无（未完成任何轮次）'));

  const actions = createElement('div', 'dialog-actions');
  const close = createElement('button', 'button secondary', '关闭');
  close.type = 'button';
  close.dataset.dialogAction = 'settlement-close';
  const newGame = createElement('button', 'button primary', '再来一局');
  newGame.type = 'button';
  newGame.dataset.dialogAction = 'settlement-new-game';
  actions.append(close, newGame);

  body.append(title, grid, subtitle, offers, actions);
  dialog.append(body);
  return { dialog, settlement, offers };
}

/** 构建静态 UI 骨架并挂载到 root，返回后续接入引擎所需的元素引用。 */
export function createApp(root: HTMLElement): AppElements {
  root.replaceChildren();
  root.classList.add('stage-viewport');

  const shell = createElement('div', 'app-shell');
  shell.dataset.screen = 'start';
  shell.dataset.intro = 'pending';

  const header = createElement('header', 'app-header');
  const titleWrap = createElement('div', 'app-title-wrap');
  titleWrap.append(
    createElement('h1', 'app-title', 'Gambling Box'),
    createElement('p', 'app-subtitle', '6 轮开箱 · 随时接受报价'),
  );
  header.append(titleWrap);

  const hint = createElement('p', 'hint-bar', '请选择 1 个箱子');
  hint.id = 'hint';
  hint.setAttribute('role', 'status');

  const prize = buildPrizePanel();
  const box = buildBoxStage();
  const info = buildInfoPanel();
  const advice = buildAdvicePanel();
  const historyButton = buildHistoryButton();
  const rulesPanel = buildRulesPanel();

  const rulesButton = createElement('button', 'button secondary rules-button', '阅读规则');
  rulesButton.type = 'button';
  rulesButton.id = 'rules-button';
  rulesButton.dataset.action = 'rules';
  rulesButton.setAttribute('aria-expanded', 'false');

  const cornerMenuToggle = createElement('button', 'corner-menu-toggle', '☰');
  cornerMenuToggle.type = 'button';
  cornerMenuToggle.id = 'corner-menu-toggle';
  cornerMenuToggle.setAttribute('aria-haspopup', 'true');
  cornerMenuToggle.setAttribute('aria-expanded', 'false');
  cornerMenuToggle.setAttribute('aria-label', '展开功能菜单');

  const cornerMenuList = createElement('div', 'corner-menu-list');
  cornerMenuList.id = 'corner-menu-list';
  cornerMenuList.hidden = true;
  cornerMenuList.append(historyButton, rulesButton);

  const cornerMenu = createElement('div', 'corner-menu');
  cornerMenu.id = 'corner-menu';
  cornerMenu.append(cornerMenuToggle, cornerMenuList);

  const actions = createElement('div', 'actions');
  const acceptWrap = createElement('div', 'accept-wrap');
  acceptWrap.dataset.locked = 'true';
  acceptWrap.dataset.tip = 'true';
  const acceptButton = createElement('button', 'button primary', '接受报价');
  acceptButton.type = 'button';
  acceptButton.id = 'accept-button';
  acceptButton.dataset.action = 'accept';
  acceptButton.disabled = true;
  const acceptTip = createElement(
    'span',
    'accept-tip',
    '先打开 1 个箱子',
  );
  acceptTip.id = 'accept-tip';
  acceptTip.setAttribute('role', 'tooltip');
  acceptWrap.append(acceptButton, acceptTip);
  const nextRoundButton = createElement('button', 'button secondary next-round-button', '进入下一轮');
  nextRoundButton.type = 'button';
  nextRoundButton.id = 'next-round-button';
  nextRoundButton.dataset.action = 'next-round';
  nextRoundButton.hidden = true;
  const newGameButton = createElement('button', 'button secondary', '重新开始？');
  newGameButton.type = 'button';
  newGameButton.id = 'new-game-button';
  newGameButton.dataset.action = 'new-game';
  actions.append(acceptWrap, nextRoundButton, newGameButton);

  const left = createElement('aside', 'layout-left');
  left.append(prize.panel);
  const center = createElement('section', 'layout-center');
  center.append(box.stage);
  const right = createElement('aside', 'layout-right');
  right.append(info.panel, advice.panel, actions, rulesPanel);

  const layout = createElement('main', 'layout');
  layout.append(hint, left, center, right);

  const startScreen = createElement('section', 'start-screen');
  startScreen.id = 'start-screen';
  const startContent = createElement('div', 'start-content');
  startContent.append(
    createElement('h1', 'start-title', 'Gambling Box'),
    createElement('p', 'start-tagline', '26 个金额 · 6 轮开箱 · 随时接受报价'),
  );
  const startButton = createElement('button', 'button primary start-button', '开始游戏');
  startButton.type = 'button';
  startButton.id = 'start-button';
  startButton.dataset.action = 'start';
  startContent.append(startButton);
  const startRulesHost = createElement('div', 'start-rules');
  startRulesHost.id = 'start-rules';
  startScreen.append(startContent, startRulesHost);

  const confirm = buildConfirmDialog();
  const finalChoice = buildFinalDialog();
  const historyDialog = buildHistoryDialog();
  const settlement = buildSettlementDialog();

  shell.append(
    startScreen,
    header,
    layout,
    cornerMenu,
    confirm.dialog,
    finalChoice.dialog,
    historyDialog.dialog,
    settlement.dialog,
  );
  root.append(shell);

  return {
    hint,
    prizeBoard: prize.board,
    boxGrid: box.grid,
    info: info.info,
    offerCard: info.offerCard,
    advicePanel: advice.panel,
    adviceText: advice.text,
    adviceProb: advice.prob,
    startScreen,
    startButton,
    startRulesHost,
    historyButton,
    rulesButton,
    cornerMenu,
    cornerMenuToggle,
    cornerMenuList,
    rulesPanel,
    acceptWrap,
    acceptButton,
    acceptTip,
    nextRoundButton,
    newGameButton,
    confirmDialog: confirm.dialog,
    confirmMessage: confirm.message,
    finalDialog: finalChoice.dialog,
    finalOffer: finalChoice.offer,
    historyDialog: historyDialog.dialog,
    historyDialogList: historyDialog.list,
    settlementDialog: settlement.dialog,
    settlement: settlement.settlement,
    settlementOffers: settlement.offers,
  };
}
