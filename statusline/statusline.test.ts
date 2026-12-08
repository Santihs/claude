import { test, expect } from 'bun:test';
import { render } from './statusline.ts';

// oxlint-disable-next-line no-control-regex -- ANSI escapes are the point
const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '');

test('renders user, dir, model and percentages', () => {
  const out = strip(
    render(
      {
        cwd: '/nonexistent/proj',
        model: { display_name: 'Claude Opus 5.5' },
        context_window: { used_percentage: 42.4 },
        rate_limits: { five_hour: { used_percentage: 81 } },
      },
      'me',
    ),
  );
  expect(out).toBe('me:proj/ · Opus 5.5 · 42%ctx · 81%5h');
});

test('missing fields are skipped, not printed as undefined', () => {
  expect(strip(render({ cwd: '/x/y' }, 'me'))).toBe('me:y/ · model');
});
