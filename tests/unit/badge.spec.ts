import { describe, expect, it } from 'vitest';
import { scoreToBadge } from '../../utils/badge';

describe('scoreToBadge', () => {
  it('renders a tracked score in the signal green', () => {
    expect(scoreToBadge(9, true)).toEqual({ text: '9', color: '#00c46a' });
  });

  it('renders a two-digit top score', () => {
    expect(scoreToBadge(10, true)).toEqual({ text: '10', color: '#00c46a' });
  });

  it('renders "not ranked yet" as a muted dash, never a lying zero', () => {
    expect(scoreToBadge(0, true)).toEqual({ text: '–', color: '#8aa39a' });
    expect(scoreToBadge(0, false)).toEqual({ text: '–', color: '#8aa39a' });
  });

  it('never returns an empty badge', () => {
    expect(scoreToBadge(0, true).text.length).toBeGreaterThan(0);
    expect(scoreToBadge(9, true).text.length).toBeGreaterThan(0);
  });
});
