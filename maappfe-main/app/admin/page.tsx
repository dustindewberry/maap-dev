"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import DashboardClient from "./DashboardClient";

export default function AdminDashboardPage() {
  return <DashboardClient />;
}
