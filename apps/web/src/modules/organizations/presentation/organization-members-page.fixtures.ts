import type { OrganizationInvitationDto } from "@futrob/api-contracts";
import type { OrganizationMemberView } from "./organization-members-model.ts";

export const MEMBERS_FIXTURE: readonly OrganizationMemberView[] = [
  {
    id: "member-ana",
    name: "Ana Torres",
    email: "ana@example.com",
    role: "organizer",
    joinedAt: "2026-08-01T12:00:00.000Z",
    access: { kind: "inherited" },
  },
  {
    id: "member-marcos",
    name: "Marcos Díaz",
    email: "marcos@example.com",
    role: "staff",
    joinedAt: "2026-09-12T12:00:00.000Z",
    access: { kind: "inherited" },
  },
  {
    id: "member-lucia",
    name: "Lucía Pérez",
    email: "lucia@example.com",
    role: "member",
    joinedAt: "2026-09-18T12:00:00.000Z",
    access: {
      kind: "assigned",
      competitions: [
        { id: "competition-league", name: "Liga Apertura", role: "captain", read: "allowed" },
        { id: "competition-cup", name: "Copa Futrob", role: "player", read: "allowed" },
      ],
    },
  },
  {
    id: "member-diego",
    name: "Diego Rojas",
    email: null,
    role: "member",
    joinedAt: null,
    access: { kind: "none" },
  },
];

export const MEMBERS_ACCESS_FIXTURE: readonly OrganizationMemberView[] = MEMBERS_FIXTURE.map(
  (member) =>
    member.id === "member-marcos"
      ? {
          ...member,
          access: {
            kind: "inherited-with-restriction",
            competitions: [
              { id: "restricted-cup", name: "Copa restringida", read: "denied", role: null },
              { id: "roleless-cup", name: "Copa con acceso", read: "allowed", role: null },
              { id: "vice-cup", name: "Copa de subcapitán", read: "allowed", role: "vice_captain" },
            ],
          },
        }
      : member,
);

export const INVITATIONS_FIXTURE: readonly OrganizationInvitationDto[] = [
  {
    id: "invitation-staff",
    role: "staff",
    email: "sofia@example.com",
    status: "pending",
    redeemPolicy: "single",
    maxRedemptions: 1,
    redeemedCount: 0,
    createdAt: "2026-10-10T12:00:00.000Z",
    expiresAt: "2026-10-24T12:00:00.000Z",
  },
  {
    id: "invitation-link",
    role: "member",
    email: null,
    status: "pending",
    redeemPolicy: "multi",
    maxRedemptions: 20,
    redeemedCount: 3,
    createdAt: "2026-10-12T12:00:00.000Z",
    expiresAt: "2026-11-12T12:00:00.000Z",
  },
];
