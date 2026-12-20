import contextlib
import io
import unittest
from decimal import Decimal
from fractions import Fraction
from unittest import mock

from config import BOX_COUNT, PRIZES, ROUND_OFFER_RATIOS, ROUND_OPEN_COUNTS
from engine import (
    ActionStatus,
    GameEngine,
    format_amount,
    format_integer,
    format_ratio,
    round_half_up,
)
from main import run_auto, run_interactive


def make_opening_engine(seed=42):
    engine = GameEngine(seed=seed)
    result = engine.select_player_box(1)
    if not result.ok:
        raise AssertionError(result.error)
    return engine


def remaining_values(engine):
    values = [engine._player_amount]
    for box_id, value in engine._box_values.items():
        if box_id not in engine._opened:
            values.append(value)
    return values


def expected_fraction(engine):
    values = remaining_values(engine)
    return sum((Fraction(value) for value in values), Fraction(0)) / len(values)


def expected_expectation(engine):
    return round_half_up(expected_fraction(engine))


def expected_offer(engine):
    ratio = ROUND_OFFER_RATIOS[engine._round_index]
    return round_half_up(expected_fraction(engine) * Fraction(ratio))


def open_next(engine, count=1):
    box_ids = []
    for _ in range(count):
        box = next(box for box in engine.snapshot().boxes if not box.opened)
        result = engine.open_box(box.box_id)
        if not result.ok:
            raise AssertionError(result.error)
        box_ids.append(box.box_id)
    return box_ids


class ConfigAndInitialStateTests(unittest.TestCase):
    def test_config_values(self):
        self.assertEqual(len(PRIZES), 26)
        self.assertEqual(PRIZES, tuple(sorted(PRIZES)))
        self.assertEqual(len(set(PRIZES)), 26)
        self.assertEqual(PRIZES[0], Decimal("0.01"))
        self.assertEqual(PRIZES[-1], Decimal("1000000"))
        self.assertEqual(ROUND_OPEN_COUNTS, (8, 6, 4, 3, 2, 2))
        self.assertEqual(sum(ROUND_OPEN_COUNTS), 25)
        self.assertEqual(
            ROUND_OFFER_RATIOS,
            (
                Decimal("0.20"),
                Decimal("0.32"),
                Decimal("0.44"),
                Decimal("0.56"),
                Decimal("0.68"),
                Decimal("0.80"),
            ),
        )
        self.assertEqual(BOX_COUNT, 25)

    def test_initial_state(self):
        engine = GameEngine(seed=1)
        snap = engine.snapshot()
        self.assertEqual(engine.state, GameEngine.STATE_SELECT)
        self.assertIsNone(engine.selected_box_id)
        self.assertIsNone(engine.round_number)
        self.assertIsNone(engine.round_target)
        self.assertIsNone(engine.offer_ratio)
        self.assertIsNone(engine.current_expected_value())
        self.assertIsNone(engine.current_offer())
        self.assertFalse(engine.can_accept_offer())
        self.assertFalse(engine.final_decision_available)
        self.assertIsNone(engine.highest_offer)
        self.assertEqual(engine.round_end_offers, ())
        self.assertIsNone(engine.settlement)
        self.assertIsNone(engine.player_box_amount)
        self.assertEqual(len(snap.boxes), 25)
        self.assertTrue(all(not box.opened and box.amount is None for box in snap.boxes))
        self.assertEqual([box.box_id for box in snap.boxes], list(range(1, 26)))
        self.assertEqual(
            [(box.row, box.column) for box in snap.boxes],
            [((index - 1) // 5, (index - 1) % 5) for index in range(1, 26)],
        )
        self.assertEqual(len(snap.prize_board), 26)
        self.assertEqual(snap.remaining_on_field, 25)
        self.assertEqual(snap.remaining_total, 26)
        self.assertIsNone(snap.expectation)
        self.assertIsNone(snap.offer)
        self.assertEqual(snap.state, GameEngine.STATE_SELECT)

    def test_select_rejects_invalid_ids_without_state_change(self):
        engine = GameEngine(seed=1)
        for bad_id in (0, 26, -1, 100, "3", 3.0, True, None):
            before = engine.snapshot()
            result = engine.select_player_box(bad_id)
            self.assertFalse(result.ok)
            self.assertFalse(bool(result))
            self.assertEqual(result.status, ActionStatus.INVALID)
            self.assertTrue(result.error)
            self.assertEqual(engine.snapshot(), before)
            self.assertEqual(engine.state, GameEngine.STATE_SELECT)

    def test_open_before_select_rejected(self):
        engine = GameEngine(seed=1)
        before = engine.snapshot()
        result = engine.open_box(1)
        self.assertFalse(result.ok)
        self.assertEqual(result.status, ActionStatus.INVALID)
        self.assertTrue(result.error)
        self.assertEqual(engine.snapshot(), before)


class SelectBoxTests(unittest.TestCase):
    def test_select_box_hides_player_amount_and_redistributes(self):
        engine = GameEngine(seed=42)
        result = engine.select_player_box(7)
        self.assertTrue(result.ok)
        self.assertEqual(engine.state, GameEngine.STATE_OPENING)
        self.assertEqual(engine.selected_box_id, 7)

        player_amount = engine._player_amount
        self.assertIn(player_amount, PRIZES)
        self.assertIsNone(engine.player_box_amount)
        self.assertEqual(sorted(engine._box_values.keys()), list(range(1, 26)))
        field_values = sorted(engine._box_values.values())
        self.assertEqual(field_values, sorted(prize for prize in PRIZES if prize != player_amount))
        self.assertEqual(sum(field_values) + player_amount, sum(PRIZES))

        snap = engine.snapshot()
        self.assertEqual(snap.round_number, 1)
        self.assertEqual(snap.total_rounds, 6)
        self.assertEqual(snap.opened_this_round, 0)
        self.assertEqual(snap.round_target, 8)
        self.assertEqual(snap.offer_ratio, Decimal("0.20"))
        self.assertFalse(snap.can_accept_offer)
        self.assertFalse(snap.final_decision_available)
        self.assertIsNone(snap.highest_offer)
        self.assertEqual(snap.remaining_on_field, 25)
        self.assertEqual(snap.remaining_total, 26)
        self.assertTrue(all(not box.opened and box.amount is None for box in snap.boxes))
        self.assertEqual(len(snap.boxes), 25)

    def test_initial_expectation_and_offer(self):
        engine = make_opening_engine()
        self.assertEqual(engine.current_expected_value(), 131478)
        self.assertEqual(engine.current_offer(), 26296)
        snap = engine.snapshot()
        self.assertEqual(snap.expectation, 131478)
        self.assertEqual(snap.offer, 26296)

    def test_select_only_allowed_once(self):
        engine = make_opening_engine()
        before = engine.snapshot()
        result = engine.select_player_box(2)
        self.assertFalse(result.ok)
        self.assertEqual(result.status, ActionStatus.INVALID)
        self.assertTrue(result.error)
        self.assertEqual(engine.snapshot(), before)

    def test_seed_reproducibility(self):
        def layout(seed):
            engine = GameEngine(seed=seed)
            engine.select_player_box(1)
            return engine._player_amount, tuple(engine._box_values[i] for i in range(1, 26))

        self.assertEqual(layout(123), layout(123))
        self.assertNotEqual(layout(123), layout(124))


class OpeningTests(unittest.TestCase):
    def test_open_rejects_invalid_and_already_opened(self):
        engine = make_opening_engine()
        before = engine.snapshot()
        for bad_id in (0, 26, -1, "2", True, None):
            result = engine.open_box(bad_id)
            self.assertFalse(result.ok)
            self.assertEqual(result.status, ActionStatus.INVALID)
            self.assertTrue(result.error)
            self.assertEqual(engine.snapshot(), before)

        result = engine.open_box(1)
        self.assertTrue(result.ok)
        self.assertEqual(result.opened_amount, engine._box_values[1])
        after = engine.snapshot()
        self.assertTrue(after.boxes[0].opened)
        self.assertEqual(after.boxes[0].amount, result.opened_amount)

        again = engine.open_box(1)
        self.assertFalse(again.ok)
        self.assertEqual(again.status, ActionStatus.INVALID)
        self.assertTrue(again.error)
        self.assertEqual(engine.snapshot(), after)

    def test_realtime_expectation_and_offer_after_each_open(self):
        engine = make_opening_engine()
        offers = []
        for opened_count in range(1, 8):
            box = next(box for box in engine.snapshot().boxes if not box.opened)
            result = engine.open_box(box.box_id)
            self.assertTrue(result.ok)
            snap = engine.snapshot()
            offers.append(expected_offer(engine))
            self.assertEqual(snap.opened_this_round, opened_count)
            self.assertEqual(snap.expectation, expected_expectation(engine))
            self.assertEqual(snap.offer, offers[-1])
            self.assertEqual(engine.current_expected_value(), snap.expectation)
            self.assertEqual(engine.current_offer(), snap.offer)
            self.assertTrue(snap.can_accept_offer)
            self.assertEqual(snap.highest_offer, max(offers))

    def test_initial_offer_not_recorded_in_history(self):
        engine = make_opening_engine()
        self.assertEqual(engine.current_offer(), 26296)
        self.assertIsNone(engine.highest_offer)
        self.assertIsNone(engine.snapshot().highest_offer)

    def test_prize_board_layout_and_marks(self):
        engine = make_opening_engine()
        board = engine.snapshot().prize_board
        self.assertEqual(len(board), 26)
        left = sorted((item for item in board if item.column == 0), key=lambda item: item.row)
        right = sorted((item for item in board if item.column == 1), key=lambda item: item.row)
        self.assertEqual(len(left), 13)
        self.assertEqual(len(right), 13)
        self.assertEqual([item.amount for item in left], list(PRIZES[:13]))
        self.assertEqual([item.amount for item in right], list(PRIZES[13:]))
        self.assertEqual([item.row for item in left], list(range(13)))
        self.assertEqual([item.row for item in right], list(range(13)))
        self.assertEqual(left[0].label, "0.01")
        self.assertEqual(right[-1].label, "1000000")
        for item in board:
            self.assertEqual(item.label, format_amount(item.amount))
            self.assertNotIn(".", item.label.replace("0.01", ""))
            self.assertFalse(item.opened)
            self.assertFalse(item.is_player)
            self.assertFalse(item.taken)

        opened = engine.open_box(1)
        board = engine.snapshot().prize_board
        opened_items = [item for item in board if item.opened]
        self.assertEqual(len(opened_items), 1)
        self.assertEqual(opened_items[0].amount, opened.opened_amount)
        self.assertTrue(opened_items[0].taken)
        self.assertTrue(all(not item.is_player for item in board))


class AcceptAndRoundTests(unittest.TestCase):
    def test_cannot_accept_without_opening_in_round(self):
        engine = make_opening_engine()
        before = engine.snapshot()
        for confirmed in (False, True):
            result = engine.accept_offer(confirmed=confirmed)
            self.assertFalse(result.ok)
            self.assertEqual(result.status, ActionStatus.INVALID)
            self.assertTrue(result.error)
            self.assertEqual(engine.snapshot(), before)
            self.assertEqual(engine.state, GameEngine.STATE_OPENING)

    def test_accept_requires_confirmation_then_settles(self):
        engine = make_opening_engine()
        open_next(engine, 1)
        snap = engine.snapshot()
        offer = snap.offer
        self.assertTrue(snap.can_accept_offer)
        before = engine.snapshot()

        pending = engine.accept_offer()
        self.assertFalse(pending.ok)
        self.assertEqual(pending.status, ActionStatus.CONFIRMATION_REQUIRED)
        self.assertTrue(pending.confirmation_required)
        self.assertTrue(pending.error)
        self.assertEqual(engine.snapshot(), before)

        result = engine.accept_offer(confirmed=True)
        self.assertTrue(result.ok)
        settlement = result.settlement
        self.assertIsNotNone(settlement)
        player_amount = engine._player_amount
        self.assertTrue(settlement.dealt)
        self.assertEqual(settlement.deal_round, 1)
        self.assertEqual(settlement.winnings, Decimal(offer))
        self.assertEqual(settlement.player_box_amount, player_amount)
        self.assertEqual(settlement.profit_loss, Decimal(offer) - player_amount)
        self.assertEqual(settlement.highest_offer, offer)
        self.assertEqual(settlement.round_end_offers, ())
        self.assertEqual(engine.state, GameEngine.STATE_OVER)
        self.assertEqual(engine.settlement, settlement)
        self.assertEqual(engine.player_box_amount, player_amount)
        self.assertFalse(engine.can_accept_offer())
        self.assertFalse(engine.final_decision_available)
        self.assertIsNone(engine.current_offer())
        self.assertIsNone(engine.current_expected_value())

        final_snap = engine.snapshot()
        self.assertEqual(final_snap.settlement, settlement)
        self.assertIsNone(final_snap.offer)
        self.assertIsNone(final_snap.expectation)
        self.assertFalse(final_snap.can_accept_offer)
        self.assertTrue(
            any(item.is_player and item.amount == player_amount for item in final_snap.prize_board)
        )

    def test_round_auto_advances_after_target_opens(self):
        engine = make_opening_engine()
        for opened_count in range(1, 8):
            box = next(box for box in engine.snapshot().boxes if not box.opened)
            result = engine.open_box(box.box_id)
            self.assertTrue(result.ok)
            snap = engine.snapshot()
            self.assertEqual(snap.round_number, 1)
            self.assertEqual(snap.opened_this_round, opened_count)
            self.assertTrue(snap.can_accept_offer)

        box = next(box for box in engine.snapshot().boxes if not box.opened)
        result = engine.open_box(box.box_id)
        self.assertTrue(result.ok)
        snap = engine.snapshot()
        self.assertEqual(snap.round_number, 2)
        self.assertEqual(snap.opened_this_round, 0)
        self.assertEqual(snap.round_target, 6)
        self.assertEqual(snap.offer_ratio, Decimal("0.32"))
        self.assertFalse(snap.can_accept_offer)
        self.assertEqual(len(snap.round_end_offers), 1)
        record = snap.round_end_offers[0]
        self.assertEqual(record.round_number, 1)
        self.assertEqual(record.ratio, Decimal("0.20"))
        self.assertEqual(
            record.offer,
            round_half_up(expected_fraction(engine) * Fraction(Decimal("0.20"))),
        )
        self.assertEqual(snap.offer, expected_offer(engine))
        self.assertEqual(snap.expectation, expected_expectation(engine))
        open_offers = [item[3] for item in engine._offer_records if item[0] == "open"]
        self.assertEqual(len(open_offers), 8)
        self.assertEqual(snap.highest_offer, max(open_offers))
        self.assertEqual(engine.current_offer(), snap.offer)

        blocked = engine.accept_offer(confirmed=True)
        self.assertFalse(blocked.ok)
        self.assertEqual(blocked.status, ActionStatus.INVALID)
        self.assertEqual(engine.snapshot(), snap)

    def test_all_rounds_progress_and_round6_entry(self):
        engine = make_opening_engine()
        for round_number in range(1, 6):
            self.assertEqual(engine.round_number, round_number)
            self.assertEqual(engine.round_target, ROUND_OPEN_COUNTS[round_number - 1])
            self.assertEqual(engine.offer_ratio, ROUND_OFFER_RATIOS[round_number - 1])
            self.assertEqual(engine.opened_this_round, 0)
            self.assertFalse(engine.can_accept_offer())
            open_next(engine, ROUND_OPEN_COUNTS[round_number - 1])

        snap = engine.snapshot()
        self.assertEqual(snap.round_number, 6)
        self.assertEqual(snap.opened_this_round, 0)
        self.assertEqual(snap.round_target, 2)
        self.assertEqual(snap.offer_ratio, Decimal("0.80"))
        self.assertEqual(snap.remaining_on_field, 2)
        self.assertEqual(snap.remaining_total, 3)
        self.assertFalse(snap.can_accept_offer)
        self.assertFalse(snap.final_decision_available)
        self.assertEqual(snap.offer, expected_offer(engine))
        self.assertEqual(
            [(item.round_number, item.ratio) for item in snap.round_end_offers],
            [(index, ROUND_OFFER_RATIOS[index - 1]) for index in range(1, 6)],
        )

        open_records = [item for item in engine._offer_records if item[0] == "open"]
        entry_records = [item for item in engine._offer_records if item[0] == "round6_entry"]
        self.assertEqual(len(open_records), 23)
        self.assertEqual(len(entry_records), 1)
        self.assertEqual(entry_records[0][1], 6)
        self.assertEqual(entry_records[0][2], Decimal("0.80"))
        self.assertEqual(entry_records[0][3], snap.offer)

        cumulative = (8, 14, 18, 21, 23)
        for record, count in zip(snap.round_end_offers, cumulative):
            self.assertEqual(record.offer, open_records[count - 1][3])
        all_offer_values = [item[3] for item in engine._offer_records]
        self.assertEqual(snap.highest_offer, max(all_offer_values))

        blocked = engine.accept_offer(confirmed=True)
        self.assertFalse(blocked.ok)
        self.assertEqual(blocked.status, ActionStatus.INVALID)
        self.assertEqual(engine.snapshot(), snap)

    def test_early_accept_mid_round_excludes_unfinished_round(self):
        engine = make_opening_engine()
        open_next(engine, ROUND_OPEN_COUNTS[0])
        open_next(engine, ROUND_OPEN_COUNTS[1])
        open_next(engine, 1)
        snap = engine.snapshot()
        self.assertEqual(snap.round_number, 3)
        offer = snap.offer
        records_len = len(engine._offer_records)

        result = engine.accept_offer(confirmed=True)
        self.assertTrue(result.ok)
        self.assertEqual(len(engine._offer_records), records_len)
        settlement = result.settlement
        self.assertIsNotNone(settlement)
        self.assertTrue(settlement.dealt)
        self.assertEqual(settlement.deal_round, 3)
        self.assertEqual([item.round_number for item in settlement.round_end_offers], [1, 2])
        self.assertEqual(settlement.round_end_offers, snap.round_end_offers)
        self.assertEqual(settlement.winnings, Decimal(offer))
        self.assertEqual(
            settlement.highest_offer,
            max(item[3] for item in engine._offer_records),
        )

    def test_actions_rejected_after_game_over(self):
        engine = make_opening_engine()
        open_next(engine, 1)
        self.assertTrue(engine.accept_offer(confirmed=True).ok)
        before = engine.snapshot()
        actions = (
            lambda: engine.select_player_box(2),
            lambda: engine.open_box(2),
            lambda: engine.accept_offer(confirmed=True),
            lambda: engine.final_open_and_settle(2),
        )
        for action in actions:
            result = action()
            self.assertFalse(result.ok)
            self.assertEqual(result.status, ActionStatus.INVALID)
            self.assertTrue(result.error)
            self.assertEqual(engine.snapshot(), before)


class FinalRoundTests(unittest.TestCase):
    def _engine_at_round6(self):
        engine = make_opening_engine()
        for round_number in range(1, 6):
            open_next(engine, ROUND_OPEN_COUNTS[round_number - 1])
        self.assertEqual(engine.round_number, 6)
        return engine

    def test_round6_cannot_accept_or_final_settle_before_first_open(self):
        engine = self._engine_at_round6()
        before = engine.snapshot()
        for result in (engine.accept_offer(confirmed=True), engine.accept_offer()):
            self.assertFalse(result.ok)
            self.assertEqual(result.status, ActionStatus.INVALID)
            self.assertEqual(engine.snapshot(), before)
        box = next(box for box in before.boxes if not box.opened)
        result = engine.final_open_and_settle(box.box_id)
        self.assertFalse(result.ok)
        self.assertEqual(result.status, ActionStatus.INVALID)
        self.assertTrue(result.error)
        self.assertEqual(engine.snapshot(), before)

    def test_round6_first_open_enables_accept_and_final_decision(self):
        engine = self._engine_at_round6()
        first_box = next(box for box in engine.snapshot().boxes if not box.opened)
        result = engine.open_box(first_box.box_id)
        self.assertTrue(result.ok)
        snap = engine.snapshot()
        self.assertEqual(snap.round_number, 6)
        self.assertEqual(snap.opened_this_round, 1)
        self.assertEqual(snap.remaining_on_field, 1)
        self.assertEqual(snap.remaining_total, 2)
        self.assertTrue(snap.can_accept_offer)
        self.assertTrue(snap.final_decision_available)
        self.assertEqual(snap.offer, expected_offer(engine))
        self.assertEqual(snap.expectation, expected_expectation(engine))
        self.assertEqual(snap.offer_ratio, Decimal("0.80"))
        all_values = [item[3] for item in engine._offer_records]
        self.assertEqual(snap.highest_offer, max(all_values))
        self.assertEqual(len([item for item in engine._offer_records if item[0] == "open"]), 24)

    def test_round6_last_box_requires_final_decision(self):
        engine = self._engine_at_round6()
        first_box = next(box for box in engine.snapshot().boxes if not box.opened)
        engine.open_box(first_box.box_id)
        snap = engine.snapshot()
        last_box = next(box for box in snap.boxes if not box.opened)
        result = engine.open_box(last_box.box_id)
        self.assertFalse(result.ok)
        self.assertEqual(result.status, ActionStatus.FINAL_DECISION_REQUIRED)
        self.assertTrue(result.final_decision_required)
        self.assertTrue(result.error)
        self.assertEqual(engine.snapshot(), snap)
        self.assertEqual(engine.state, GameEngine.STATE_OPENING)

    def test_round6_final_open_settles_player_box(self):
        engine = self._engine_at_round6()
        first_box = next(box for box in engine.snapshot().boxes if not box.opened)
        engine.open_box(first_box.box_id)
        snap = engine.snapshot()
        last_box = next(box for box in snap.boxes if not box.opened)
        records_len = len(engine._offer_records)
        highest_before = engine.highest_offer

        self.assertFalse(engine.final_open_and_settle(first_box.box_id).ok)
        self.assertEqual(engine.snapshot(), snap)
        self.assertFalse(engine.final_open_and_settle(0).ok)
        self.assertEqual(engine.snapshot(), snap)

        result = engine.final_open_and_settle(last_box.box_id)
        self.assertTrue(result.ok)
        self.assertEqual(result.opened_amount, engine._box_values[last_box.box_id])
        self.assertEqual(len(engine._offer_records), records_len)
        self.assertEqual(engine.state, GameEngine.STATE_OVER)

        settlement = result.settlement
        self.assertIsNotNone(settlement)
        player_amount = engine._player_amount
        self.assertFalse(settlement.dealt)
        self.assertIsNone(settlement.deal_round)
        self.assertEqual(settlement.winnings, player_amount)
        self.assertEqual(settlement.player_box_amount, player_amount)
        self.assertEqual(settlement.profit_loss, Decimal("0"))
        self.assertEqual(settlement.highest_offer, highest_before)
        self.assertEqual([item.round_number for item in settlement.round_end_offers], [1, 2, 3, 4, 5])
        self.assertEqual(engine.highest_offer, highest_before)
        self.assertEqual(engine.player_box_amount, player_amount)

        final = engine.snapshot()
        self.assertEqual(final.settlement, settlement)
        self.assertEqual(final.remaining_on_field, 0)
        self.assertEqual(len(final.boxes), 25)
        self.assertTrue(all(box.opened for box in final.boxes))
        self.assertIsNone(final.offer)
        self.assertIsNone(final.expectation)
        self.assertTrue(
            any(item.is_player and item.amount == player_amount for item in final.prize_board)
        )
        opened_values = [box.amount for box in final.boxes]
        self.assertEqual(sum(opened_values, Decimal(0)) + player_amount, sum(PRIZES))
        self.assertEqual(
            sorted(opened_values),
            sorted(prize for prize in PRIZES if prize != player_amount),
        )

    def test_round6_accept_after_first_open(self):
        engine = self._engine_at_round6()
        first_box = next(box for box in engine.snapshot().boxes if not box.opened)
        engine.open_box(first_box.box_id)
        snap = engine.snapshot()
        offer = snap.offer
        result = engine.accept_offer(confirmed=True)
        self.assertTrue(result.ok)
        settlement = result.settlement
        self.assertIsNotNone(settlement)
        player_amount = engine._player_amount
        self.assertTrue(settlement.dealt)
        self.assertEqual(settlement.deal_round, 6)
        self.assertEqual(settlement.winnings, Decimal(offer))
        self.assertEqual(settlement.profit_loss, Decimal(offer) - player_amount)
        self.assertEqual(
            settlement.highest_offer,
            max(item[3] for item in engine._offer_records),
        )
        self.assertEqual([item.round_number for item in settlement.round_end_offers], [1, 2, 3, 4, 5])
        final = engine.snapshot()
        self.assertEqual(final.remaining_on_field, 1)
        self.assertEqual(engine.state, GameEngine.STATE_OVER)

    def test_full_game_history_and_all_boxes_opened(self):
        engine = self._engine_at_round6()
        first_box = next(box for box in engine.snapshot().boxes if not box.opened)
        engine.open_box(first_box.box_id)
        last_box = next(box for box in engine.snapshot().boxes if not box.opened)
        self.assertTrue(engine.final_open_and_settle(last_box.box_id).ok)

        settlement = engine.settlement
        self.assertIsNotNone(settlement)
        open_records = [item for item in engine._offer_records if item[0] == "open"]
        entry_records = [item for item in engine._offer_records if item[0] == "round6_entry"]
        self.assertEqual(len(open_records), 24)
        self.assertEqual(len(entry_records), 1)
        expected_max = max(item[3] for item in engine._offer_records)
        self.assertEqual(engine.highest_offer, expected_max)
        self.assertEqual(settlement.highest_offer, expected_max)
        self.assertEqual(len(settlement.round_end_offers), 5)
        self.assertTrue(all(box.opened for box in engine.snapshot().boxes))


class ResetFormattingAndCliTests(unittest.TestCase):
    def test_new_game_resets_everything(self):
        engine = make_opening_engine(seed=5)
        open_next(engine, 1)
        self.assertTrue(engine.accept_offer(confirmed=True).ok)
        self.assertEqual(engine.state, GameEngine.STATE_OVER)

        snap = engine.new_game()
        self.assertEqual(engine.state, GameEngine.STATE_SELECT)
        self.assertIsNone(engine.selected_box_id)
        self.assertIsNone(engine.round_number)
        self.assertEqual(engine.opened_this_round, 0)
        self.assertIsNone(engine.highest_offer)
        self.assertEqual(engine.round_end_offers, ())
        self.assertIsNone(engine.settlement)
        self.assertIsNone(engine.player_box_amount)
        self.assertFalse(engine.can_accept_offer())
        self.assertFalse(engine.final_decision_available)
        self.assertIsNone(engine.current_offer())
        self.assertIsNone(engine.current_expected_value())
        self.assertEqual(snap.state, GameEngine.STATE_SELECT)
        self.assertTrue(all(not box.opened and box.amount is None for box in snap.boxes))
        self.assertTrue(
            all(not item.opened and not item.is_player for item in snap.prize_board)
        )

        self.assertTrue(engine.select_player_box(3).ok)
        self.assertEqual(engine.round_number, 1)
        self.assertEqual(engine.opened_this_round, 0)
        self.assertEqual(engine.offer_ratio, Decimal("0.20"))
        open_next(engine, 1)
        self.assertTrue(engine.can_accept_offer())

    def test_formatting_helpers(self):
        self.assertEqual(round_half_up(Fraction(1, 2)), 1)
        self.assertEqual(round_half_up(Fraction(3, 2)), 2)
        self.assertEqual(round_half_up(Fraction(5, 2)), 3)
        self.assertEqual(round_half_up(Fraction(7, 2)), 4)
        self.assertEqual(round_half_up(Fraction(2629507, 100)), 26295)
        self.assertEqual(round_half_up(Fraction(-3, 2)), -2)
        self.assertEqual(format_amount(Decimal("0.01")), "0.01")
        self.assertEqual(format_amount(Decimal("1")), "1")
        self.assertEqual(format_amount(Decimal("1000")), "1000")
        self.assertEqual(format_amount(Decimal("750000")), "750000")
        self.assertEqual(format_amount(Decimal("1000000")), "1000000")
        self.assertEqual(format_integer(26296), "26,296")
        self.assertEqual(format_integer(1000000), "1,000,000")
        self.assertEqual(format_ratio(Decimal("0.20")), "20%")
        self.assertEqual(format_ratio(Decimal("0.80")), "80%")

    def test_auto_cli_completes_full_game(self):
        engine = GameEngine(seed=7)
        buffer = io.StringIO()
        with contextlib.redirect_stdout(buffer):
            run_auto(engine)
        self.assertEqual(engine.state, GameEngine.STATE_OVER)
        settlement = engine.settlement
        self.assertIsNotNone(settlement)
        self.assertFalse(settlement.dealt)
        self.assertTrue(all(box.opened for box in engine.snapshot().boxes))
        output = buffer.getvalue()
        self.assertIn("游戏结算", output)
        self.assertIn("轮末报价", output)

    def test_interactive_cli_final_open_path(self):
        engine = GameEngine(seed=7)
        inputs = ["1"] + [str(box_id) for box_id in range(1, 25)] + ["o"]
        buffer = io.StringIO()
        with mock.patch("builtins.input", side_effect=inputs), contextlib.redirect_stdout(buffer):
            run_interactive(engine)
        self.assertEqual(engine.state, GameEngine.STATE_OVER)
        self.assertFalse(engine.settlement.dealt)
        self.assertIsNone(engine.settlement.deal_round)
        self.assertTrue(all(box.opened for box in engine.snapshot().boxes))

    def test_interactive_cli_accept_offer_path(self):
        engine = GameEngine(seed=7)
        inputs = ["1", "1", "a", "y"]
        buffer = io.StringIO()
        with mock.patch("builtins.input", side_effect=inputs), contextlib.redirect_stdout(buffer):
            run_interactive(engine)
        self.assertEqual(engine.state, GameEngine.STATE_OVER)
        self.assertTrue(engine.settlement.dealt)
        self.assertEqual(engine.settlement.deal_round, 1)

    def test_interactive_cli_invalid_inputs_then_accept(self):
        engine = GameEngine(seed=7)
        inputs = ["abc", "1", "99", "1", "a", "n", "a", "y"]
        buffer = io.StringIO()
        with mock.patch("builtins.input", side_effect=inputs), contextlib.redirect_stdout(buffer):
            run_interactive(engine)
        self.assertEqual(engine.state, GameEngine.STATE_OVER)
        self.assertTrue(engine.settlement.dealt)
        self.assertEqual(engine.settlement.deal_round, 1)


if __name__ == "__main__":
    unittest.main()
