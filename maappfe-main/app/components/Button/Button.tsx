import styles from './Button.module.css';
import { ButtonHTMLAttributes } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary';
  loading?: boolean;
  children: React.ReactNode;
}

export function Button({ 
  variant = 'primary', 
  loading = false,
  children,
  className = '',
  disabled,
  ...props 
}: ButtonProps) {
  return (
    <button
      className={`
        ${styles.button} 
        ${styles[variant]} 
        ${loading ? styles.loading : ''} 
        ${disabled ? styles.disabled : ''}
        ${className}
      `.trim()}
      disabled={disabled || loading}
      {...props}
    >
      {children}
    </button>
  );
}
