"use client";

import { InputHTMLAttributes } from "react";
import { SearchIcon } from "../Icons";
import styles from "./SearchInput.module.css";

interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  onSearch?: (value: string) => void;
}

export function SearchInput({ 
  value, 
  onChange, 
  onSearch,
  placeholder = "Search...",
  className = "",
  ...props 
}: SearchInputProps) {
  return (
    <div className={`${styles.container} ${className}`}>
      <div className={styles.inputWrapper}>
        <SearchIcon className={styles.searchIcon} />
        <input
          type="search"
          value={value}
          onChange={(e) => {
            onChange?.(e);
            onSearch?.(e.target.value);
          }}
          placeholder={placeholder}
          className={styles.input}
          {...props}
        />
      </div>
    </div>
  );
}
