import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { GripVertical } from 'lucide-react';

interface SortableListProps<T> {
  items: T[];
  getKey: (item: T) => string;
  getLabel: (item: T) => string;
  onReorder: (nextItems: T[]) => void | Promise<void>;
  renderContent: (item: T, index: number) => ReactNode;
  itemClassName?: string;
}

/**
 * Touch- and mouse-friendly drag/slide-to-reorder list using Pointer Events.
 * Works smoothly on mobile touch screens (unlike HTML5 draggable) as well as desktop.
 */
export function SortableList<T>({
  items,
  getKey,
  getLabel,
  onReorder,
  renderContent,
  itemClassName = '',
}: SortableListProps<T>) {
  const [draftItems, setDraftItems] = useState<T[]>(items);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const draftRef = useRef<T[]>(items);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const dragStateRef = useRef<{
    key: string;
    pointerId: number;
    lastClientY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    if (!dragStateRef.current) {
      setDraftItems(items);
      draftRef.current = items;
    }
  }, [items]);

  const moveByIndex = (fromIdx: number, toIdx: number, commit: boolean) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= draftRef.current.length) return;
    const next = [...draftRef.current];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    draftRef.current = next;
    setDraftItems(next);
    if (commit) {
      void onReorder(next);
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLButtonElement>, key: string) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      key,
      pointerId: e.pointerId,
      lastClientY: e.clientY,
      moved: false,
    };
    setDraggingKey(key);
    setDragOffsetY(0);
  };

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    if (!state || e.pointerId !== state.pointerId) return;

    const currentIdx = draftRef.current.findIndex((item) => getKey(item) === state.key);
    if (currentIdx < 0) return;

    const deltaY = e.clientY - state.lastClientY;
    setDragOffsetY(deltaY);

    // Check neighboring rows to see if pointer crossed their midpoint
    if (deltaY > 0 && currentIdx < draftRef.current.length - 1) {
      const nextKey = getKey(draftRef.current[currentIdx + 1]);
      const nextEl = rowRefs.current.get(nextKey);
      if (nextEl) {
        const rect = nextEl.getBoundingClientRect();
        if (e.clientY > rect.top + rect.height / 2) {
          state.lastClientY = e.clientY;
          state.moved = true;
          setDragOffsetY(0);
          moveByIndex(currentIdx, currentIdx + 1, false);
        }
      }
    } else if (deltaY < 0 && currentIdx > 0) {
      const prevKey = getKey(draftRef.current[currentIdx - 1]);
      const prevEl = rowRefs.current.get(prevKey);
      if (prevEl) {
        const rect = prevEl.getBoundingClientRect();
        if (e.clientY < rect.top + rect.height / 2) {
          state.lastClientY = e.clientY;
          state.moved = true;
          setDragOffsetY(0);
          moveByIndex(currentIdx, currentIdx - 1, false);
        }
      }
    }
  };

  const finishDrag = (e: PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    if (!state || e.pointerId !== state.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const didMove = state.moved;
    const finalItems = draftRef.current;
    dragStateRef.current = null;
    setDraggingKey(null);
    setDragOffsetY(0);
    if (didMove) {
      void onReorder(finalItems);
    }
  };

  return (
    <div className="space-y-1.5">
      {draftItems.map((item, idx) => {
        const key = getKey(item);
        const isDragging = draggingKey === key;
        return (
          <div
            key={key}
            ref={(el) => {
              if (el) {
                rowRefs.current.set(key, el);
              } else {
                rowRefs.current.delete(key);
              }
            }}
            style={
              isDragging
                ? {
                    transform: `translateY(${dragOffsetY}px)`,
                    zIndex: 20,
                    position: 'relative',
                  }
                : undefined
            }
            className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs transition-shadow ${
              isDragging
                ? 'border-sky-400 bg-sky-50 shadow-md ring-2 ring-sky-200'
                : 'border-sky-200 bg-white'
            } ${itemClassName}`}
          >
            <button
              type="button"
              onPointerDown={(e) => handlePointerDown(e, key)}
              onPointerMove={handlePointerMove}
              onPointerUp={finishDrag}
              onPointerCancel={finishDrag}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  moveByIndex(idx, idx - 1, true);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  moveByIndex(idx, idx + 1, true);
                }
              }}
              aria-label={`Drag to reorder ${getLabel(item)}`}
              title="Drag to reorder"
              className="flex shrink-0 touch-none cursor-grab items-center justify-center rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 active:cursor-grabbing"
            >
              <GripVertical className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
              {renderContent(item, idx)}
            </div>
          </div>
        );
      })}
    </div>
  );
}
