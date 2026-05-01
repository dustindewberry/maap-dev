"use client";

import { useState } from "react";

interface ResetPasswordProps {
  onSuccess: () => void;
  onBack: () => void;
}

export function ResetPassword({ onSuccess, onBack }: ResetPasswordProps) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);

    // Validation
    if (password !== confirmPassword) {
      setErr("Passwords do not match");
      return;
    }

    if (password.length < 8) {
      setErr("Password must be at least 8 characters");
      return;
    }

    setLoading(true);

    // TODO: Implement reset password API call
    const res = await fetch("/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });

    const data = await res.json().catch(() => ({}));
    setLoading(false);

    if (!res.ok) {
      setErr(data?.detail || data?.error || "Failed to reset password");
      return;
    }

    onSuccess();
  }

  return (
    <div className="w-full max-w-[420px]">
      <h1 className="h1-general text-center mb-4">
        Reset Password
      </h1>

      <p className="body-small text-center mb-9">
        Must be at least 8 characters
      </p>

      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <div className="flex flex-col">
          <label htmlFor="password" className="form-label">Password</label>
          <input
            id="password"
            className="form-input"
            placeholder="Password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
          />
        </div>

        <div className="flex flex-col">
          <label htmlFor="confirmPassword" className="form-label">Confirm Password</label>
          <input
            id="confirmPassword"
            className="form-input"
            placeholder="Confirm Password"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            minLength={8}
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="btn-primary w-full"
        >
          {loading ? "Resetting..." : "Reset Password"}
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
