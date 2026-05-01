"use client";

import { useState, useRef, KeyboardEvent } from "react";

interface EnterRecoveryCodeProps {
  email: string;
  onVerify: (code: string) => void;
  onResend: () => void;
  onBack: () => void;
}

export function EnterRecoveryCode({ email, onVerify, onResend, onBack }: EnterRecoveryCodeProps) {
  const [code, setCode] = useState(["", "", "", ""]);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const handleChange = (index: number, value: string) => {
    // Only allow digits
    if (value && !/^\d$/.test(value)) return;

    const newCode = [...code];
    newCode[index] = value;
    setCode(newCode);

    // Auto-focus next input
    if (value && index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    // Handle backspace
    if (e.key === "Backspace" && !code[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData("text").slice(0, 4);
    if (/^\d+$/.test(pastedData)) {
      const newCode = pastedData.split("").concat(Array(4 - pastedData.length).fill(""));
      setCode(newCode.slice(0, 4));
      const lastIndex = Math.min(pastedData.length - 1, 3);
      inputRefs.current[lastIndex]?.focus();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const codeString = code.join("");
    if (codeString.length === 4) {
      onVerify(codeString);
    }
  };

  return (
    <div className="w-full max-w-[420px]">
      <h1 className="h1-general text-center mb-4">
        Enter a Recovery Code
      </h1>

      <p className="body-small text-center mb-9">
        A 4 digit code has been sent to your email.
      </p>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex gap-3 justify-center">
          {code.map((digit, index) => (
            <input
              key={index}
              ref={(el) => { inputRefs.current[index] = el; }}
              type="text"
              inputMode="numeric"
              maxLength={1}
              value={digit}
              onChange={(e) => handleChange(index, e.target.value)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              onPaste={handlePaste}
              className="code-input"
              placeholder="0"
              required
            />
          ))}
        </div>

        <button
          type="submit"
          disabled={code.join("").length !== 4}
          className="btn-primary w-fit mx-auto"
        >
          Verify Code
        </button>

        <p className="body-small text-center">
          Didn't receive a code?{" "}
          <button
            type="button"
            onClick={onResend}
            className="link bg-transparent border-none cursor-pointer p-0"
          >
            Request a code again!
          </button>
        </p>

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
