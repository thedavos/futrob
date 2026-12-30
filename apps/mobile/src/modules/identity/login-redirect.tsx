import { Redirect } from "expo-router";
import { LOGIN_ROUTE } from "./session-gate";

/** Sends a 401 back to login; the session was already cleared where the read failed. */
export function LoginRedirect() {
  return <Redirect href={LOGIN_ROUTE} />;
}
