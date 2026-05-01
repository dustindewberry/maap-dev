"use client";

import { SelectHTMLAttributes } from "react";
import { SelectArrow } from "../Icons";
import styles from "./FilterSelect.module.css";

export type FilterOption = {
  value: string;
  label: string;
};

interface FilterSelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "children"> {
  options: FilterOption[];
  label?: string;
  placeholder?: string;
}

export function FilterSelect({ 
  options, 
  label,
  placeholder = "All",
  className = "",
  style,
  ...props 
}: FilterSelectProps) {
  return (
    <div className={`${styles.container} ${className}`}>
      {label && <span className={styles.label}>{label}</span>}
      <div className={styles.selectWrapper} style={style}>
        <select
          className={styles.select}
          {...props}
        >
          <option value="">{placeholder}</option>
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
