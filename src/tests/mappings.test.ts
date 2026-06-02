import { describe, expect, it } from 'vitest';

import { labelsByValues } from '@/utils/mappings';

describe('mapping utils', () => {
  it('maps value arrays to labels', () => {
    const labels = labelsByValues([1, 3, 5], {
      1: 'A',
      3: 'C',
    });
    expect(labels).toEqual(['A', 'C']);
  });
});
