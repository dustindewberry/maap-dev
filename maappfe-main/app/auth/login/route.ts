import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const creds = await req.json();

  const djangoRes = await fetch(`${process.env.DJANGO_ORIGIN}/api/auth/login/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(creds),
  });

  const data = await djangoRes.json().catch(() => ({}));

  if (!djangoRes.ok) {
    return NextResponse.json(data, { status: djangoRes.status });
  }

  const { access, refresh } = data as { access: string; refresh: string };

  const res = NextResponse.json({ access });

  // HttpOnly refresh cookie (JS can't read it)
  res.cookies.set("refresh_token", refresh, {
    httpOnly: true,
    sameSite: "lax",
    secure: false, // set true in production (https)
    path: "/",
  });

  return res;
}
