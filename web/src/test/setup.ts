import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom doesn't implement scrolling. Like current Chrome, this stub returns a Promise,
// so code that passes the result on by mistake (say, as an effect cleanup) fails here too.
window.scrollTo = (() => Promise.resolve()) as typeof window.scrollTo;

afterEach(() => {
  cleanup();
});
