import { getAccessToken, setAccessToken } from "./authStore";

export async function apiFetch(input: string, init: RequestInit = {}) {
  const doFetch = async () => {
    const headers = new Headers(init.headers || {});
    const token = getAccessToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);

    return fetch(input, {
      ...init,
      headers,
      credentials: "include", // so refresh cookie is sent to /auth/refresh
    });
  };

  let res = await doFetch();

  if (res.status !== 401) return res;

  // Try refresh once
  const refreshRes = await fetch("/auth/refresh", {
    method: "POST",
    credentials: "include",
  });

  if (!refreshRes.ok) {
    setAccessToken(null);
    return res; // original 401
  }

  const { access } = await refreshRes.json();
  setAccessToken(access);

  // Retry original request once
  res = await doFetch();
  return res;
}
