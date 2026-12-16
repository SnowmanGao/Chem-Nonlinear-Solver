/// <reference types="vite/client" />

import type React from 'react';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'math-field': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          placeholder?: string;
          'math-virtual-keyboard-policy'?: string;
          'smart-fence'?: string;
          'smart-superscript'?: string;
          'read-only'?: boolean;
        },
        HTMLElement
      >;
    }
  }
}
