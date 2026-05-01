"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { setAccessToken } from "@/lib/authStore";
import { apiFetch } from "@/lib/apiFetch";

interface LoginFormProps {
  onForgotPassword: () => void;
  next: string;
}

export function LoginForm({ onForgotPassword, next }: LoginFormProps) {
  const router = useRouter();

  const [username, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function resolveRedirectPath(defaultPath: string) {
    // Sponsor users can access sponsor events endpoint; admins can't.
    const sponsorRes = await apiFetch("/api/sponsor/events");
    if (sponsorRes.ok) return "/sponsor";
    return defaultPath;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setLoading(true);

    const res = await fetch("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ username, password }),
    });

    const data = await res.json().catch(() => ({}));
    setLoading(false);

    if (!res.ok) {
      setErr(data?.detail || data?.error || "Login failed");
      return;
    }

    setAccessToken(data.access);
    const redirectPath = await resolveRedirectPath(next);
    router.push(redirectPath);
  }

  return (
    <div className="w-full max-w-[420px]">
      <h1 className="h1-general text-center mb-9">
        Login
      </h1>

      <form onSubmit={onSubmit} className="flex flex-col gap-3" suppressHydrationWarning>
        <div className="flex flex-col">
          <label htmlFor="email" className="form-label">Email Address</label>
          <input
            id="email"
            className="form-input"
            type="email"
            placeholder="Email Address"
            autoComplete="email"
            value={username}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        
        <div className="flex flex-col">
          <label htmlFor="password" className="form-label">Password</label>
          <input
            id="password"
            className="form-input"
            placeholder="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>

        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="form-checkbox"
            />
            <span className="body-small">Remember me</span>
          </label>
          <button
            type="button"
            onClick={onForgotPassword}
            className="body-small link bg-transparent border-none cursor-pointer p-0"
          >
            Forgot password?
          </button>
        </div>

        <button 
          className="btn-primary w-full"
          disabled={loading} 
          type="submit"
        >
          {loading ? "Logging in..." : "Login"}
        </button>

        {err && (
          <p className="form-error">
            {err}
          </p>
        )}

        <div className="flex flex-col gap-3">
          <p className="body-small text-center">
            Don&apos;t have a solution provider account?{" "}
            <Link href="/signup" className="link">
              Sign up
            </Link>
          </p>
          <p className="body-small text-center">
            Need help?{" "}
            <Link href="/contact" className="link">
              Contact us
            </Link>
          </p>
        </div>
      </form>
    </div>
  );
}
