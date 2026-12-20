import os
import unittest
from decimal import Decimal

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

try:
    from PyQt6.QtWidgets import QApplication, QGridLayout
except ImportError:
    QApplication = None
    QGridLayout = None


@unittest.skipIf(QApplication is None, "PyQt6 未安装，跳过界面结构测试")
class StaticGuiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = QApplication.instance() or QApplication([])

    def setUp(self):
        from app import MainWindow

        self.window = MainWindow()
        self.addCleanup(self.window.close)

    def test_box_grid_has_25_numbered_buttons(self):
        buttons = self.window.box_grid.buttons
        self.assertEqual(len(buttons), 25)
        self.assertEqual(sorted(buttons.keys()), list(range(1, 26)))
        for box_id in (1, 2, 4, 25):
            self.assertEqual(buttons[box_id].text(), str(box_id))
            self.assertTrue(buttons[box_id].isEnabled())
        self.assertEqual(buttons[3].text(), "100")
        self.assertEqual(buttons[7].text(), "0.01")
        self.assertFalse(buttons[3].isEnabled())
        self.assertFalse(buttons[7].isEnabled())

    def test_prize_board_has_26_cells_in_two_columns(self):
        from config import PRIZES, PRIZE_BOARD_ROWS
        from engine import format_amount

        board = self.window.prize_board
        self.assertEqual(len(board.cells), 26)
        for amount in PRIZES:
            label = board.cells[amount]
            self.assertEqual(label.text(), format_amount(amount))
            expected_state = (
                "opened" if amount in (Decimal("100"), Decimal("0.01")) else "available"
            )
            self.assertEqual(label.property("state"), expected_state)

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

    def test_info_history_and_buttons(self):
        info = self.window.info_panel
        self.assertEqual(info.values["round"].text(), "2 / 6")
        self.assertEqual(info.values["progress"].text(), "2 / 6")
        self.assertEqual(info.values["expectation"].text(), "98,765")
        self.assertEqual(info.values["ratio"].text(), "32%")
        self.assertEqual(info.values["highest"].text(), "42,000")
        self.assertEqual(info.offer_value.text(), "31,605")

        history = self.window.history_panel.list_widget
        self.assertEqual(history.count(), 1)
        self.assertIn("26,296", history.item(0).text())

        self.assertEqual(self.window.accept_button.text(), "接受报价")
        self.assertEqual(self.window.new_game_button.text(), "再来一局")


if __name__ == "__main__":
    unittest.main()
