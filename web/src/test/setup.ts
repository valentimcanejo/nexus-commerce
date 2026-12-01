import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom implements neither scrolling nor pointer capture, which the chat and Radix Select use.
Element.prototype.scrollIntoView = () => undefined;
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => undefined;

afterEach(() => {
  cleanup();
});
