import { createContext } from "react";
import { z } from "zod";

/** The product actor returned by the auth service's custom get-session response. */
export const sessionActorId = z
  .object({ actorId: z.string().min(1) })
  .transform(({ actorId }) => actorId)
  .nullable()
  .catch(null);

/** Set only inside the private session gate. Standalone views cannot preload. */
export const SessionActorContext = createContext<string | null>(null);
