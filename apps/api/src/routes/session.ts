import { ACCESS_COOKIE_NAME } from "@vm-planner/core";
import { Hono } from "hono";
import { setCookie } from "hono/cookie";
import { checkAccessToken, type AccessGuard } from "../auth.ts";
import type { Env } from "../env.ts";

const COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/**
 * `GET /session?k=<token>`: a valid token sets the access cookie. Either way
 * the answer is a redirect to `/wall.html`, so the token never stays in the address bar
 * and a wrong token is indistinguishable from none (until the address has
 * tried too many: then 429).
 */
export function sessionRoute(
  env: Pick<Env, "accessToken" | "cookieSecure">,
  guard: AccessGuard,
): Hono {
  const route = new Hono();
  route.get("/session", (c) => {
    const token = c.req.query("k");
    if (
      token !== undefined &&
      checkAccessToken(guard, c, env.accessToken, token)
    ) {
      setCookie(c, ACCESS_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "Lax",
        path: "/",
        maxAge: COOKIE_MAX_AGE_SECONDS,
        secure: env.cookieSecure,
      });
    }
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
    return c.redirect("/wall.html", 302);
  });
  return route;
}
