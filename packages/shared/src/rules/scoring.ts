import type {
  EvaluatedAnswer,
  PlayerAnswerSubmission,
  QuestionRecord,
} from '../types/index.js';

export function evaluateMultipleChoiceAnswer(
  playerId: string,
  submission: PlayerAnswerSubmission | undefined,
  shuffledCorrectIndex: number,
  timerMs: number
): EvaluatedAnswer {
  if (!submission || submission.optionIndex === undefined) {
    return {
      playerId,
      submittedAt: Number.POSITIVE_INFINITY,
      elapsedMs: timerMs,
      isCorrect: false,
      pointsEarned: 0,
      defensiveBonusPoints: 0,
    };
  }
  const isCorrect = submission.optionIndex === shuffledCorrectIndex;
  const clampedElapsed = Math.max(0, Math.min(timerMs, submission.elapsedMs));
  const speedBonus = isCorrect ? Math.round(50 * ((timerMs - clampedElapsed) / Math.max(1, timerMs))) : 0;

  return {
    playerId,
    optionIndex: submission.optionIndex,
    submittedAt: submission.submittedAt,
    elapsedMs: clampedElapsed,
    isCorrect,
    pointsEarned: isCorrect ? 100 + speedBonus : 0,
    defensiveBonusPoints: 0,
  };
}

export function evaluateNumericalAnswer(
  playerId: string,
  question: QuestionRecord,
  submission: PlayerAnswerSubmission | undefined,
  timerMs: number
): EvaluatedAnswer {
  const correctValue = question.correctValue ?? 0;
  const tolExact = question.toleranceExact ?? 0;
  const tolClose = question.toleranceClose ?? Math.max(1, Math.round(Math.abs(correctValue) * 0.05));
  const tolMod = question.toleranceModerate ?? Math.max(3, Math.round(Math.abs(correctValue) * 0.15));

  if (!submission || submission.numericValue === undefined || !Number.isFinite(submission.numericValue)) {
    return {
      playerId,
      submittedAt: Number.POSITIVE_INFINITY,
      elapsedMs: timerMs,
      isCorrect: false,
      proximityTier: 'miss',
      distance: Number.POSITIVE_INFINITY,
      pointsEarned: 0,
      defensiveBonusPoints: 0,
    };
  }

  const distance = Math.abs(submission.numericValue - correctValue);
  const clampedElapsed = Math.max(0, Math.min(timerMs, submission.elapsedMs));
  const speedRatio = (timerMs - clampedElapsed) / Math.max(1, timerMs);

  let tier: 'exact' | 'close' | 'moderate' | 'miss' = 'miss';
  let basePoints = 0;
  if (distance <= tolExact) {
    tier = 'exact';
    basePoints = 150;
  } else if (distance <= tolClose) {
    tier = 'close';
    basePoints = 100;
  } else if (distance <= tolMod) {
    tier = 'moderate';
    basePoints = 50;
  }

  const speedBonus = basePoints > 0 ? Math.round(40 * speedRatio) : 0;

  return {
    playerId,
    numericValue: submission.numericValue,
    submittedAt: submission.submittedAt,
    elapsedMs: clampedElapsed,
    isCorrect: tier !== 'miss',
    proximityTier: tier,
    distance,
    pointsEarned: basePoints + speedBonus,
    defensiveBonusPoints: 0,
  };
}

/**
 * Definitive Numerical Tie-Breaker Winner Calculation:
 * 1. Smallest absolute difference |answer - correctValue| wins.
 * 2. If equal difference (including identical answers), earlier server-side timestamp (`submittedAt`) wins.
 * 3. If both timed out (Infinity), defender wins.
 */
export function resolveNumericalTiebreakerWinner(
  attackerEval: EvaluatedAnswer,
  defenderEval: EvaluatedAnswer
): 'attacker' | 'defender' {
  const attDist = attackerEval.distance ?? Number.POSITIVE_INFINITY;
  const defDist = defenderEval.distance ?? Number.POSITIVE_INFINITY;

  if (!Number.isFinite(attDist) && !Number.isFinite(defDist)) {
    return 'defender';
  }
  if (attDist < defDist) return 'attacker';
  if (defDist < attDist) return 'defender';

  // Equal absolute difference (or identical number): earlier server timestamp wins
  if (attackerEval.submittedAt < defenderEval.submittedAt) return 'attacker';
  if (defenderEval.submittedAt < attackerEval.submittedAt) return 'defender';
  if (attackerEval.elapsedMs < defenderEval.elapsedMs) return 'attacker';
  return 'defender';
}
