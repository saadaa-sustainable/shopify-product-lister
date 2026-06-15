'use client';
import { forwardRef } from 'react';
import type { TextareaHTMLAttributes } from 'react';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className = '', style, ...rest }, ref) {
    return (
      <textarea
        ref={ref}
        className={`input ${className}`}
        style={{ minHeight: 88, resize: 'vertical', ...style }}
        {...rest}
      />
    );
  },
);
