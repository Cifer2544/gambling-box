from __future__ import annotations

from decimal import Decimal
from typing import Tuple

PRIZES: Tuple[Decimal, ...] = (
    Decimal("0.01"),
    Decimal("1"),
    Decimal("5"),
    Decimal("10"),
    Decimal("25"),
    Decimal("50"),
    Decimal("75"),
    Decimal("100"),
    Decimal("200"),
    Decimal("300"),
    Decimal("400"),
    Decimal("500"),
    Decimal("750"),
    Decimal("1000"),
    Decimal("5000"),
    Decimal("10000"),
    Decimal("25000"),
    Decimal("50000"),
    Decimal("75000"),
    Decimal("100000"),
    Decimal("200000"),
    Decimal("300000"),
    Decimal("400000"),
    Decimal("500000"),
    Decimal("750000"),
    Decimal("1000000"),
)

ROUND_OPEN_COUNTS: Tuple[int, ...] = (8, 6, 4, 3, 2, 2)

ROUND_OFFER_RATIOS: Tuple[Decimal, ...] = (
    Decimal("0.20"),
    Decimal("0.32"),
    Decimal("0.44"),
    Decimal("0.56"),
    Decimal("0.68"),
    Decimal("0.80"),
)

BOX_COUNT = 25
GRID_SIZE = 5
TOTAL_ROUNDS = len(ROUND_OPEN_COUNTS)
PRIZE_BOARD_ROWS = len(PRIZES) // 2
