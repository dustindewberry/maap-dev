"use client";

import { useState } from "react";

interface ForgotPasswordProps {
  onSuccess: (email: string) => void;
  onBack: () => void;
}

export function ForgotPassword({ onSuccess, onBack }: ForgotPasswordProps) {
  const [email, setEmail] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setLoading(true);

    // TODO: Implement forgot password API call
    const res = await fetch("/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });

    const data = await res.json().catch(() => ({}));
    setLoading(false);

    // For development: always proceed to recovery code screen regardless of API response
    onSuccess(email);

    // Log errors but don't block flow
    if (!res.ok) {
      console.error("Forgot password API error:", data?.detail || data?.error || "Failed to send reset instructions");
    }
  }

  return (
    <div className="w-full max-w-[420px]">
      <h1 className="h1-general text-center mb-4">
        Forgot Password?
      </h1>

      <p className="body-small text-center mb-9">
        No worries, we'll send you reset instructions.
      </p>

      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <div className="flex flex-col">
          <label htmlFor="email" className="form-label">Email Address</label>
          <input
            id="email"
            className="form-input"
            type="email"
            placeholder="Email Address"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="btn-primary w-full"
        >
          {loading ? "Sending..." : "Reset Password"}
        </button>

        {err && (
          <p className="form-error">
            {err}
          </p>
        )}

        <button
          type="button"
          onClick={onBack}
          className="body-small link bg-transparent border-none cursor-pointer p-0 text-center"
        >
          ← Back to Login
        </button>
      </form>
    </div>
  );
}
