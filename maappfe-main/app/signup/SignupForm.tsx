"use client";

import { useState } from "react";
import Link from "next/link";

interface SignupFormProps {
  onSuccess: (email: string) => void;
}

export function SignupForm({ onSuccess }: SignupFormProps) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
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

    // TODO: Update this endpoint when signup API is ready
    const res = await fetch("/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ firstName, lastName, email, password }),
    });

    const data = await res.json().catch(() => ({}));
    setLoading(false);

    // For development: always show verification screen regardless of API response
    onSuccess(email);

    // Log errors but don't block verification screen
    if (!res.ok) {
      console.error("Signup API error:", data?.detail || data?.error || "Signup failed");
    }
  }
  return (
    <div className="w-full max-w-[420px]">
      <h1 className="h1-general text-center mb-9">
        Create an Account
      </h1>

      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <div className="flex gap-3">
          <div className="flex flex-col flex-1">
            <label htmlFor="firstName" className="form-label">First Name</label>
            <input
              id="firstName"
              className="form-input"
              placeholder="First Name"
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
            />
          </div>
          <div className="flex flex-col flex-1">
            <label htmlFor="lastName" className="form-label">Last Name</label>
            <input
              id="lastName"
              className="form-input"
              placeholder="Last Name"
              autoComplete="family-name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="flex flex-col">
          <label htmlFor="email" className="form-label">Email</label>
          <input
            id="email"
            className="form-input"
            type="email"
            placeholder="Email"
            autoComplete="email"
            value={email}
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
          className="btn-primary w-full"
          disabled={loading} 
          type="submit"
        >
          {loading ? "Creating account..." : "Create Account"}
        </button>

        {err && (
          <p className="form-error">
            {err}
          </p>
        )}

        <div className="flex flex-col gap-3">
          <p className="body-small text-center">
            Already have an account?{" "}
            <Link href="/login" className="link">
              Login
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
