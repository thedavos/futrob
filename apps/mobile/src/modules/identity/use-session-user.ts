import { useQuery } from "@tanstack/react-query";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { getSession } from "./session-store";
export function useSessionUser() {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(generation, "session-user"),
    queryFn: async () => (await getSession())?.user ?? null,
    staleTime: Infinity,
  }).data;
}
