import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { usePromptResize } from './usePromptResize';

const image = { bodyPadding: 6, enabled: true, maxRows: 6, minRows: 3 };

describe('usePromptResize', () => {
  it('starts with automatic rows, then fits the editable field to the dragged body in both directions', () => {
    const { result, rerender } = renderHook(usePromptResize, { initialProps: image });
    expect(result.current.textAreaProps.autoSize).toEqual({ maxRows: 6, minRows: 3 });

    act(() => result.current.onSizeDragging?.(440));
    expect(result.current.textAreaProps.autoSize).toBeUndefined();
    expect(result.current.textAreaProps.style?.height).toBe(428);
    expect(result.current.textAreaProps.styles?.input.height).toBe('100%');

    act(() => result.current.onSizeDragging?.(140));
    expect(result.current.textAreaProps.style?.height).toBe(128);
    rerender({ ...image, bodyPadding: 8 });
    expect(result.current.textAreaProps.style?.height).toBe(124);
  });

  it('leaves other creation modes on their own row limits', () => {
    const { result } = renderHook(() =>
      usePromptResize({ ...image, enabled: false, maxRows: 4, minRows: 2 }),
    );
    expect(result.current.onSizeDragging).toBeUndefined();
    expect(result.current.textAreaProps.autoSize).toEqual({ maxRows: 4, minRows: 2 });
  });
});
