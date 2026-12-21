import { useState } from 'react';

interface PromptResizeOptions {
  bodyPadding: number;
  enabled: boolean;
  maxRows: number;
  minRows: number;
}

export const usePromptResize = ({
  bodyPadding,
  enabled,
  maxRows,
  minRows,
}: PromptResizeOptions) => {
  const [height, setHeight] = useState<number>();
  const bodyHeight = enabled ? height : undefined;

  return {
    bodyHeight,
    // ChatInput also fires onSizeChange for a click without a drag. Only a real
    // drag should switch the prompt from automatic rows to a manual height.
    onSizeDragging: enabled ? setHeight : undefined,
    textAreaProps:
      bodyHeight === undefined
        ? { autoSize: { maxRows, minRows } }
        : {
            style: { height: bodyHeight - 2 * bodyPadding },
            styles: { input: { height: '100%' } },
          },
  };
};
