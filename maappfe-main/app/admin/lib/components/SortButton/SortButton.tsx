"use client";

import { SortIcon } from "../Icons";
import styles from "./SortButton.module.css";

interface SortButtonProps {
  onClick: () => void;
  active?: boolean;
}

export function SortButton({ onClick, active = false }: SortButtonProps) {
  return (
    <button
      className={`${styles.button} ${active ? styles.active : ""}`}
      onClick={onClick}
      type="button"
    >
      <SortIcon />
      <span className={styles.label}>Sort</span>
    </button>
  );
}
