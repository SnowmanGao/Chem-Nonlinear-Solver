import React, { useCallback, useEffect, useId, useRef, useState } from 'react';

interface HintPopoverProps {
  content: React.ReactNode;
  label?: string;
  triggerText?: string;
  placement?: 'top' | 'bottom' | 'right';
}

function supportsPopoverHint(): boolean {
  if (typeof window === 'undefined' || typeof HTMLElement === 'undefined') {
    return false;
  }
  if (!('showPopover' in HTMLElement.prototype)) {
    return false;
  }
  try {
    const el = document.createElement('div');
    el.setAttribute('popover', 'hint');
    return el.popover === 'hint';
  } catch {
    return false;
  }
}

function supportsAnchorPositioning(): boolean {
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') {
    return false;
  }
  return (
    CSS.supports('position-area: top span-all') &&
    CSS.supports('justify-self: anchor-center')
  );
}

export const HintPopover: React.FC<HintPopoverProps> = ({
  content,
  label = '查看说明',
  triggerText = '?',
  placement = 'top',
}) => {
  const reactId = useId().replace(/:/g, '');
  const popoverId = `hint-${reactId}`;
  const anchorName = `--anchor-${reactId}`;

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [fallbackCoords, setFallbackCoords] = useState<{ top: number; left: number } | null>(null);

  const hasNativeHint = useRef<boolean | null>(null);
  if (hasNativeHint.current === null) {
    hasNativeHint.current = supportsPopoverHint();
  }
  const hasAnchor = useRef<boolean | null>(null);
  if (hasAnchor.current === null) {
    hasAnchor.current = supportsAnchorPositioning();
  }

  const updateFallbackPosition = useCallback(() => {
    if (hasAnchor.current) return;
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const estimatedWidth = 260;
    let left = rect.left + rect.width / 2 - estimatedWidth / 2;
    left = Math.max(12, Math.min(window.innerWidth - estimatedWidth - 12, left));
    let top = placement === 'bottom' ? rect.bottom + 8 : rect.top - 8;
    if (placement === 'top' && top < 60) {
      top = rect.bottom + 8;
    }
    setFallbackCoords({ top, left });
  }, [placement]);

  const show = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    updateFallbackPosition();
    const popEl = popoverRef.current;
    if (popEl && typeof popEl.showPopover === 'function') {
      try {
        if (!popEl.matches(':popover-open')) {
          popEl.showPopover();
        }
      } catch {
        // ignore if already open or unsupported
      }
    }
    setOpen(true);
  }, [updateFallbackPosition]);

  const hide = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const popEl = popoverRef.current;
    if (popEl && typeof popEl.hidePopover === 'function') {
      try {
        if (popEl.matches(':popover-open')) {
          popEl.hidePopover();
        }
      } catch {
        // ignore
      }
    }
    setOpen(false);
  }, []);

  const scheduleShow = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(show, 120);
  }, [show]);

  const scheduleHide = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(hide, 120);
  }, [hide]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        hide();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onDocClick);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onDocClick);
    };
  }, [open, hide]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const popoverAttr = hasNativeHint.current ? 'hint' : 'manual';

  return (
    <span className="inline-flex items-center align-middle">
      <button
        ref={triggerRef}
        type="button"
        className="hint-trigger"
        style={{ anchorName } as React.CSSProperties}
        popoverTarget={popoverId}
        aria-describedby={popoverId}
        aria-label={label}
        onMouseEnter={scheduleShow}
        onMouseLeave={scheduleHide}
        onFocus={show}
        onBlur={scheduleHide}
        onClick={(e) => {
          e.stopPropagation();
          if (open) hide();
          else show();
        }}
      >
        {triggerText}
      </button>

      <div
        ref={popoverRef}
        id={popoverId}
        popover={popoverAttr as 'hint' | 'manual'}
        className="hint-popover"
        data-anchored={hasAnchor.current ? 'true' : undefined}
        data-placement={placement}
        data-open={open ? 'true' : undefined}
        role="tooltip"
        onMouseEnter={show}
        onMouseLeave={scheduleHide}
        style={
          hasAnchor.current
            ? ({ positionAnchor: anchorName } as React.CSSProperties)
            : {
                position: 'fixed',
                top: fallbackCoords?.top ?? 0,
                left: fallbackCoords?.left ?? 0,
                transform: placement === 'top' ? 'translateY(-100%)' : undefined,
                display: open ? 'block' : 'none',
              }
        }
      >
        {content}
      </div>
    </span>
  );
};
