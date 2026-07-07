'use client';
import { forwardRef } from 'react';
import type { TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, style, ...rest }, ref) {
    return (
      <textarea
        ref={ref}
        className={cn('input', className)}
        style={{ minHeight: 88, resize: 'vertical', ...style }}
        {...rest}
      />
    );
  },
);
