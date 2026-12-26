type Point = { readonly x: number; readonly y: number };

/** Position of a 0–100 score on one axis; the first axis points up and the rest go clockwise. */
export function radarPoint(
  center: Point,
  radius: number,
  index: number,
  axes: number,
  score: number,
): Point {
  const angle = (index / axes) * Math.PI * 2 - Math.PI / 2;
  const distance = (radius * score) / 100;
  return { x: center.x + Math.cos(angle) * distance, y: center.y + Math.sin(angle) * distance };
}

type RadarOutline = { readonly points: readonly Point[]; readonly closed: boolean };

/** Known vertices. The outline closes only with every score, so a gap never reads as zero. */
export function radarOutline(
  scores: readonly (number | null)[],
  center: Point,
  radius: number,
): RadarOutline {
  const points = scores.flatMap((score, i) =>
    score === null ? [] : [radarPoint(center, radius, i, scores.length, score)],
  );
  return { points, closed: points.length === scores.length && points.length >= 3 };
}
