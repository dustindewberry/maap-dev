"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MoreActionsIcon } from "../Icons";
import styles from "./DropdownMenu.module.css";

export type DropdownMenuItem = {
  label: string;
  href?: string;
  onClick?: () => void;
  variant?: "default" | "danger";
};

interface DropdownMenuProps {
  items: DropdownMenuItem[];
  className?: string;
}


export function DropdownMenu({ items, className = "" }: DropdownMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        menuRef.current &&
        triggerRef.current &&
        !menuRef.current.contains(event.target as Node) &&
        !triggerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  const handleItemClick = (item: DropdownMenuItem) => {
    if (item.onClick) {
      item.onClick();
    }
    setIsOpen(false);
  };

  return (
    <div className={`${styles.container} ${className}`}>
      <button
        ref={triggerRef}
        className={styles.trigger}
        onClick={() => setIsOpen(!isOpen)}
        aria-label="More actions"
        aria-expanded={isOpen}
        aria-haspopup="true"
      >
        <MoreActionsIcon />
      </button>

      {isOpen && (
        <div ref={menuRef} className={styles.menu}>
          {items.map((item, index) => {
            const content = (
              <span className={item.variant === "danger" ? styles.dangerItem : ""}>
                {item.label}
              </span>
            );

            if (item.href) {
              return (
                <Link
                  key={index}
                  href={item.href}
                  className={styles.menuItem}
                  onClick={() => handleItemClick(item)}
                >
                  {content}
                </Link>
              );
            }

            return (
              <button
                key={index}
                className={styles.menuItem}
                onClick={() => handleItemClick(item)}
              >
                {content}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
