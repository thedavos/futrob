import type { FixtureParticipantSlot } from "../entities/fixture-plan.ts";

/**
 * Lays out the opening round in standard bracket order, read as adjacent pairs (0-1, 2-3, …)
 * whose winners meet next round. The list order is the seed order; missing seeds are byes,
 * so byes fall to the best seeds and never meet each other. With eight seeds the draw is
 * 1v8, 4v5, 2v7, 3v6, then 1v4 and 2v3, then 1v2.
 *
 * Group qualifiers keep that order, except that a same-group opening pair swaps its lower
 * seed with the nearest seed that clears the clash, when one exists.
 */
export function arrangeOpeningKnockoutSlots(
  slots: readonly FixtureParticipantSlot[],
): FixtureParticipantSlot[] {
  const seedOrder = standardSeedOrder(nextPowerOfTwo(Math.max(slots.length, 2)));
  const arranged = seedOrder.map((seed) => slots[seed - 1] ?? byeSlot());
  if (slots.every((slot) => slot.kind === "group-rank")) {
    separateSameGroupPairs(arranged, seedOrder);
  }
  return arranged;
}

/** Seeds by bracket position: each pair is `seed` vs `size + 1 - seed`, better seed first. */
export function standardSeedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const pairSum = order.length * 2 + 1;
    order = order.flatMap((seed) => [seed, pairSum - seed]);
  }
  return order;
}

function separateSameGroupPairs(
  arranged: FixtureParticipantSlot[],
  seedOrder: readonly number[],
): void {
  const seedAt = (position: number) => seedOrder[position] ?? 0;
  const partnerOf = (position: number) => position ^ 1;
  const clash = (left: number, right: number) => sameGroup(arranged[left], arranged[right]);
  const swap = (left: number, right: number) => {
    const held = arranged[left];
    arranged[left] = arranged[right] ?? byeSlot();
    arranged[right] = held ?? byeSlot();
  };

  for (let home = 0; home < arranged.length; home += 2) {
    const away = home + 1;
    if (!clash(home, away)) continue;
    const candidates = arranged
      .map((_, position) => position)
      .filter(
        (position) =>
          position !== home &&
          position !== away &&
          arranged[position]?.kind !== "bye" &&
          arranged[partnerOf(position)]?.kind !== "bye",
      )
      .sort(
        (left, right) =>
          Math.abs(seedAt(left) - seedAt(away)) - Math.abs(seedAt(right) - seedAt(away)) ||
          seedAt(left) - seedAt(right),
      );
    for (const candidate of candidates) {
      swap(away, candidate);
      if (!clash(home, away) && !clash(candidate, partnerOf(candidate))) break;
      swap(away, candidate);
    }
  }
}

function sameGroup(
  left: FixtureParticipantSlot | undefined,
  right: FixtureParticipantSlot | undefined,
): boolean {
  return (
    left?.kind === "group-rank" &&
    right?.kind === "group-rank" &&
    left.stageId === right.stageId &&
    left.groupId === right.groupId
  );
}

function byeSlot(): FixtureParticipantSlot {
  return { kind: "bye" };
}

function nextPowerOfTwo(value: number): number {
  let result = 1;
  while (result < value) result *= 2;
  return result;
}
