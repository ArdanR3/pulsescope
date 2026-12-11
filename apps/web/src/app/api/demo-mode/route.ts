import { NextResponse } from "next/server";
import { DEMO_COOKIE_NAME } from "@/lib/demoData";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(): Promise<NextResponse> {
  const res = NextResponse.json({ demoMode: true });
  res.cookies.set(DEMO_COOKIE_NAME, "1", {
    path: "/",
    httpOnly: false,
    sameSite: "lax",
    maxAge: 60 * 60 * 12,
  });
  return res;
}

export async function DELETE(): Promise<NextResponse> {
  const res = NextResponse.json({ demoMode: false });
  res.cookies.set(DEMO_COOKIE_NAME, "", {
    path: "/",
    httpOnly: false,
    sameSite: "lax",
    maxAge: 0,
  });
  return res;
}
