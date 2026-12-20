import os
import unittest
from decimal import Decimal
from unittest import mock

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

try:
    from PyQt6.QtWidgets import QApplication, QDialog, QGridLayout
except ImportError:
    QApplication = None
    QDialog = None
    QGridLayout = None


@unittest.skipIf(QApplication is None, "PyQt6 未安装，跳过界面测试")
class GuiIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = QApplication.instance() or QApplication([])

    def make_window(self, seed=7):
        from app import MainWindow
        from engine import GameEngine

        window = MainWindow(engine=GameEngine(seed=seed))
        self.addCleanup(window.close)
        return window

    def advance_to_round6(self, window):
        """选箱后开完前 5 轮的 23 个箱子，停在第 6 轮入口（场上剩 2 箱）。"""
        window._on_box_clicked(1)  # 选箱
        for _ in range(23):
            box = next(b for b in window.engine.snapshot().boxes if not b.opened)
            window._on_box_clicked(box.box_id)
        return window.engine.snapshot()

    def advance_to_final_decision(self, window):
        """选箱后一路开箱，直到第 6 轮只剩最后 1 个场上箱子，返回该箱子。"""
        self.advance_to_round6(window)
        snap = window.engine.snapshot()
        first = next(b for b in snap.boxes if not b.opened)
        window._on_box_clicked(first.box_id)
        snap = window.engine.snapshot()
        return next(b for b in snap.boxes if not b.opened)

    def test_initial_select_state(self):
        from app import format_money
        from config import PRIZES

        window = self.make_window()
        self.assertEqual(window.engine.state, window.engine.STATE_SELECT)
        buttons = window.box_grid.buttons
        self.assertEqual(len(buttons), 25)
        for box_id in (1, 2, 25):
            self.assertEqual(buttons[box_id].text(), str(box_id))
            self.assertTrue(buttons[box_id].isEnabled())
        self.assertFalse(window.accept_button.isEnabled())
        self.assertEqual(window.new_game_button.text(), "再来一局")
        self.assertEqual(window.info_panel.values["round"].text(), "-")
        self.assertEqual(window.info_panel.values["progress"].text(), "-")
        self.assertEqual(window.info_panel.values["expectation"].text(), "-")
        self.assertEqual(window.info_panel.values["ratio"].text(), "-")
        self.assertEqual(window.info_panel.values["highest"].text(), "-")
        self.assertEqual(window.info_panel.offer_value.text(), "-")
        for amount in PRIZES:
            label = window.prize_board.cells[amount]
            self.assertEqual(label.text(), format_money(amount))
            self.assertEqual(label.property("state"), "available")
        history = window.history_panel.list_widget
        self.assertEqual(history.count(), 1)
        self.assertIn("暂无", history.item(0).text())

    def test_prize_board_layout(self):
        from config import PRIZES, PRIZE_BOARD_ROWS

        window = self.make_window()
        board = window.prize_board
        self.assertEqual(len(board.cells), 26)
        grid = board.layout()
        self.assertIsInstance(grid, QGridLayout)
        self.assertEqual(grid.rowCount(), PRIZE_BOARD_ROWS)
        self.assertEqual(grid.columnCount(), 2)
        self.assertEqual(
            grid.getItemPosition(grid.indexOf(board.cells[PRIZES[0]]))[:2], (0, 0)
        )
        self.assertEqual(
            grid.getItemPosition(grid.indexOf(board.cells[PRIZES[13]]))[:2], (0, 1)
        )
        self.assertEqual(
            grid.getItemPosition(grid.indexOf(board.cells[PRIZES[12]]))[:2], (12, 0)
        )

    def test_select_player_box_updates_state(self):
        window = self.make_window(seed=7)
        window._on_box_clicked(3)
        snap = window.engine.snapshot()
        self.assertEqual(window.engine.state, snap.state)
        self.assertEqual(window.engine.state, window.engine.STATE_OPENING)
        self.assertEqual(window.engine.selected_box_id, 3)
        for box_id in range(1, 26):
            button = window.box_grid.buttons[box_id]
            self.assertEqual(button.text(), str(box_id))
            self.assertTrue(button.isEnabled())
        self.assertEqual(window.info_panel.values["round"].text(), "1 / 6")
        self.assertEqual(window.info_panel.values["progress"].text(), "0 / 8")
        self.assertEqual(window.info_panel.values["ratio"].text(), "20%")
        self.assertEqual(window.info_panel.values["expectation"].text(), "131,478")
        self.assertEqual(window.info_panel.values["highest"].text(), "-")
        self.assertEqual(window.info_panel.offer_value.text(), "26,296")
        self.assertFalse(window.accept_button.isEnabled())

    def test_open_box_updates_ui(self):
        from app import format_money

        window = self.make_window(seed=7)
        window._on_box_clicked(1)
        window._on_box_clicked(2)
        snap = window.engine.snapshot()
        opened = next(box for box in snap.boxes if box.box_id == 2)
        self.assertTrue(opened.opened)

        button = window.box_grid.buttons[2]
        self.assertEqual(button.text(), format_money(opened.amount))
        self.assertFalse(button.isEnabled())
        self.assertEqual(button.property("state"), "opened")
        self.assertEqual(window.info_panel.values["progress"].text(), "1 / 8")
        self.assertEqual(window.info_panel.values["highest"].text(), f"{snap.highest_offer:,}")
        self.assertTrue(window.accept_button.isEnabled())
        label = window.prize_board.cells[opened.amount]
        self.assertEqual(label.property("state"), "opened")

    def test_round_advances_after_target_opens(self):
        window = self.make_window(seed=7)
        window._on_box_clicked(1)
        for _ in range(8):
            box = next(b for b in window.engine.snapshot().boxes if not b.opened)
            window._on_box_clicked(box.box_id)
        snap = window.engine.snapshot()
        self.assertEqual(snap.round_number, 2)
        self.assertEqual(window.info_panel.values["round"].text(), "2 / 6")
        self.assertEqual(window.info_panel.values["progress"].text(), "0 / 6")
        self.assertEqual(window.info_panel.values["ratio"].text(), "32%")
        self.assertFalse(window.accept_button.isEnabled())
        history = window.history_panel.list_widget
        self.assertEqual(history.count(), 1)
        self.assertIn("第 1 轮（20%）", history.item(0).text())

    def test_accept_off_requires_opening(self):
        window = self.make_window(seed=7)
        window._on_box_clicked(1)
        with mock.patch.object(window, "_info") as info:
            window._on_accept_clicked()
        info.assert_called_once()
        self.assertEqual(window.engine.state, window.engine.STATE_OPENING)
        self.assertFalse(window.accept_button.isEnabled())

    def test_accept_offer_confirm_cancel_keeps_state(self):
        window = self.make_window(seed=7)
        window._on_box_clicked(1)
        window._on_box_clicked(2)
        before = window.engine.snapshot()
        with mock.patch.object(window, "_confirm", return_value=False):
            window._on_accept_clicked()
        self.assertEqual(window.engine.snapshot(), before)
        self.assertEqual(window.engine.state, window.engine.STATE_OPENING)

    def test_accept_offer_confirmed_shows_settlement(self):
        window = self.make_window(seed=7)
        window._on_box_clicked(1)
        window._on_box_clicked(2)
        with mock.patch.object(window, "_confirm", return_value=True), mock.patch.object(
            window, "_show_settlement"
        ) as show:
            window._on_accept_clicked()
        self.assertEqual(window.engine.state, window.engine.STATE_OVER)
        self.assertTrue(window.engine.settlement.dealt)
        self.assertEqual(window.engine.settlement.deal_round, 1)
        show.assert_called_once_with(window.engine.settlement)
        self.assertFalse(window.accept_button.isEnabled())

    def test_final_decision_open_settles_player_box(self):
        window = self.make_window(seed=7)
        last_box = self.advance_to_final_decision(window)
        snap = window.engine.snapshot()
        self.assertTrue(snap.final_decision_available)
        self.assertTrue(window.accept_button.isEnabled())

        with mock.patch.object(window, "_ask_final_choice", return_value="open"), mock.patch.object(
            window, "_show_settlement"
        ) as show:
            window._on_box_clicked(last_box.box_id)
        self.assertEqual(window.engine.state, window.engine.STATE_OVER)
        settlement = window.engine.settlement
        self.assertFalse(settlement.dealt)
        self.assertIsNone(settlement.deal_round)
        show.assert_called_once_with(settlement)
        self.assertTrue(all(box.opened for box in window.engine.snapshot().boxes))
        self.assertFalse(window.accept_button.isEnabled())

    def test_final_decision_accept_settles_round6(self):
        window = self.make_window(seed=7)
        last_box = self.advance_to_final_decision(window)
        with mock.patch.object(window, "_ask_final_choice", return_value="accept"), mock.patch.object(
            window, "_confirm", return_value=True
        ), mock.patch.object(window, "_show_settlement") as show:
            window._on_box_clicked(last_box.box_id)
        self.assertEqual(window.engine.state, window.engine.STATE_OVER)
        settlement = window.engine.settlement
        self.assertTrue(settlement.dealt)
        self.assertEqual(settlement.deal_round, 6)
        show.assert_called_once_with(settlement)

    def test_final_decision_cancel_keeps_state(self):
        window = self.make_window(seed=7)
        last_box = self.advance_to_final_decision(window)
        before = window.engine.snapshot()
        with mock.patch.object(window, "_ask_final_choice", return_value=None):
            window._on_box_clicked(last_box.box_id)
        self.assertEqual(window.engine.snapshot(), before)
        self.assertEqual(window.engine.state, window.engine.STATE_OPENING)

    def test_new_game_resets_ui(self):
        window = self.make_window(seed=7)
        window._on_box_clicked(1)
        window._on_box_clicked(2)
        with mock.patch.object(window, "_confirm", return_value=True), mock.patch.object(
            window, "_show_settlement"
        ):
            window._on_accept_clicked()
        self.assertEqual(window.engine.state, window.engine.STATE_OVER)

        window._on_new_game_clicked()
        self.assertEqual(window.engine.state, window.engine.STATE_SELECT)
        self.assertEqual(window.info_panel.values["round"].text(), "-")
        self.assertEqual(window.info_panel.offer_value.text(), "-")
        for box_id in range(1, 26):
            button = window.box_grid.buttons[box_id]
            self.assertEqual(button.text(), str(box_id))
            self.assertTrue(button.isEnabled())
        self.assertFalse(window.accept_button.isEnabled())
        history = window.history_panel.list_widget
        self.assertEqual(history.count(), 1)
        self.assertIn("暂无", history.item(0).text())
        for amount, label in window.prize_board.cells.items():
            self.assertEqual(label.property("state"), "available")

    # ---------- 第 6 轮终局与结算 ----------
    def test_round6_entry_disables_accept_at_80_percent(self):
        window = self.make_window(seed=7)
        snap = self.advance_to_round6(window)
        self.assertEqual(snap.round_number, 6)
        self.assertEqual(snap.remaining_on_field, 2)
        self.assertEqual(snap.offer_ratio, Decimal("0.80"))
        self.assertEqual(window.info_panel.values["round"].text(), "6 / 6")
        self.assertEqual(window.info_panel.values["progress"].text(), "0 / 2")
        self.assertEqual(window.info_panel.values["ratio"].text(), "80%")
        self.assertFalse(snap.can_accept_offer)
        self.assertFalse(window.accept_button.isEnabled())

    def test_round6_after_first_open_enables_accept(self):
        window = self.make_window(seed=7)
        self.advance_to_round6(window)
        snap = window.engine.snapshot()
        first = next(b for b in snap.boxes if not b.opened)
        window._on_box_clicked(first.box_id)
        snap = window.engine.snapshot()
        self.assertEqual(snap.remaining_on_field, 1)
        self.assertTrue(snap.final_decision_available)
        self.assertTrue(window.accept_button.isEnabled())
        self.assertEqual(window.info_panel.values["progress"].text(), "1 / 2")
        self.assertIn("最后 1 个", window.hint_label.text())

    def test_final_decision_dialog_buttons_set_choice(self):
        from app import FinalDecisionDialog

        accept_dialog = FinalDecisionDialog("12,345")
        self.addCleanup(accept_dialog.close)
        accept_dialog.accept_button.click()
        self.assertEqual(accept_dialog.choice, "accept")
        self.assertEqual(accept_dialog.result(), QDialog.DialogCode.Accepted)

        open_dialog = FinalDecisionDialog("12,345")
        self.addCleanup(open_dialog.close)
        open_dialog.open_button.click()
        self.assertEqual(open_dialog.choice, "open")

    def _settle_via_accept(self, window):
        window._on_box_clicked(1)
        window._on_box_clicked(2)
        with mock.patch.object(window, "_confirm", return_value=True), mock.patch.object(
            window, "_show_settlement"
        ):
            window._on_accept_clicked()
        return window.engine.settlement

    def test_settlement_dialog_shows_all_fields(self):
        from app import SettlementDialog, format_money, format_profit_loss
        from engine import format_integer

        window = self.make_window(seed=7)
        settlement = self._settle_via_accept(window)
        dialog = SettlementDialog(settlement)
        self.addCleanup(dialog.close)
        self.assertEqual(dialog.value_labels["dealt"].text(), "是（接受报价）")
        self.assertEqual(dialog.value_labels["deal_round"].text(), "1")
        self.assertEqual(
            dialog.value_labels["winnings"].text(), format_money(settlement.winnings)
        )
        self.assertEqual(
            dialog.value_labels["player"].text(),
            format_money(settlement.player_box_amount),
        )
        self.assertEqual(
            dialog.value_labels["profit_loss"].text(),
            format_profit_loss(settlement.profit_loss),
        )
        self.assertEqual(
            dialog.value_labels["highest"].text(),
            format_integer(settlement.highest_offer),
        )
        tone = dialog.value_labels["profit_loss"].property("tone")
        if settlement.profit_loss > 0:
            self.assertEqual(tone, "profit")
        elif settlement.profit_loss < 0:
            self.assertEqual(tone, "loss")
        else:
            self.assertEqual(tone, "neutral")
        self.assertEqual(dialog.offers_list.count(), 1)
        self.assertIn("暂无", dialog.offers_list.item(0).text())

    def test_settlement_dialog_lists_round_end_offers(self):
        from app import SettlementDialog

        window = self.make_window(seed=7)
        last_box = self.advance_to_final_decision(window)
        with mock.patch.object(window, "_ask_final_choice", return_value="open"), mock.patch.object(
            window, "_show_settlement"
        ):
            window._on_box_clicked(last_box.box_id)
        settlement = window.engine.settlement
        dialog = SettlementDialog(settlement)
        self.addCleanup(dialog.close)
        self.assertEqual(dialog.value_labels["dealt"].text(), "否（第 6 轮开箱结算）")
        self.assertEqual(dialog.value_labels["deal_round"].text(), "无")
        self.assertEqual(dialog.offers_list.count(), 5)
        self.assertIn("第 5 轮（68%）", dialog.offers_list.item(4).text())

    def test_settlement_dialog_buttons(self):
        from app import SettlementDialog

        window = self.make_window(seed=7)
        settlement = self._settle_via_accept(window)
        dialog = SettlementDialog(settlement)
        self.addCleanup(dialog.close)
        dialog.new_game_button.click()
        self.assertEqual(dialog.result(), QDialog.DialogCode.Accepted)

        reject_dialog = SettlementDialog(settlement)
        self.addCleanup(reject_dialog.close)
        reject_dialog.close_button.click()
        self.assertEqual(reject_dialog.result(), QDialog.DialogCode.Rejected)

    def test_show_settlement_new_game_resets_engine(self):
        import app as app_module

        window = self.make_window(seed=7)
        settlement = self._settle_via_accept(window)
        self.assertEqual(window.engine.state, window.engine.STATE_OVER)
        fake_dialog = mock.MagicMock()
        fake_dialog.exec.return_value = QDialog.DialogCode.Accepted
        with mock.patch.object(app_module, "SettlementDialog", return_value=fake_dialog):
            window._show_settlement(settlement)
        fake_dialog.exec.assert_called_once()
        self.assertEqual(window.engine.state, window.engine.STATE_SELECT)
        self.assertFalse(window.accept_button.isEnabled())

    # ---------- 样式与边界 ----------
    def test_box_grid_layout_is_5_by_5(self):
        window = self.make_window()
        grid = window.box_grid.layout()
        self.assertIsInstance(grid, QGridLayout)
        self.assertEqual(grid.rowCount(), 5)
        self.assertEqual(grid.columnCount(), 5)
        for box_id in (1, 5, 6, 21, 25):
            button = window.box_grid.buttons[box_id]
            row, column = grid.getItemPosition(grid.indexOf(button))[:2]
            self.assertEqual(row, (box_id - 1) // 5)
            self.assertEqual(column, (box_id - 1) % 5)

    def test_board_labels_use_thousand_separators(self):
        window = self.make_window()
        cells = window.prize_board.cells
        self.assertEqual(cells[Decimal("0.01")].text(), "0.01")
        self.assertEqual(cells[Decimal("1000")].text(), "1,000")
        self.assertEqual(cells[Decimal("1000000")].text(), "1,000,000")

    def test_unopened_boxes_locked_after_game_over(self):
        window = self.make_window(seed=7)
        self._settle_via_accept(window)
        snap = window.engine.snapshot()
        self.assertEqual(snap.state, window.engine.STATE_OVER)
        unopened = [box for box in snap.boxes if not box.opened]
        self.assertEqual(len(unopened), 24)
        for box in unopened[:3]:
            button = window.box_grid.buttons[box.box_id]
            self.assertFalse(button.isEnabled())
            self.assertEqual(button.property("state"), "locked")

    def test_offer_card_highlight_follows_can_accept(self):
        window = self.make_window(seed=7)
        window._on_box_clicked(1)
        self.assertEqual(window.info_panel.offer_card.property("active"), "false")
        window._on_box_clicked(2)
        self.assertEqual(window.info_panel.offer_card.property("active"), "true")
        with mock.patch.object(window, "_confirm", return_value=True), mock.patch.object(
            window, "_show_settlement"
        ):
            window._on_accept_clicked()
        self.assertEqual(window.info_panel.offer_card.property("active"), "false")


if __name__ == "__main__":
    unittest.main()
