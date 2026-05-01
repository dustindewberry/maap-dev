"use client";

import { FilterIcon } from "../Icons";
import styles from "./FilterButton.module.css";

interface FilterButtonProps {
  onClick: () => void;
  active?: boolean;
}

export function FilterButton({ onClick, active = false }: FilterButtonProps) {
  return (
    <button
      className={`${styles.button} ${active ? styles.active : ""}`}
      onClick={onClick}
      type="button"
    >
      <FilterIcon />
      <span className={styles.label}>Filter</span>
    </button>
  );
}
