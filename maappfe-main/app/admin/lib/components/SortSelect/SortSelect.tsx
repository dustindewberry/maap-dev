"use client";

import { SelectHTMLAttributes } from "react";
import { SelectArrow } from "../Icons";
import styles from "./SortSelect.module.css";

export type SortOption = {
  value: string;
  label: string;
};

interface SortSelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "children"> {
  options: SortOption[];
  label?: string;
}

export function SortSelect({ 
  options, 
  label = "Sort by:",
  className = "",
  ...props 
}: SortSelectProps) {
  return (
    <div className={`${styles.container} ${className}`}>
      <span className={styles.label}>{label}</span>
      <div className={styles.selectWrapper}>
        <select
          className={styles.select}
          {...props}
        >
          {options.map((option, index) => (
            <option key={`${option.value}-${index}`} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <SelectArrow svgClassName={styles.arrow} pathClassName={styles.arrowPath} />
      </div>
    </div>
  );
}
