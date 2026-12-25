import { describe, expect, test } from 'bun:test';
import { CAMPAIGN_LEVELS } from '../levels/campaign';
import { INK_CORNER } from '../engine/types';
import { getProgramMoveCount, isProgramSolved } from '../engine/timeline';
import { buildProgramFromActions, formatCanonicalProgramme } from './debugAutoplay';

describe('Debug autoplay canonical programme builder & fixed corner geometry', () => {
  test('builds and solves every canonical programme for all 25 levels at exact par', () => {
    expect(CAMPAIGN_LEVELS.length).toBe(25);
    for (const lvl of CAMPAIGN_LEVELS) {
      const built = buildProgramFromActions(lvl, lvl.canonicalSolution);
      expect(built.ok).toBe(true);
      if (!built.ok) continue;
      expect(getProgramMoveCount(built.program)).toBe(lvl.canonicalSolution.length);
      expect(isProgramSolved(lvl, built.program)).toBe(true);
      const formatted = formatCanonicalProgramme(lvl.canonicalSolution);
      expect(formatted.length).toBeGreaterThan(0);
    }
  });

  test('preserves exact 1f2db2f fixed global corner identities (G TL, V TR, O BL, K BR)', () => {
    expect(INK_CORNER.G.corner).toBe('TL');
    expect(INK_CORNER.V.corner).toBe('TR');
    expect(INK_CORNER.O.corner).toBe('BL');
    expect(INK_CORNER.K.corner).toBe('BR');
  });
});
