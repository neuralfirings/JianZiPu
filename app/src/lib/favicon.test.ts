import { describe, expect, it } from 'vitest';
import { isLocalHost, localIcon } from './favicon';

describe('the tab icon on your own computer', () => {
  it('knows a local Builder by its host', () => {
    for (const h of ['localhost', '127.0.0.1', '[::1]', 'jzp.localhost']) expect(isLocalHost(h)).toBe(true);
    for (const h of ['builder.jianzipufont.com', 'jianzipufont.com', '127.0.0.2.example.com']) expect(isLocalHost(h)).toBe(false);
  });
  it('swaps each icon for its black copy', () => {
    expect(localIcon('./favicon-32x32.png')).toBe('./favicon-32x32-local.png');
    expect(localIcon('/favicon.ico')).toBe('/favicon-local.ico');
    expect(localIcon('/apple-touch-icon.png?v=2')).toBe('/apple-touch-icon-local.png?v=2');
  });
});
