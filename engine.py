from __future__ import annotations

import math
import random
from dataclasses import dataclass
from decimal import Decimal
from enum import Enum
from fractions import Fraction
from typing import Dict, List, Optional, Tuple

from config import (
    BOX_COUNT,
    GRID_SIZE,
    PRIZES,
    PRIZE_BOARD_ROWS,
    ROUND_OFFER_RATIOS,
    ROUND_OPEN_COUNTS,
    TOTAL_ROUNDS,
)


def round_half_up(value: Fraction) -> int:
    """四舍五入取整（半数向上）。"""
    if value < 0:
        return -math.floor(-value + Fraction(1, 2))
    return math.floor(value + Fraction(1, 2))


def format_amount(value: Decimal) -> str:
    """金额文本：只有 0.01 带小数，其余金额显示为整数。"""
    return format(value.normalize(), "f")


def format_integer(value: int) -> str:
    """整数千分位格式化，用于报价、期望、金额展示。"""
    return f"{value:,}"


def format_ratio(ratio: Decimal) -> str:
    """报价比例格式化，例如 0.20 -> '20%'。"""
    percent = ratio * 100
    if percent == percent.to_integral_value():
        return f"{int(percent)}%"
    return f"{format(percent.normalize(), 'f')}%"


class ActionStatus(str, Enum):
    OK = "ok"
    INVALID = "invalid"
    CONFIRMATION_REQUIRED = "confirmation_required"
    FINAL_DECISION_REQUIRED = "final_decision_required"


@dataclass(frozen=True)
class RoundEndOffer:
    round_number: int
    ratio: Decimal
    offer: int


@dataclass(frozen=True)
class Settlement:
    dealt: bool
    deal_round: Optional[int]
    winnings: Decimal
    player_box_amount: Decimal
    profit_loss: Decimal
    highest_offer: Optional[int]
    round_end_offers: Tuple[RoundEndOffer, ...]


@dataclass(frozen=True)
class ActionResult:
    """引擎动作结果；非法操作不会改变任何状态。"""

    status: ActionStatus
    error: Optional[str] = None
    opened_amount: Optional[Decimal] = None
    settlement: Optional[Settlement] = None

    @property
    def ok(self) -> bool:
        return self.status is ActionStatus.OK

    @property
    def confirmation_required(self) -> bool:
        return self.status is ActionStatus.CONFIRMATION_REQUIRED

    @property
    def final_decision_required(self) -> bool:
        return self.status is ActionStatus.FINAL_DECISION_REQUIRED

    def __bool__(self) -> bool:
        return self.ok


@dataclass(frozen=True)
class BoxView:
    box_id: int
    row: int
    column: int
    opened: bool
    amount: Optional[Decimal]


@dataclass(frozen=True)
class PrizeBoardItem:
    amount: Decimal
    label: str
    row: int
    column: int
    opened: bool
    is_player: bool

    @property
    def taken(self) -> bool:
        return self.opened or self.is_player


@dataclass(frozen=True)
class GameSnapshot:
    """只读界面快照，后续 UI 只依赖该对象渲染。"""

    state: str
    round_number: Optional[int]
    total_rounds: int
    opened_this_round: int
    round_target: Optional[int]
    remaining_on_field: int
    remaining_total: int
    expectation: Optional[int]
    offer_ratio: Optional[Decimal]
    offer: Optional[int]
    can_accept_offer: bool
    final_decision_available: bool
    highest_offer: Optional[int]
    round_end_offers: Tuple[RoundEndOffer, ...]
    boxes: Tuple[BoxView, ...]
    prize_board: Tuple[PrizeBoardItem, ...]
    settlement: Optional[Settlement]


class GameEngine:
    STATE_SELECT = "SELECT_BOX"
    STATE_OPENING = "OPENING"
    STATE_OVER = "GAME_OVER"

    def __init__(self, seed: Optional[int] = None, rng: Optional[random.Random] = None) -> None:
        self._rng = rng if rng is not None else random.Random(seed)
        self._reset()

    def _reset(self) -> None:
        self._state = self.STATE_SELECT
        self._selected_box_id: Optional[int] = None
        self._player_amount: Optional[Decimal] = None
        self._box_values: Dict[int, Decimal] = {}
        self._opened: Dict[int, Decimal] = {}
        self._round_index = 0
        self._opened_this_round = 0
        self._offer_records: List[Tuple[str, int, Decimal, int]] = []
        self._round_end_offers: List[RoundEndOffer] = []
        self._highest_offer: Optional[int] = None
        self._settlement: Optional[Settlement] = None

    @property
    def state(self) -> str:
        return self._state

    @property
    def selected_box_id(self) -> Optional[int]:
        return self._selected_box_id

    @property
    def round_number(self) -> Optional[int]:
        if self._state == self.STATE_SELECT:
            return None
        return self._round_index + 1

    @property
    def round_target(self) -> Optional[int]:
        if self._state == self.STATE_SELECT:
            return None
        return ROUND_OPEN_COUNTS[self._round_index]

    @property
    def opened_this_round(self) -> int:
        return self._opened_this_round

    @property
    def offer_ratio(self) -> Optional[Decimal]:
        if self._state == self.STATE_SELECT:
            return None
        return ROUND_OFFER_RATIOS[self._round_index]

    @property
    def highest_offer(self) -> Optional[int]:
        return self._highest_offer

    @property
    def round_end_offers(self) -> Tuple[RoundEndOffer, ...]:
        return tuple(self._round_end_offers)

    @property
    def settlement(self) -> Optional[Settlement]:
        return self._settlement

    @property
    def player_box_amount(self) -> Optional[Decimal]:
        """玩家箱真实金额只在结算后揭示。"""
        if self._state != self.STATE_OVER:
            return None
        return self._player_amount

    @property
    def final_decision_available(self) -> bool:
        return (
            self._state == self.STATE_OPENING
            and self._round_index == TOTAL_ROUNDS - 1
            and self._opened_this_round >= 1
            and self._remaining_field_count() == 1
        )

    def new_game(self) -> GameSnapshot:
        """完全重置为选箱阶段（再来一局）。"""
        self._reset()
        return self.snapshot()

    def select_player_box(self, box_id: int) -> ActionResult:
        """选箱阶段：选定玩家箱，抽取隐藏金额并重新洗牌分配 25 个展示箱。"""
        if self._state != self.STATE_SELECT:
            return ActionResult(ActionStatus.INVALID, "当前不在选箱阶段，不能选择玩家箱")
        if not self._valid_box_id(box_id):
            return ActionResult(ActionStatus.INVALID, f"箱子编号无效，请输入 1~{BOX_COUNT} 的整数")

        prizes = list(PRIZES)
        self._player_amount = prizes.pop(self._rng.randrange(len(prizes)))
        self._rng.shuffle(prizes)
        self._box_values = {
            index: prizes[index - 1] for index in range(1, BOX_COUNT + 1)
        }
        self._opened = {}
        self._round_index = 0
        self._opened_this_round = 0
        self._offer_records = []
        self._round_end_offers = []
        self._highest_offer = None
        self._settlement = None
        self._selected_box_id = box_id
        self._state = self.STATE_OPENING
        return ActionResult(ActionStatus.OK)

    def can_accept_offer(self) -> bool:
        return self._state == self.STATE_OPENING and self._opened_this_round >= 1

    def current_expected_value(self) -> Optional[int]:
        if self._state != self.STATE_OPENING:
            return None
        return round_half_up(self._expectation_fraction())

    def current_offer(self) -> Optional[int]:
        if self._state != self.STATE_OPENING:
            return None
        ratio = ROUND_OFFER_RATIOS[self._round_index]
        return round_half_up(self._expectation_fraction() * Fraction(ratio))

    def open_box(self, box_id: int) -> ActionResult:
        """打开一个场上箱子；第 6 轮最后 1 个场上箱子只能走终局决策。"""
        if self._state != self.STATE_OPENING:
            return ActionResult(ActionStatus.INVALID, "当前不在开箱阶段，不能打开箱子")
        if not self._valid_box_id(box_id):
            return ActionResult(ActionStatus.INVALID, f"箱子编号无效，请输入 1~{BOX_COUNT} 的整数")
        if box_id in self._opened:
            return ActionResult(ActionStatus.INVALID, f"箱子 {box_id} 已经打开过了")
        if self.final_decision_available:
            return ActionResult(
                ActionStatus.FINAL_DECISION_REQUIRED,
                "第 6 轮只剩最后 1 个场上箱子，请选择接受报价或确认开箱",
            )

        value = self._box_values[box_id]
        self._opened[box_id] = value
        self._opened_this_round += 1

        round_index = self._round_index
        round_number = round_index + 1
        ratio = ROUND_OFFER_RATIOS[round_index]
        offer = self.current_offer()
        assert offer is not None
        self._record_offer("open", round_number, ratio, offer)

        target = ROUND_OPEN_COUNTS[round_index]
        if round_index < TOTAL_ROUNDS - 1 and self._opened_this_round >= target:
            self._round_end_offers.append(RoundEndOffer(round_number, ratio, offer))
            self._round_index += 1
            self._opened_this_round = 0
            if self._round_index == TOTAL_ROUNDS - 1:
                entry_ratio = ROUND_OFFER_RATIOS[self._round_index]
                entry_offer = self.current_offer()
                assert entry_offer is not None
                self._record_offer(
                    "round6_entry",
                    self._round_index + 1,
                    entry_ratio,
                    entry_offer,
                )

        return ActionResult(ActionStatus.OK, opened_amount=value)

    def accept_offer(self, confirmed: bool = False) -> ActionResult:
        """接受当前报价；confirmed=False 时只返回需要二次确认，不改变状态。"""
        if self._state != self.STATE_OPENING:
            return ActionResult(ActionStatus.INVALID, "当前不在开箱阶段，不能接受报价")
        if not self.can_accept_offer():
            return ActionResult(ActionStatus.INVALID, "本轮尚未打开任何箱子，不能接受报价")
        if not confirmed:
            return ActionResult(ActionStatus.CONFIRMATION_REQUIRED, "接受报价前需要二次确认")

        offer = self.current_offer()
        assert offer is not None
        self._settle(dealt=True, deal_round=self._round_index + 1, winnings=Decimal(offer))
        return ActionResult(ActionStatus.OK, settlement=self._settlement)

    def final_open_and_settle(self, box_id: int) -> ActionResult:
        """第 6 轮确认开箱：打开最后 1 个场上箱子，直接结算玩家箱真实金额。"""
        if self._state != self.STATE_OPENING:
            return ActionResult(ActionStatus.INVALID, "当前不在开箱阶段，不能进行终局开箱")
        if self._round_index != TOTAL_ROUNDS - 1:
            return ActionResult(ActionStatus.INVALID, "只有第 6 轮才能进行终局开箱结算")
        if self._opened_this_round < 1 or self._remaining_field_count() != 1:
            return ActionResult(
                ActionStatus.INVALID,
                "第 6 轮必须先打开 1 个场上箱子，并只剩最后 1 个时才能终局开箱",
            )
        if not self._valid_box_id(box_id):
            return ActionResult(ActionStatus.INVALID, f"箱子编号无效，请输入 1~{BOX_COUNT} 的整数")
        if box_id in self._opened:
            return ActionResult(ActionStatus.INVALID, f"箱子 {box_id} 已经打开过了")

        last_value = self._box_values[box_id]
        self._opened[box_id] = last_value
        self._opened_this_round += 1
        player_amount = self._player_amount
        assert player_amount is not None
        self._settle(dealt=False, deal_round=None, winnings=player_amount)
        return ActionResult(ActionStatus.OK, opened_amount=last_value, settlement=self._settlement)

    def snapshot(self) -> GameSnapshot:
        opening = self._state == self.STATE_OPENING
        if self._state == self.STATE_SELECT:
            round_number = None
            round_target = None
            offer_ratio = None
        else:
            round_number = self._round_index + 1
            round_target = ROUND_OPEN_COUNTS[self._round_index]
            offer_ratio = ROUND_OFFER_RATIOS[self._round_index]

        remaining_on_field = (
            BOX_COUNT if self._state == self.STATE_SELECT else self._remaining_field_count()
        )
        remaining_total = remaining_on_field + (0 if self._state == self.STATE_OVER else 1)

        boxes = tuple(
            BoxView(
                box_id=box_id,
                row=(box_id - 1) // GRID_SIZE,
                column=(box_id - 1) % GRID_SIZE,
                opened=box_id in self._opened,
                amount=self._opened.get(box_id),
            )
            for box_id in range(1, BOX_COUNT + 1)
        )

        if opening:
            fraction = self._expectation_fraction()
            expectation = round_half_up(fraction)
            offer = round_half_up(fraction * Fraction(offer_ratio))
        else:
            expectation = None
            offer = None

        return GameSnapshot(
            state=self._state,
            round_number=round_number,
            total_rounds=TOTAL_ROUNDS,
            opened_this_round=self._opened_this_round,
            round_target=round_target,
            remaining_on_field=remaining_on_field,
            remaining_total=remaining_total,
            expectation=expectation,
            offer_ratio=offer_ratio,
            offer=offer,
            can_accept_offer=self.can_accept_offer(),
            final_decision_available=self.final_decision_available,
            highest_offer=self._highest_offer,
            round_end_offers=tuple(self._round_end_offers),
            boxes=boxes,
            prize_board=self._build_prize_board(),
            settlement=self._settlement,
        )

    def _valid_box_id(self, box_id: object) -> bool:
        return (
            isinstance(box_id, int)
            and not isinstance(box_id, bool)
            and 1 <= box_id <= BOX_COUNT
        )

    def _remaining_field_count(self) -> int:
        return BOX_COUNT - len(self._opened)

    def _remaining_values(self) -> List[Decimal]:
        if self._player_amount is None:
            return []
        values = [self._player_amount]
        for box_id, value in self._box_values.items():
            if box_id not in self._opened:
                values.append(value)
        return values

    def _expectation_fraction(self) -> Fraction:
        values = self._remaining_values()
        return sum((Fraction(value) for value in values), Fraction(0)) / len(values)

    def _record_offer(self, source: str, round_number: int, ratio: Decimal, offer: int) -> None:
        self._offer_records.append((source, round_number, ratio, offer))
        if self._highest_offer is None or offer > self._highest_offer:
            self._highest_offer = offer

    def _settle(self, dealt: bool, deal_round: Optional[int], winnings: Decimal) -> None:
        player_amount = self._player_amount
        assert player_amount is not None
        self._settlement = Settlement(
            dealt=dealt,
            deal_round=deal_round,
            winnings=winnings,
            player_box_amount=player_amount,
            profit_loss=winnings - player_amount,
            highest_offer=self._highest_offer,
            round_end_offers=tuple(self._round_end_offers),
        )
        self._state = self.STATE_OVER

    def _build_prize_board(self) -> Tuple[PrizeBoardItem, ...]:
        opened_amounts = set(self._opened.values())
        reveal_player = self._state == self.STATE_OVER
        columns = (PRIZES[:PRIZE_BOARD_ROWS], PRIZES[PRIZE_BOARD_ROWS:])
        items: List[PrizeBoardItem] = []
        for column, amounts in enumerate(columns):
            for row, amount in enumerate(amounts):
                items.append(
                    PrizeBoardItem(
                        amount=amount,
                        label=format_amount(amount),
                        row=row,
                        column=column,
                        opened=amount in opened_amounts,
                        is_player=reveal_player and amount == self._player_amount,
                    )
                )
        return tuple(items)
