import { describe, expect, it } from 'vitest';
import { formatQuantity, titleCase } from '@/lib/format';
import { ApiError } from '@/services/http';
import { errorMessage } from '@/lib/format';

describe('format helpers', () => {
  it('trims decimal zeros without losing precision', () => {
    expect(formatQuantity('42.0000', 'mt')).toBe('42 MT');
    expect(formatQuantity('8.5000', 'mt')).toBe('8.5 MT');
    expect(formatQuantity('0.2500', 'kg')).toBe('0.25 kg');
    expect(formatQuantity(null)).toBe('—');
  });

  it('turns API enum values into labels', () => {
    expect(titleCase('in_transit')).toBe('In Transit');
    expect(titleCase('requires_review')).toBe('Requires Review');
    expect(titleCase(null)).toBe('—');
  });

  it('surfaces API field details in the user-facing message', () => {
    const error = new ApiError(422, 'VALIDATION_ERROR', 'One or more fields are invalid.', {
      details: [{ field: 'quantity_max', reason: 'must be >= quantity_min' }],
    });
    expect(errorMessage(error)).toContain('quantity max: must be >= quantity_min');
  });

  it('explains an exhausted AI budget instead of a generic failure', () => {
    const error = new ApiError(429, 'AI_BUDGET_EXHAUSTED', 'Out of budget.');
    expect(errorMessage(error)).toContain('daily AI allowance');
  });
});
