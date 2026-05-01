"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { setAccessToken } from "@/lib/authStore";
import styles from "./AdminHeader.module.css";

interface AdminHeaderProps {
  logoHref?: string;
  userAvatar?: string;
  onAvatarClick?: () => void;
}

export function AdminHeader({ 
  logoHref = "/admin",
  userAvatar,
  onAvatarClick 
}: AdminHeaderProps) {
  const router = useRouter();
  const isSponsorHeader = logoHref === "/sponsor";
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;

    function handleClickOutside(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }

    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [menuOpen]);

  async function handleLogout() {
    try {
      await fetch("/auth/logout", { method: "POST", credentials: "include" });
    } finally {
      setAccessToken(null);
      setMenuOpen(false);
      router.push("/login");
    }
  }

  function handleAvatarButtonClick() {
    if (isSponsorHeader && onAvatarClick) {
      onAvatarClick();
      return;
    }
    setMenuOpen((prev) => !prev);
  }

  return (
    <div className={styles.header}>
      <div className={styles.container}>
        <div className={styles.logoContainer}>
          <Link href={logoHref}>
            <Image 
              src="/images/logoBlue.png" 
              alt="Logo" 
              width={129} 
              height={63} 
            />
          </Link>
        </div>
        <div className={styles.avatarWrapper} ref={menuRef}>
          <button
            onClick={handleAvatarButtonClick}
            className={styles.avatarButton}
            aria-label="User menu"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            {userAvatar ? (
              <Image
                src={userAvatar}
                alt="User avatar"
                width={32}
                height={32}
                className="rounded-full"
              />
            ) : (
              <span className={styles.avatarDots} aria-hidden>
                &#8942;
              </span>
            )}
          </button>

          {menuOpen && (
            <div className={styles.menu} role="menu" aria-label="User actions">
              {isSponsorHeader ? (
                <Link
                  href="/sponsor/settings"
                  className={styles.menuItem}
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                >
                  Settings
                </Link>
              ) : null}
              <button
                type="button"
                className={styles.menuItem}
                role="menuitem"
                onClick={handleLogout}
              >
                Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
