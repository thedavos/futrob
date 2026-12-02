import type { FixtureParticipantSlot } from "../entities/fixture-plan.ts";

/**
 * Lays the seeded slots out in standard bracket order, padded with byes to a power of two.
 * Opening Encounters are consecutive pairs (seed 1 vs N, N/2 vs N/2+1, ...) and each later
 * round pairs adjacent winners, so the best seeds meet last. Missing seeds become byes, which
 * therefore go to the best seeds and never meet each other. Qualifiers from the same group
 * swap opponents with another opening Encounter when that avoids an immediate rematch.
 */
export function arrangeOpeningKnockoutSlots(
  slots: readonly FixtureParticipantSlot[],
): FixtureParticipantSlot[] {
  const bracketSize = nextPowerOfTwo(Math.max(slots.length, 2));
  const arranged = standardSeedOrder(bracketSize).map(
    (seed): FixtureParticipantSlot => slots[seed - 1] ?? { kind: "bye" },
  );
  avoidSameGroupOpeners(arranged);
  return arranged;
}

/** Seed numbers by bracket position: [1, 8, 4, 5, 2, 7, 3, 6] for eight. */
function standardSeedOrder(bracketSize: number): number[] {
  let order = [1];
  while (order.length < bracketSize) {
    const size = order.length * 2;
    order = order.flatMap((seed) => [seed, size + 1 - seed]);
  }
  return order;
}

function avoidSameGroupOpeners(arranged: FixtureParticipantSlot[]): void {
  const awayPositions = Array.from({ length: arranged.length / 2 }, (_, index) => index * 2 + 1);
  const clashes = (awayPosition: number) =>
    sameGroup(arranged[awayPosition - 1], arranged[awayPosition]);

  for (const awayPosition of awayPositions) {
    if (!clashes(awayPosition)) continue;
    for (const otherPosition of awayPositions) {
      if (otherPosition === awayPosition || arranged[otherPosition]?.kind === "bye") continue;
      swap(arranged, awayPosition, otherPosition);
      if (!clashes(awayPosition) && !clashes(otherPosition)) break;
      swap(arranged, awayPosition, otherPosition);
    }
  }
}

function sameGroup(
  home: FixtureParticipantSlot | undefined,
  away: FixtureParticipantSlot | undefined,
): boolean {
  return (
    home?.kind === "group-rank" &&
    away?.kind === "group-rank" &&
    home.stageId === away.stageId &&
    home.groupId === away.groupId
  );
}

function swap(slots: FixtureParticipantSlot[], left: number, right: number): void {
  const held = slots[left];
  const other = slots[right];
  if (!held || !other) return;
  slots[left] = other;
  slots[right] = held;
}

function nextPowerOfTwo(value: number): number {
  let result = 1;
  while (result < value) result *= 2;
  return result;
}
