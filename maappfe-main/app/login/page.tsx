"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import LeftInfo from "./LeftInfo";
import { LoginForm } from "./LoginForm";
import { ForgotPassword } from "./ForgotPassword";
import { EnterRecoveryCode } from "./EnterRecoveryCode";
import { ResetPassword } from "./ResetPassword";

type Screen = "login" | "forgot-password" | "recovery-code" | "reset-password";

function LoginContent() {
  const params = useSearchParams();
  const [screen, setScreen] = useState<Screen>("login");
  const [userEmail, setUserEmail] = useState("");

  function handleForgotPasswordSuccess(email: string) {
    setUserEmail(email);
    setScreen("recovery-code");
  }

  function handleRecoveryCodeVerify(code: string) {
    // TODO: Implement verification API call
    console.log("Verifying recovery code:", code);
    // For development: always proceed to reset password
    setScreen("reset-password");
  }

  function handleResetPasswordSuccess() {
    // TODO: Redirect to login or show success message
    console.log("Password reset successful");
    setScreen("login");
  }

  function handleResendCode() {
    // TODO: Implement resend code API call
    console.log("Resending code to:", userEmail);
  }

  return (
    <div className="flex flex-col min-h-screen w-full md:flex-row">
      <div className="order-2 md:order-1 md:h-screen">
        <LeftInfo />
      </div>
      
      <div className="order-1 md:order-2 flex-1 flex items-center justify-center pt-12 px-6 pb-6 bg-white lg:min-h-0 lg:p-8">
        {screen === "login" ? (
          <LoginForm 
            onForgotPassword={() => setScreen("forgot-password")}
            next={params.get("next") || "/admin"}
          />
        ) : screen === "forgot-password" ? (
          <ForgotPassword
            onSuccess={handleForgotPasswordSuccess}
            onBack={() => setScreen("login")}
          />
        ) : screen === "recovery-code" ? (
          <EnterRecoveryCode
            email={userEmail}
            onVerify={handleRecoveryCodeVerify}
            onResend={handleResendCode}
            onBack={() => setScreen("login")}
          />
        ) : (
          <ResetPassword
            onSuccess={handleResetPasswordSuccess}
            onBack={() => setScreen("login")}
          />
        )}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24 }}>Loading…</div>}>
      <LoginContent />
    </Suspense>
  );
}
