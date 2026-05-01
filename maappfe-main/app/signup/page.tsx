"use client";

import { useState } from "react";
import LeftInfo from "../login/LeftInfo";
import { VerifyEmail } from "./VerifyEmail";
import { SignupForm } from "./SignupForm";

type Screen = "signup" | "verify";

export default function SignupPage() {
  const [screen, setScreen] = useState<Screen>("signup");
  const [userEmail, setUserEmail] = useState("");

  function handleSignupSuccess(email: string) {
    setUserEmail(email);
    setScreen("verify");
  }

  async function handleVerify(code: string) {
    // TODO: Implement verification API call
    console.log("Verifying code:", code);
    // For now, just log it
    // After verification, you would redirect or set token
  }

  function handleResend() {
    // TODO: Implement resend code API call
    console.log("Resending code to:", userEmail);
  }

  return (
    <div className="flex flex-col min-h-screen w-full md:flex-row">
      <div className="order-2 md:order-1 md:h-screen">
        <LeftInfo />
      </div>
      
      <div className="order-1 md:order-2 flex-1 flex items-center justify-center pt-12 px-6 pb-6 bg-white lg:min-h-0 lg:p-8">
        {screen === "signup" ? (
          <SignupForm onSuccess={handleSignupSuccess} />
        ) : (
          <VerifyEmail
            email={userEmail}
            onVerify={handleVerify}
            onResend={handleResend}
          />
        )}
      </div>
    </div>
  );
}
