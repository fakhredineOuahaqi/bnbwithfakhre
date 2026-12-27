import { createContext, useContext } from 'react';

export type ConfirmTone = 'danger' | 'warning' | 'success' | 'neutral';

export interface ConfirmCompareRow {
  label: string;
  value: string;
  sub?: string;
  highlight?: 'normal' | 'danger' | 'success';
}

export interface ConfirmOptions {
  tone?: ConfirmTone;
  badge?: string;
  title: string;
  description?: string;
  /** Optional 2-column comparison box (e.g. Typed vs ID OCR) */
  compareRows?: ConfirmCompareRow[];
  /** Optional extra highlighted summary note */
  note?: string;
  confirmLabel: string;
  cancelLabel?: string;
}

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

export const ConfirmContext = createContext<ConfirmFn | null>(null);

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error('useConfirm must be used inside ConfirmProvider');
  }
  return ctx;
}
