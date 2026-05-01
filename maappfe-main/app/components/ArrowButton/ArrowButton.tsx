import { ButtonHTMLAttributes, AnchorHTMLAttributes } from 'react';
import Link from 'next/link';
import styles from './ArrowButton.module.css';

type BaseProps = {
  variant?: 'white' | 'blue';
  children: React.ReactNode;
  className?: string;
};

type ButtonProps = BaseProps & ButtonHTMLAttributes<HTMLButtonElement> & {
  href?: never;
};

type LinkProps = BaseProps & AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
};

type ArrowButtonProps = ButtonProps | LinkProps;

const ArrowIcon = ({ className }: { className: string }) => (
  <svg
    width="18"
    height="12"
    viewBox="0 0 18 12"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M0 5.625C0 5.27982 0.279822 5 0.625 5L15.3661 5L11.4331 1.06694C11.189 0.822865 11.189 0.427135 11.4331 0.183058C11.6771 -0.0610199 12.0729 -0.0610199 12.3169 0.183058L17.3169 5.18306C17.561 5.42713 17.561 5.82286 17.3169 6.06694L12.3169 11.0669C12.0729 11.311 11.6771 11.311 11.4331 11.0669C11.189 10.8229 11.189 10.4271 11.4331 10.1831L15.3661 6.25L0.625 6.25C0.279822 6.25 0 5.97018 0 5.625Z"
      className={styles.arrowPath}
    />
  </svg>
);

export function ArrowButton({
  variant = 'white',
  children,
  className = '',
  ...props
}: ArrowButtonProps) {
  const baseClassName = `${styles.button} ${styles[variant]} ${className}`.trim();

  // If href is provided, render as link
  if ('href' in props && props.href) {
    const { href, ...linkProps } = props as LinkProps;
    const isExternal = href.startsWith('http://') || href.startsWith('https://') || href.startsWith('mailto:');
    
    if (isExternal) {
      // External links use regular <a> tag
      return (
        <a
          href={href}
          className={baseClassName}
          {...linkProps}
        >
          <span>{children}</span>
          <ArrowIcon className={styles.arrow} />
        </a>
      );
    }
    
    // Internal links use Next.js Link
    return (
      <Link
        href={href}
        className={baseClassName}
        {...(linkProps as any)}
      >
        <span>{children}</span>
        <ArrowIcon className={styles.arrow} />
      </Link>
    );
  }

  // Otherwise, render as button
  const { ...buttonProps } = props as ButtonProps;
  return (
    <button
      className={baseClassName}
      {...buttonProps}
    >
      <span>{children}</span>
      <ArrowIcon className={styles.arrow} />
    </button>
  );
}
