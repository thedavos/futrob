import * as stylex from "@stylexjs/stylex";
import { media } from "@futrob/ui/styles/media.stylex";

export const profileLayout = stylex.create({
  charts: {
    display: "grid",
    gap: "1.5rem",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.lg]: "minmax(0, 1.9fr) minmax(0, 1fr)",
    },
  },
});
