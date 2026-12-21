import { createFileRoute, notFound } from "@tanstack/react-router";

/** `/admin` has no screen of its own: without this, the layout would answer it empty. */
export const Route = createFileRoute("/_app/admin/")({
  beforeLoad: () => {
    throw notFound();
  },
});
