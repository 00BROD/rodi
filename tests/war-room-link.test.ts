import { describe, expect, it } from 'vitest';
import { warRoomHref } from '../server/version.js';

describe('War Room link (separate private app)', () => {
  it('links only an https address, never markup', () => {
    expect(warRoomHref({ WAR_ROOM_URL: ' https://app.example.com/a/x/war ' })).toBe('https://app.example.com/a/x/war');
    expect(warRoomHref({})).toBeNull();
    expect(warRoomHref({ WAR_ROOM_URL: 'http://plain.example' })).toBeNull();
    expect(warRoomHref({ WAR_ROOM_URL: 'javascript:alert(1)' })).toBeNull();
    expect(warRoomHref({ WAR_ROOM_URL: 'https://x.example/"><script>' })).toBeNull();
  });
});
