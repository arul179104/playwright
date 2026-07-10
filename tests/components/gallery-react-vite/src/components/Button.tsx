import type { ButtonHTMLAttributes } from 'react';

type ButtonProps = {
  title: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'>;

export const Button = ({ title, ...rest }: ButtonProps) => <button {...rest}>{title}</button>;
