from __future__ import annotations

import argparse
from decimal import Decimal
from typing import Optional, Sequence

from config import BOX_COUNT, GRID_SIZE
from engine import (
    GameEngine,
    GameSnapshot,
    RoundEndOffer,
    Settlement,
    format_amount,
    format_integer,
    format_ratio,
)


def format_money(value: Decimal) -> str:
    if value == value.to_integral_value():
        return format_integer(int(value))
    return f"{value:,.2f}"


def format_profit_loss(value: Decimal) -> str:
    if value > 0:
        return f"赚 +{format_money(value)}"
    if value < 0:
        return f"亏 -{format_money(-value)}"
    return "持平 0"


def format_optional_int(value: Optional[int]) -> str:
    return format_integer(value) if value is not None else "-"


def print_round_end_offers(offers: Sequence[RoundEndOffer]) -> None:
    if not offers:
        print("轮末报价：暂无（完成整轮后记录）")
        return
    parts = [
        f"第 {offer.round_number} 轮（{format_ratio(offer.ratio)}）{format_integer(offer.offer)}"
        for offer in offers
    ]
    print("轮末报价：" + "；".join(parts))


def print_box_grid(snap: GameSnapshot) -> None:
    print("场上箱子（已开显示金额，未开显示编号）：")
    for row in range(GRID_SIZE):
        cells = []
        for box in snap.boxes:
            if box.row != row:
                continue
            if box.opened and box.amount is not None:
                text = format_amount(box.amount)
            else:
                text = str(box.box_id)
            cells.append(f"[{text}]".rjust(12))
        print("".join(cells))


def print_board(snap: GameSnapshot) -> None:
    ratio_text = format_ratio(snap.offer_ratio) if snap.offer_ratio is not None else "-"
    target_text = str(snap.round_target) if snap.round_target is not None else "-"
    print(
        f"\n第 {snap.round_number}/{snap.total_rounds} 轮 | "
        f"本轮已开 {snap.opened_this_round}/{target_text} | "
        f"场上剩余 {snap.remaining_on_field} 箱 | "
        f"当前期望 {format_optional_int(snap.expectation)} | "
        f"比例 {ratio_text} | "
        f"当前报价 {format_optional_int(snap.offer)} | "
        f"历史最高报价 {format_optional_int(snap.highest_offer)}"
    )
    print_box_grid(snap)
    print_round_end_offers(snap.round_end_offers)


def print_settlement(settlement: Optional[Settlement]) -> None:
    if settlement is None:
        return
    print("\n" + "=" * 46)
    print("游戏结算")
    print("=" * 46)
    print(f"是否成交：{'是（接受报价）' if settlement.dealt else '否（第 6 轮开箱结算）'}")
    print(f"成交轮次：{settlement.deal_round if settlement.deal_round is not None else '无'}")
    print(f"获得金额：{format_money(settlement.winnings)}")
    print(f"玩家箱真实金额：{format_money(settlement.player_box_amount)}")
    print(f"盈亏对比：{format_profit_loss(settlement.profit_loss)}")
    print(f"历史最高报价：{format_optional_int(settlement.highest_offer)}")
    print_round_end_offers(settlement.round_end_offers)


def parse_box_id(text: str) -> Optional[int]:
    try:
        return int(text)
    except (TypeError, ValueError):
        return None


def confirm(prompt: str) -> bool:
    while True:
        answer = input(prompt).strip().lower()
        if answer in ("y", "yes"):
            return True
        if answer in ("n", "no"):
            return False
        print("请输入 y 或 n。")


def print_round_transition(before: GameSnapshot, engine: GameEngine) -> None:
    if engine.state != engine.STATE_OPENING:
        return
    after = engine.snapshot()
    if after.round_number != before.round_number:
        print(f"第 {before.round_number} 轮已开满，自动进入第 {after.round_number} 轮。")


def run_interactive(engine: GameEngine) -> None:
    print("《箱子报价》命令行模拟")
    print(f"请在 1~{BOX_COUNT} 中选择一个箱子作为你的玩家箱（金额将被隐藏）。")
    while engine.state == engine.STATE_SELECT:
        raw = input("玩家箱编号> ").strip()
        result = engine.select_player_box(parse_box_id(raw))
        if not result:
            print(f"无效操作：{result.error}")
    print(f"已选择箱子 {engine.selected_box_id}，进入第 1 轮。")

    while engine.state == engine.STATE_OPENING:
        snap = engine.snapshot()
        print_board(snap)

        if snap.final_decision_available:
            print(f"\n第 6 轮只剩最后 1 个场上箱子，当前报价：{format_optional_int(snap.offer)}")
            print("  a. 接受报价（按当前报价成交）")
            print("  o. 确认开箱（打开最后 1 个场上箱子，直接结算玩家箱真实金额）")
            choice = input("请选择 a / o> ").strip().lower()
            if choice == "a":
                if confirm("接受报价前二次确认，确认成交？(y/n): "):
                    result = engine.accept_offer(confirmed=True)
                    print_settlement(result.settlement)
                    return
            elif choice == "o":
                last_box = next(box for box in snap.boxes if not box.opened)
                result = engine.final_open_and_settle(last_box.box_id)
                if not result:
                    print(f"无效操作：{result.error}")
                    continue
                print(
                    f"打开最后 1 个场上箱子 {last_box.box_id}，"
                    f"开出金额：{format_money(result.opened_amount)}"
                )
                print_settlement(result.settlement)
                return
            else:
                print("无效输入，请输入 a 或 o。")
            continue

        if snap.can_accept_offer:
            print(
                f"\n可接受当前报价：{format_optional_int(snap.offer)}"
                "（输入 a 接受报价，或输入箱子编号开箱）"
            )
        else:
            print(f"\n本轮尚未开箱，暂不能接受报价（输入 1~{BOX_COUNT} 的箱子编号开箱）")

        raw = input("> ").strip().lower()
        if raw == "a":
            if not snap.can_accept_offer:
                print("无效操作：本轮必须先打开至少 1 个场上箱子。")
                continue
            if confirm("接受报价前二次确认，确认成交？(y/n): "):
                result = engine.accept_offer(confirmed=True)
                print_settlement(result.settlement)
                return
            continue

        box_id = parse_box_id(raw)
        result = engine.open_box(box_id)
        if not result:
            print(f"无效操作：{result.error}")
            continue
        print(f"打开箱子 {box_id}，开出金额：{format_money(result.opened_amount)}")
        print_round_transition(snap, engine)


def run_auto(engine: GameEngine) -> None:
    print("《箱子报价》自动演示（不接受报价，一直开到第 6 轮终局开箱）")
    result = engine.select_player_box(1)
    if not result:
        raise RuntimeError(result.error)
    print("自动选择玩家箱：箱子 1")

    while engine.state == engine.STATE_OPENING:
        snap = engine.snapshot()
        print_board(snap)

        if snap.final_decision_available:
            last_box = next(box for box in snap.boxes if not box.opened)
            result = engine.final_open_and_settle(last_box.box_id)
            if not result:
                raise RuntimeError(result.error)
            print(
                f"终局开箱：打开最后 1 个场上箱子 {last_box.box_id}，"
                f"开出金额：{format_money(result.opened_amount)}"
            )
            print_settlement(result.settlement)
            return

        box = next(box for box in snap.boxes if not box.opened)
        result = engine.open_box(box.box_id)
        if not result:
            raise RuntimeError(result.error)
        print(f"打开箱子 {box.box_id}，开出金额：{format_money(result.opened_amount)}")
        print_round_transition(snap, engine)


def main(argv: Optional[Sequence[str]] = None) -> None:
    parser = argparse.ArgumentParser(description="《箱子报价》(Gambling Box) 命令行模拟")
    parser.add_argument("--seed", type=int, default=None, help="随机种子，用于复现同一局")
    parser.add_argument(
        "--auto",
        action="store_true",
        help="自动完成一局：不接受报价，最终第 6 轮开箱结算",
    )
    args = parser.parse_args(argv)

    engine = GameEngine(seed=args.seed)
    if args.auto:
        run_auto(engine)
        return

    while True:
        run_interactive(engine)
        if not confirm("再来一局？(y/n): "):
            print("游戏结束，再见！")
            return
        engine.new_game()


if __name__ == "__main__":
    main()
