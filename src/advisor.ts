import type { GameSnapshot } from './engine';

export type AdviceTier = 'all-in' | 'wait' | 'consider-fold' | 'run';

export interface MushroomAdvice {
  tier: AdviceTier;
  text: string;
  /** 剩余未开金额中大于当前报价的比例（0~1） */
  probability: number;
  /** 剩余未开金额中大于当前报价的个数 */
  betterCount: number;
  /** 剩余未开金额总个数（含玩家自己的箱子） */
  remainingCount: number;
}

/**
 * 蘑菇猫建议阈值：按当前奖池分布校准，使四档在实际对局中分布更均衡。
 * 实测随机对局各阶段 P 的典型范围为 0.25~0.45，因此将三处阈值取在分位附近。
 */
export const ADVICE_THRESHOLDS = {
  allIn: 0.42,
  wait: 0.36,
  considerFold: 0.3,
} as const;

const ADVICE_TEXT: Record<AdviceTier, string> = {
  'all-in': '全力梭哈开箱！',
  wait: '再开几个观望观望',
  'consider-fold': '可以考虑撤了...',
  run: '快跑快跑',
};

export function getAdviceTier(probability: number): AdviceTier {
  if (probability >= ADVICE_THRESHOLDS.allIn) {
    return 'all-in';
  }
  if (probability >= ADVICE_THRESHOLDS.wait) {
    return 'wait';
  }
  if (probability >= ADVICE_THRESHOLDS.considerFold) {
    return 'consider-fold';
  }
  return 'run';
}

/**
 * 根据当前局面给出蘑菇猫的建议。
 * 只有已开出本轮至少 1 个箱子、当前有可接受报价时才返回建议。
 */
export function getMushroomAdvice(snapshot: GameSnapshot): MushroomAdvice | null {
  if (
    snapshot.state !== 'OPENING' ||
    !snapshot.canAcceptOffer ||
    snapshot.offer === null
  ) {
    return null;
  }

  const remaining = snapshot.prizeBoard.filter((item) => !item.opened);
  if (remaining.length === 0) {
    return null;
  }

  const offerCents = snapshot.offer * 100;
  const betterCount = remaining.filter((item) => item.amount > offerCents).length;
  const probability = betterCount / remaining.length;
  const tier = getAdviceTier(probability);

  return {
    tier,
    text: ADVICE_TEXT[tier],
    probability,
    betterCount,
    remainingCount: remaining.length,
  };
}
