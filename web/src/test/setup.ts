import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom does not implement scrolling.
Element.prototype.scrollIntoView = () => undefined;

afterEach(() => {
  cleanup();
});
