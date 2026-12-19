import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Routes that require a signed-in user. Everything under /dashboard and the app group is protected. */
export function isProtected(pathname: string): boolean {
  return (
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/customers") ||
    pathname.startsWith("/invoices") ||
    pathname.startsWith("/transactions") ||
    pathname.startsWith("/reports") ||
    pathname.startsWith("/reconciliation") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/onboarding")
  );
}

/** Auth pages a signed-in user should never see (they get sent to the app instead). */
function isAuthPage(pathname: string): boolean {
  return (
    pathname.startsWith("/login") ||
    pathname.startsWith("/signup") ||
    pathname.startsWith("/forgot-password")
  );
}

/**
 * Supabase keeps the session in a cookie named sb-<project-ref>-auth-token (chunked as .0, .1 …).
 * No cookie means no session, so there is nothing to ask Supabase about.
 */
function hasSessionCookie(request: NextRequest): boolean {
  return request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"));
}

/** A slow Supabase must never hold a request until Vercel kills it with a 504. */
const AUTH_CHECK_TIMEOUT_MS = 4_000;

async function getUserWithTimeout(
  supabase: ReturnType<typeof createServerClient>,
): Promise<{ id: string } | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      supabase.auth.getUser(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), AUTH_CHECK_TIMEOUT_MS);
      }),
    ]);
    return result ? result.data.user : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Refreshes the Supabase session cookie on requests that carry a session, and enforces route
 * protection:
 * - Not signed in + protected route  -> redirect to /login (remembering where they were going).
 * - Signed in + auth page            -> redirect to /dashboard.
 * Visitors with no session cookie are answered from the cookie alone, with no network call.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { pathname, search } = request.nextUrl;

  let user: { id: string } | null = null;

  // Only ask Supabase when the request actually carries a session cookie. Public visitors and
  // crawlers get an instant answer, even when Supabase is slow or unreachable.
  if (hasSessionCookie(request)) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
            response = NextResponse.next({ request });
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options),
            );
          },
        },
      },
    );

    // IMPORTANT: do not run code between createServerClient and getUser() — it can cause hard-to-debug issues.
    user = await getUserWithTimeout(supabase);
  }

  if (!user && isProtected(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = search ? `?next=${encodeURIComponent(pathname + search)}` : "";
    return NextResponse.redirect(url);
  }

  if (user && isAuthPage(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}
