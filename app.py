from __future__ import annotations

import sys
from decimal import Decimal
from typing import Dict, Iterable, Optional, Sequence

from PyQt6.QtCore import Qt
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
    QPushButton,
    QSizePolicy,
    QVBoxLayout,
    QWidget,
)

from config import BOX_COUNT, GRID_SIZE, PRIZES, PRIZE_BOARD_ROWS
from engine import format_amount, format_integer, format_ratio

PLACEHOLDER_OPENED_BOXES: Dict[int, Decimal] = {
    3: Decimal("100"),
    7: Decimal("0.01"),
}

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

    def set_states(
        self,
        opened_amounts: Iterable[Decimal] = (),
        player_amount: Optional[Decimal] = None,
    ) -> None:
        opened = set(opened_amounts)
        for amount, label in self.cells.items():
            if player_amount is not None and amount == player_amount:
                state = "player"
                strike = True
            elif amount in opened:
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
            layout.addWidget(button, index // GRID_SIZE, index % GRID_SIZE)
            self.buttons[box_id] = button
        for index in range(GRID_SIZE):
            layout.setColumnStretch(index, 1)
            layout.setRowStretch(index, 1)
        self.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Expanding)

    def set_opened_boxes(self, opened_boxes: Dict[int, str]) -> None:
        for box_id, button in self.buttons.items():
            if box_id in opened_boxes:
                button.setText(opened_boxes[box_id])
                button.setEnabled(False)
                self._set_state(button, "opened")
            else:
                button.setText(str(box_id))
                button.setEnabled(True)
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
    def __init__(self) -> None:
        super().__init__()
        self.setWindowTitle("箱子报价 · Gambling Box")
        self.resize(1240, 760)
        self.setMinimumSize(1020, 660)
        self._build_ui()
        self._load_placeholder()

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

        content = QHBoxLayout()
        content.setSpacing(14)

        self.prize_board = PrizeBoardWidget()
        self.prize_board.setMinimumWidth(216)
        content.addWidget(self.prize_board, 0)

        self.box_grid = BoxGridWidget()
        self.box_grid.setMinimumWidth(420)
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
        self.new_game_button = QPushButton("再来一局")
        self.new_game_button.setObjectName("newGameButton")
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

    def _load_placeholder(self) -> None:
        self.info_panel.set_info(
            round_text="2 / 6",
            progress_text="2 / 6",
            expectation_text=format_integer(98765),
            ratio_text=format_ratio(Decimal("0.32")),
            offer_text=format_integer(31605),
            highest_text=format_integer(42000),
        )
        self.history_panel.set_offers(["第 1 轮（20%）  26,296"])
        opened = {
            box_id: format_amount(amount)
            for box_id, amount in PLACEHOLDER_OPENED_BOXES.items()
        }
        self.box_grid.set_opened_boxes(opened)
        self.prize_board.set_states(PLACEHOLDER_OPENED_BOXES.values())
        self.accept_button.setEnabled(True)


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
