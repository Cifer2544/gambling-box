from __future__ import annotations

import sys
from decimal import Decimal
from typing import Dict, Optional, Sequence

from PyQt6.QtCore import Qt, pyqtSignal
from PyQt6.QtGui import QColor, QFont
from PyQt6.QtWidgets import (
    QAbstractItemView,
    QApplication,
    QFrame,
    QGridLayout,
    QGroupBox,
    QHBoxLayout,
    QLabel,
    QListWidget,
    QListWidgetItem,
    QMainWindow,
    QMessageBox,
    QPushButton,
    QSizePolicy,
    QVBoxLayout,
    QWidget,
)

from config import BOX_COUNT, GRID_SIZE, PRIZES, PRIZE_BOARD_ROWS
from engine import (
    BoxView,
    GameEngine,
    GameSnapshot,
    PrizeBoardItem,
    RoundEndOffer,
    Settlement,
    format_amount,
    format_integer,
    format_ratio,
)

STYLESHEET = """
QWidget#central {
    background-color: #f4f6fb;
}
QLabel#appTitle {
    color: #0f172a;
    font-size: 26px;
    font-weight: 800;
}
QLabel#appSubtitle {
    color: #64748b;
    font-size: 14px;
    padding-top: 8px;
}
QLabel#hintLabel {
    color: #475569;
    font-size: 14px;
    font-weight: 600;
}
QGroupBox {
    background-color: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    margin-top: 10px;
    padding: 18px 12px 12px 12px;
    color: #334155;
    font-size: 14px;
    font-weight: 700;
}
QGroupBox::title {
    subcontrol-origin: margin;
    subcontrol-position: top left;
    left: 14px;
    padding: 0 4px;
    background-color: #f4f6fb;
}
QLabel#prizeCell {
    background-color: #f1f5f9;
    border-radius: 6px;
    color: #1e293b;
    font-size: 13px;
    font-weight: 600;
    padding: 3px 6px;
}
QLabel#prizeCell[state="opened"] {
    background-color: #e2e8f0;
    color: #94a3b8;
}
QLabel#prizeCell[state="player"] {
    background-color: #fef3c7;
    color: #b45309;
}
QPushButton#boxButton {
    background-color: #ffffff;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    color: #1e293b;
    font-size: 18px;
    font-weight: 700;
}
QPushButton#boxButton:hover {
    background-color: #eff6ff;
    border-color: #3b82f6;
}
QPushButton#boxButton:pressed {
    background-color: #dbeafe;
}
QPushButton#boxButton[state="opened"] {
    background-color: #e2e8f0;
    border-color: #cbd5e1;
    color: #64748b;
    font-size: 15px;
}
QLabel#infoKey {
    color: #64748b;
    font-size: 13px;
    font-weight: 400;
}
QLabel#infoValue {
    color: #0f172a;
    font-size: 16px;
    font-weight: 700;
}
QFrame#offerCard {
    background-color: #eff6ff;
    border: 1px solid #bfdbfe;
    border-radius: 10px;
}
QLabel#offerTitle {
    color: #1d4ed8;
    font-size: 13px;
    font-weight: 600;
}
QLabel#offerValue {
    color: #1d4ed8;
    font-size: 30px;
    font-weight: 800;
}
QListWidget#historyList {
    background-color: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    color: #334155;
    font-size: 13px;
    padding: 6px;
}
QListWidget#historyList::item {
    border-bottom: 1px solid #eef2f7;
    padding: 6px 4px;
}
QPushButton#acceptButton {
    background-color: #2563eb;
    border: none;
    border-radius: 10px;
    color: #ffffff;
    font-size: 16px;
    font-weight: 700;
    padding: 10px 18px;
}
QPushButton#acceptButton:hover {
    background-color: #1d4ed8;
}
QPushButton#acceptButton:disabled {
    background-color: #cbd5e1;
    color: #f1f5f9;
}
QPushButton#newGameButton {
    background-color: #ffffff;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    color: #334155;
    font-size: 16px;
    font-weight: 700;
    padding: 10px 18px;
}
QPushButton#newGameButton:hover {
    background-color: #f1f5f9;
    border-color: #94a3b8;
}
"""


def format_money(value: Optional[Decimal]) -> str:
    """结算/金额展示：整数带千分位，非整数保留两位小数。"""
    if value is None:
        return "-"
    if value == value.to_integral_value():
        return format_integer(int(value))
    return f"{value:,.2f}"


def format_profit_loss(value: Decimal) -> str:
    if value > 0:
        return f"赚 +{format_money(value)}"
    if value < 0:
        return f"亏 -{format_money(-value)}"
    return "持平 0"


def repolish(widget: QWidget) -> None:
    style = widget.style()
    if style is not None:
        style.unpolish(widget)
        style.polish(widget)


class PrizeBoardWidget(QGroupBox):
    def __init__(self, parent: Optional[QWidget] = None) -> None:
        super().__init__("金额板", parent)
        layout = QGridLayout(self)
        layout.setContentsMargins(4, 10, 4, 4)
        layout.setHorizontalSpacing(8)
        layout.setVerticalSpacing(5)

        self.cells: Dict[Decimal, QLabel] = {}
        columns = (PRIZES[:PRIZE_BOARD_ROWS], PRIZES[PRIZE_BOARD_ROWS:])
        for column, amounts in enumerate(columns):
            for row, amount in enumerate(amounts):
                label = QLabel(format_amount(amount))
                label.setObjectName("prizeCell")
                label.setProperty("state", "available")
                label.setAlignment(Qt.AlignmentFlag.AlignCenter)
                label.setMinimumWidth(92)
                label.setMinimumHeight(24)
                label.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Expanding)
                layout.addWidget(label, row, column)
                self.cells[amount] = label
            layout.setColumnStretch(column, 1)
        for row in range(PRIZE_BOARD_ROWS):
            layout.setRowStretch(row, 1)
        self.setSizePolicy(QSizePolicy.Policy.Preferred, QSizePolicy.Policy.Expanding)

    def set_board(self, items: Sequence[PrizeBoardItem]) -> None:
        for item in items:
            label = self.cells[item.amount]
            if item.is_player:
                state = "player"
                strike = True
            elif item.opened:
                state = "opened"
                strike = True
            else:
                state = "available"
                strike = False
            label.setProperty("state", state)
            font = label.font()
            font.setStrikeOut(strike)
            label.setFont(font)
            repolish(label)


class BoxGridWidget(QGroupBox):
    boxClicked = pyqtSignal(int)

    def __init__(self, parent: Optional[QWidget] = None) -> None:
        super().__init__("场上箱子（5×5）", parent)
        layout = QGridLayout(self)
        layout.setContentsMargins(8, 12, 8, 8)
        layout.setSpacing(10)

        self.buttons: Dict[int, QPushButton] = {}
        for index in range(BOX_COUNT):
            box_id = index + 1
            button = QPushButton(str(box_id))
            button.setObjectName("boxButton")
            button.setProperty("state", "idle")
            button.setMinimumSize(64, 52)
            button.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Expanding)
            button.setFocusPolicy(Qt.FocusPolicy.NoFocus)
            button.clicked.connect(lambda _checked=False, bid=box_id: self.boxClicked.emit(bid))
            layout.addWidget(button, index // GRID_SIZE, index % GRID_SIZE)
            self.buttons[box_id] = button
        for index in range(GRID_SIZE):
            layout.setColumnStretch(index, 1)
            layout.setRowStretch(index, 1)
        self.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Expanding)

    def set_boxes(self, boxes: Sequence[BoxView], clickable: bool) -> None:
        for box in boxes:
            button = self.buttons[box.box_id]
            if box.opened and box.amount is not None:
                button.setText(format_amount(box.amount))
                button.setEnabled(False)
                self._set_state(button, "opened")
            else:
                button.setText(str(box.box_id))
                button.setEnabled(clickable)
                self._set_state(button, "idle")

    def _set_state(self, button: QPushButton, state: str) -> None:
        button.setProperty("state", state)
        repolish(button)


class InfoPanel(QGroupBox):
    def __init__(self, parent: Optional[QWidget] = None) -> None:
        super().__init__("游戏信息", parent)
        layout = QGridLayout(self)
        layout.setContentsMargins(4, 10, 4, 4)
        layout.setHorizontalSpacing(16)
        layout.setVerticalSpacing(10)

        self.values: Dict[str, QLabel] = {}
        rows = (
            ("round", "当前轮次"),
            ("progress", "本轮已开 / 目标"),
            ("expectation", "当前期望"),
            ("ratio", "当前报价比例"),
            ("highest", "历史最高报价"),
        )
        for row, (key, title) in enumerate(rows):
            key_label = QLabel(title)
            key_label.setObjectName("infoKey")
            value_label = QLabel("-")
            value_label.setObjectName("infoValue")
            value_label.setAlignment(
                Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter
            )
            layout.addWidget(key_label, row, 0)
            layout.addWidget(value_label, row, 1)
            self.values[key] = value_label

        offer_card = QFrame()
        offer_card.setObjectName("offerCard")
        offer_layout = QVBoxLayout(offer_card)
        offer_layout.setContentsMargins(12, 10, 12, 10)
        offer_layout.setSpacing(2)
        offer_title = QLabel("当前报价")
        offer_title.setObjectName("offerTitle")
        offer_title.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.offer_value = QLabel("-")
        self.offer_value.setObjectName("offerValue")
        self.offer_value.setAlignment(Qt.AlignmentFlag.AlignCenter)
        offer_layout.addWidget(offer_title)
        offer_layout.addWidget(self.offer_value)
        layout.addWidget(offer_card, len(rows), 0, 1, 2)
        layout.setColumnStretch(1, 1)

    def set_info(
        self,
        *,
        round_text: str,
        progress_text: str,
        expectation_text: str,
        ratio_text: str,
        offer_text: str,
        highest_text: str,
    ) -> None:
        self.values["round"].setText(round_text)
        self.values["progress"].setText(progress_text)
        self.values["expectation"].setText(expectation_text)
        self.values["ratio"].setText(ratio_text)
        self.values["highest"].setText(highest_text)
        self.offer_value.setText(offer_text)


class HistoryPanel(QGroupBox):
    def __init__(self, parent: Optional[QWidget] = None) -> None:
        super().__init__("轮末报价记录", parent)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(4, 10, 4, 4)
        self.list_widget = QListWidget()
        self.list_widget.setObjectName("historyList")
        self.list_widget.setSelectionMode(QAbstractItemView.SelectionMode.NoSelection)
        self.list_widget.setFocusPolicy(Qt.FocusPolicy.NoFocus)
        layout.addWidget(self.list_widget)
        self.setSizePolicy(QSizePolicy.Policy.Preferred, QSizePolicy.Policy.Expanding)

    def set_offers(self, offers: Sequence[str]) -> None:
        self.list_widget.clear()
        if not offers:
            item = QListWidgetItem("暂无（完成整轮后记录）")
            item.setForeground(QColor("#94a3b8"))
            self.list_widget.addItem(item)
            return
        for text in offers:
            self.list_widget.addItem(QListWidgetItem(text))


class MainWindow(QMainWindow):
    def __init__(self, engine: Optional[GameEngine] = None) -> None:
        super().__init__()
        self.engine = engine if engine is not None else GameEngine()
        self.setWindowTitle("箱子报价 · Gambling Box")
        self.resize(1240, 760)
        self.setMinimumSize(1020, 660)
        self._build_ui()
        self.refresh_ui()

    def _build_ui(self) -> None:
        central = QWidget()
        central.setObjectName("central")
        root = QVBoxLayout(central)
        root.setContentsMargins(18, 14, 18, 16)
        root.setSpacing(10)

        header = QHBoxLayout()
        title = QLabel("箱子报价")
        title.setObjectName("appTitle")
        subtitle = QLabel("Gambling Box")
        subtitle.setObjectName("appSubtitle")
        header.addWidget(title)
        header.addWidget(subtitle)
        header.addStretch(1)
        root.addLayout(header)

        self.hint_label = QLabel()
        self.hint_label.setObjectName("hintLabel")
        root.addWidget(self.hint_label)

        content = QHBoxLayout()
        content.setSpacing(14)

        self.prize_board = PrizeBoardWidget()
        self.prize_board.setMinimumWidth(216)
        content.addWidget(self.prize_board, 0)

        self.box_grid = BoxGridWidget()
        self.box_grid.setMinimumWidth(420)
        self.box_grid.boxClicked.connect(self._on_box_clicked)
        content.addWidget(self.box_grid, 1)

        right_panel = QVBoxLayout()
        right_panel.setSpacing(12)
        self.info_panel = InfoPanel()
        right_panel.addWidget(self.info_panel)
        self.history_panel = HistoryPanel()
        right_panel.addWidget(self.history_panel, 1)

        button_row = QHBoxLayout()
        button_row.setSpacing(10)
        self.accept_button = QPushButton("接受报价")
        self.accept_button.setObjectName("acceptButton")
        self.accept_button.clicked.connect(self._on_accept_clicked)
        self.new_game_button = QPushButton("再来一局")
        self.new_game_button.setObjectName("newGameButton")
        self.new_game_button.clicked.connect(self._on_new_game_clicked)
        for button in (self.accept_button, self.new_game_button):
            button.setMinimumHeight(46)
            button.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Fixed)
            button.setFocusPolicy(Qt.FocusPolicy.NoFocus)
        button_row.addWidget(self.accept_button, 1)
        button_row.addWidget(self.new_game_button, 1)
        right_panel.addLayout(button_row)

        right_container = QWidget()
        right_container.setLayout(right_panel)
        right_container.setMinimumWidth(300)
        right_container.setMaximumWidth(380)
        content.addWidget(right_container, 0)

        root.addLayout(content, 1)
        self.setCentralWidget(central)

    # ---------- 交互 ----------
    def _on_box_clicked(self, box_id: int) -> None:
        snap = self.engine.snapshot()
        if snap.state == GameEngine.STATE_SELECT:
            result = self.engine.select_player_box(box_id)
            if not result.ok:
                self._warn(result.error)
            self.refresh_ui()
            return
        if snap.state != GameEngine.STATE_OPENING:
            return
        if snap.final_decision_available:
            self._on_final_decision(box_id)
            return

        result = self.engine.open_box(box_id)
        if not result.ok:
            if result.final_decision_required:
                self._on_final_decision(box_id)
                return
            self._warn(result.error)
        self.refresh_ui()

    def _on_final_decision(self, box_id: int) -> None:
        snap = self.engine.snapshot()
        offer_text = format_integer(snap.offer) if snap.offer is not None else "-"
        choice = self._ask_final_choice(offer_text)
        if choice == "accept":
            self._on_accept_clicked()
        elif choice == "open":
            result = self.engine.final_open_and_settle(box_id)
            if not result.ok:
                self._warn(result.error)
                self.refresh_ui()
                return
            self.refresh_ui()
            self._show_settlement(result.settlement)

    def _on_accept_clicked(self) -> None:
        snap = self.engine.snapshot()
        if not snap.can_accept_offer:
            self._info("本轮至少先打开 1 个箱子后才能接受报价。")
            return
        offer_text = format_integer(snap.offer) if snap.offer is not None else "-"
        if not self._confirm(f"确认以 {offer_text} 成交吗？"):
            return
        result = self.engine.accept_offer(confirmed=True)
        if not result.ok:
            self._warn(result.error)
            self.refresh_ui()
            return
        self.refresh_ui()
        self._show_settlement(result.settlement)

    def _on_new_game_clicked(self) -> None:
        self.engine.new_game()
        self.refresh_ui()

    # ---------- 弹窗 ----------
    def _ask_final_choice(self, offer_text: str) -> Optional[str]:
        box = QMessageBox(self)
        box.setWindowTitle("终局决定")
        box.setText(
            f"当前报价：{offer_text}\n\n"
            "接受报价，或确认开箱直接结算玩家箱真实金额。"
        )
        accept_button = box.addButton("接受报价", QMessageBox.ButtonRole.AcceptRole)
        open_button = box.addButton("确认开箱", QMessageBox.ButtonRole.ActionRole)
        box.exec()
        clicked = box.clickedButton()
        if clicked is accept_button:
            return "accept"
        if clicked is open_button:
            return "open"
        return None

    def _confirm(self, text: str) -> bool:
        answer = QMessageBox.question(self, "确认成交", text)
        return answer == QMessageBox.StandardButton.Yes

    def _info(self, message: str) -> None:
        QMessageBox.information(self, "提示", message)

    def _warn(self, message: Optional[str]) -> None:
        QMessageBox.warning(self, "提示", message or "无效操作")

    def _show_settlement(self, settlement: Optional[Settlement]) -> None:
        if settlement is None:
            return
        lines = [
            f"是否成交：{'是（接受报价）' if settlement.dealt else '否（第 6 轮开箱结算）'}",
            f"成交轮次：{settlement.deal_round if settlement.deal_round is not None else '无'}",
            f"获得金额：{format_money(settlement.winnings)}",
            f"玩家箱真实金额：{format_money(settlement.player_box_amount)}",
            f"盈亏对比：{format_profit_loss(settlement.profit_loss)}",
            "历史最高报价："
            + (
                format_integer(settlement.highest_offer)
                if settlement.highest_offer is not None
                else "-"
            ),
        ]
        if settlement.round_end_offers:
            lines.append("轮末报价：")
            lines.extend(
                f"第 {offer.round_number} 轮（{format_ratio(offer.ratio)}）"
                f"{format_integer(offer.offer)}"
                for offer in settlement.round_end_offers
            )
        else:
            lines.append("轮末报价：暂无")
        QMessageBox.information(self, "游戏结算", "\n".join(lines))

    # ---------- 刷新 ----------
    def refresh_ui(self) -> None:
        snap = self.engine.snapshot()
        self._render_hint(snap)
        self._render_info(snap)
        clickable = snap.state in (GameEngine.STATE_SELECT, GameEngine.STATE_OPENING)
        self.box_grid.set_boxes(snap.boxes, clickable)
        self.prize_board.set_board(snap.prize_board)
        self.history_panel.set_offers(self._round_offer_texts(snap.round_end_offers))
        self.accept_button.setEnabled(snap.can_accept_offer)

    def _render_hint(self, snap: GameSnapshot) -> None:
        if snap.state == GameEngine.STATE_SELECT:
            text = "请选择 1 个箱子作为你的玩家箱（金额将被隐藏）"
        elif snap.state == GameEngine.STATE_OPENING:
            if snap.final_decision_available:
                text = "第 6 轮只剩最后 1 个场上箱子，请点击它并选择：接受报价 / 确认开箱"
            elif snap.can_accept_offer:
                text = "点击场上箱子继续开箱，或点击“接受报价”成交"
            else:
                text = "点击场上箱子开箱"
        else:
            text = "本局已结束，可点击“再来一局”重新开始"
        self.hint_label.setText(text)

    def _render_info(self, snap: GameSnapshot) -> None:
        if snap.state == GameEngine.STATE_SELECT:
            round_text = "-"
            progress_text = "-"
            expectation_text = "-"
            ratio_text = "-"
            offer_text = "-"
            highest_text = "-"
        else:
            round_text = f"{snap.round_number} / {snap.total_rounds}"
            progress_text = f"{snap.opened_this_round} / {snap.round_target}"
            expectation_text = (
                format_integer(snap.expectation) if snap.expectation is not None else "-"
            )
            ratio_text = (
                format_ratio(snap.offer_ratio) if snap.offer_ratio is not None else "-"
            )
            offer_text = format_integer(snap.offer) if snap.offer is not None else "-"
            highest_text = (
                format_integer(snap.highest_offer) if snap.highest_offer is not None else "-"
            )
        self.info_panel.set_info(
            round_text=round_text,
            progress_text=progress_text,
            expectation_text=expectation_text,
            ratio_text=ratio_text,
            offer_text=offer_text,
            highest_text=highest_text,
        )

    def _round_offer_texts(self, offers: Sequence[RoundEndOffer]) -> Sequence[str]:
        return [
            f"第 {offer.round_number} 轮（{format_ratio(offer.ratio)}）"
            f"  {format_integer(offer.offer)}"
            for offer in offers
        ]


def create_app(argv: Optional[Sequence[str]] = None) -> QApplication:
    app = QApplication(list(argv) if argv is not None else sys.argv)
    font = QFont()
    font.setFamilies(
        [
            "Microsoft YaHei UI",
            "Microsoft YaHei",
            "PingFang SC",
            "Noto Sans CJK SC",
            "WenQuanYi Micro Hei",
        ]
    )
    font.setPointSize(10)
    app.setFont(font)
    app.setStyleSheet(STYLESHEET)
    return app


def main() -> int:
    app = create_app()
    window = MainWindow()
    window.show()
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
