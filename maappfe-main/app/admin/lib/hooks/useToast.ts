import { useState, useCallback } from "react";
import type { ToastType } from "../components/Toast/Toast";

interface Toast {
  id: string;
  message: string;
  type: ToastType;
}

export function useToast() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback((message: string, type: ToastType) => {
    const id = Math.random().toString(36).substring(7);
    setToasts((prev) => [...prev, { id, message, type }]);
    return id;
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showSaving = useCallback(() => {
    return showToast("Saving...", "saving");
  }, [showToast]);

  const showSaved = useCallback(() => {
    return showToast("Saved", "saved");
  }, [showToast]);

  const showError = useCallback((message: string = "An error occurred") => {
    return showToast(message, "error");
  }, [showToast]);

  return {
    toasts,
    showToast,
    removeToast,
    showSaving,
    showSaved,
    showError,
  };
}
