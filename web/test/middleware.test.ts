// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

describe("auth middleware", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
  });

  it("answers a visitor with no session cookie without calling Supabase", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const res = await updateSession(new NextRequest("https://settleng.vercel.app/"));
    expect(res.status).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("sends a visitor with no session cookie from a protected route to /login", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const res = await updateSession(
      new NextRequest("https://settleng.vercel.app/dashboard?tab=1"),
    );
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://settleng.vercel.app/login?next=%2Fdashboard%3Ftab%3D1",
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("lets a visitor with no session cookie open the login page", async () => {
    const res = await updateSession(
      new NextRequest("https://settleng.vercel.app/login"),
    );
    expect(res.status).toBe(200);
  });
});
