import React, { useLayoutEffect, useRef, useState } from 'react';

interface MenuScrollListProps {
  /** How many items show before the rest have to be scrolled to. */
  visibleItems: number;
  children: React.ReactNode;
}

/**
 * A menu list that shows the first `visibleItems` items and scrolls to the rest. The top edge of
 * the next item stays in sight, faded, so it is clear that there is more. Heights are measured
 * because a description can wrap onto a second line and the zoom can change while the menu is open.
 */
export const MenuScrollList: React.FC<MenuScrollListProps> = ({ visibleItems, children }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [maxHeight, setMaxHeight] = useState<number>();
  const [atEnd, setAtEnd] = useState(false);

  const checkEnd = () => {
    const el = scrollRef.current;
    if (el) setAtEnd(el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
  };

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      const next = list.children[visibleItems];
      if (!next) {
        setMaxHeight(undefined);
        return;
      }
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const toNext = next.getBoundingClientRect().top - list.getBoundingClientRect().top;
      setMaxHeight(toNext + rem * 0.625);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [visibleItems]);

  // Open with the current page in sight, also when it is further down the list.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || maxHeight === undefined) return;
    const current = el.querySelector('[aria-current="page"]');
    if (current) {
      const below = current.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom;
      if (below > 0) el.scrollTop += below;
    }
    checkEnd();
  }, [maxHeight]);

  return (
    <div className="relative">
      <div ref={scrollRef} onScroll={checkEnd} className="overflow-y-auto" style={{ maxHeight }}>
        <div ref={listRef} className="space-y-1">
          {children}
        </div>
      </div>
      {maxHeight !== undefined && !atEnd && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-4 bg-linear-to-t from-white dark:from-stone-800 to-transparent"
        />
      )}
    </div>
  );
};
