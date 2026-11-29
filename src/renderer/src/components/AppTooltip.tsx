import { createContext, useContext, useEffect, useState } from 'react';
import { Tooltip, type TooltipProps } from 'antd';

export const MouseThroughContext = createContext(false);

export function AppTooltip({ title, children }: Pick<TooltipProps, 'title' | 'children'>) {
  const suppressed = useContext(MouseThroughContext);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (suppressed) setOpen(false);
  }, [suppressed]);
  return (
    <Tooltip title={title} open={open && !suppressed}
      onOpenChange={visible => setOpen(visible && !suppressed)}>
      {children}
    </Tooltip>
  );
}
