import { createFileRoute } from "@tanstack/react-router";
import { DisputeCenter } from "@/modules/billing/presentation/dispute-center.tsx";

export const Route = createFileRoute("/_app/admin/billing_/disputes")({ component: DisputeCenter });
