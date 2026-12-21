import { TShirtIcon } from "@phosphor-icons/react";
import { applyStyles, Caption, Heading, typography } from "@futrob/ui";
import type { GetMyGameProfileResponse } from "@futrob/api-contracts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { profileLayout } from "./player-profile-layout.ts";
import { styles } from "./player-comparison.styles.ts";
type Ready = Extract<
  NonNullable<Extract<GetMyGameProfileResponse, { status: "ready" }>["insights"]>,
  { status: "ready" }
>;
const positions = {
  attack: ["player.matchDetail.position.forward", "player.matchDetail.position.short.forward", 32],
  midfield: [
    "player.matchDetail.position.midfielder",
    "player.matchDetail.position.short.midfielder",
    80,
  ],
  defense: [
    "player.matchDetail.position.defender",
    "player.matchDetail.position.short.defender",
    128,
  ],
  goalkeeper: [
    "player.matchDetail.position.goalkeeper",
    "player.matchDetail.position.short.goalkeeper",
    170,
  ],
  unknown: ["player.position.unknown", null, null],
} as const;

export function RoleRatings({ roles }: { roles: Ready["roles"] }) {
  const { locale, t } = useI18n();
  const number = getNumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  const best = Math.max(...roles.map((r) => r.rating ?? -1));
  const known = roles.filter((r) => r.role !== "unknown");
  const half = known.every((r) => r.role === "attack" || r.role === "midfield");
  const value = (v: number | null) => (v === null ? "—" : number.format(v));
  return (
    <section {...applyStyles(profileLayout.panel, styles.positions)}>
      <Heading as="h3" className={profileLayout.title}>
        {t("plus.roles")}
      </Heading>
      <div {...applyStyles(styles.roleContent, known.length > 0 && styles.withPitch)}>
        {known.length > 0 ? (
          <svg
            aria-hidden
            viewBox={half ? "0 0 200 128" : "0 0 200 200"}
            {...applyStyles(styles.field, half && styles.half)}
          >
            <rect width="200" height="100%" rx="10" fill="currentColor" />
            {[0, 40, 80, 120, 160].map((y) => (
              <rect
                key={y}
                y={y}
                width="200"
                height="20"
                fill="currentColor"
                {...applyStyles(styles.stripe)}
              />
            ))}
            <g stroke="currentColor" fill="none" {...applyStyles(styles.lines)}>
              <path
                d={
                  half
                    ? "M10 118V10H190V118ZM70 118a30 30 0 0 1 60 0"
                    : "M10 190V10H190V190ZM10 100H190M49 190V155H151V190M79 190V176H121V190M82 155Q100 136 118 155"
                }
              />
              {!half ? <circle cx="100" cy="100" r="24" /> : null}
              <path d="M49 10V45H151V10M79 10V24H121V10M82 45Q100 64 118 45" />
            </g>
            {known.map(({ role, rating }) => {
              const x = role === "midfield" ? 132 : role === "defense" ? 64 : 100;
              const y = half ? (role === "attack" ? 40 : 91) : (positions[role][2] ?? 0);
              return (
                <g
                  key={role}
                  transform={`translate(${x} ${y})`}
                  {...applyStyles(styles.marker, rating === best && styles.lime)}
                >
                  <circle r={21} fill="currentColor" opacity=".16" />
                  <circle r={16} fill="currentColor" />
                  <text
                    y="4.5"
                    textAnchor="middle"
                    fill="currentColor"
                    {...applyStyles(styles.number)}
                  >
                    {value(rating)}
                  </text>
                </g>
              );
            })}
          </svg>
        ) : null}
        <div>
          {!roles.length ? <Caption>{t("plus.noPositions")}</Caption> : null}
          {roles.map(({ role, count, rating }, i) => {
            const [name, short] = positions[role];
            return (
              <div key={role} {...applyStyles(styles.role, i > 0 && styles.divider)}>
                <span aria-hidden {...applyStyles(styles.shirt, rating === best && styles.lime)}>
                  <TShirtIcon weight="fill" size={32} />
                  {short ? <span {...applyStyles(styles.initials)}>{t(short)}</span> : null}
                </span>
                <div>
                  <strong {...applyStyles(typography.body, styles.value)}>{t(name)}</strong>
                  <Caption>{t("player.statistics.matchesCount", { count })}</Caption>
                </div>
                <strong
                  {...applyStyles(typography.title, styles.end, rating === best && styles.lime)}
                >
                  {value(rating)}
                </strong>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
