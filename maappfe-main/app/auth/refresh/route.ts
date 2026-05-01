import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const refresh = req.headers.get("cookie")?.match(/refresh_token=([^;]+)/)?.[1];

  if (!refresh) {
    return NextResponse.json({ error: "No refresh token" }, { status: 401 });
  }

  const djangoRes = await fetch(`${process.env.DJANGO_ORIGIN}/api/auth/refresh/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh: decodeURIComponent(refresh) }),
  });

  const data = await djangoRes.json().catch(() => ({}));

  if (!djangoRes.ok) {
    // refresh token invalid/expired -> clear cookie
    const res = NextResponse.json(data, { status: djangoRes.status });
    res.cookies.set("refresh_token", "", { path: "/", maxAge: 0 });
    return res;
  }

  return NextResponse.json({ access: data.access });
}
