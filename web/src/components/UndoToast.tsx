import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export const UNDO_WINDOW_MS = 5000;

type ShowUndo = (message: string, onUndo: () => void) => void;

const UndoContext = createContext<ShowUndo>(() => {});

export function useUndoToast(): ShowUndo {
  return useContext(UndoContext);
}

/** A single toast with an Undo button that disappears after 5 seconds. */
export function UndoProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ key: number; message: string; onUndo: () => void } | null>(null);

  const show = useCallback<ShowUndo>((message, onUndo) => {
    setToast({ key: Date.now(), message, onUndo });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), UNDO_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <UndoContext.Provider value={show}>
      {children}
      {toast && (
        <div
          role="status"
          className="fixed inset-x-0 bottom-20 z-20 mx-auto flex w-[calc(100%-2rem)] max-w-md items-center justify-between rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-lg"
        >
          <span>{toast.message}</span>
          <button
            type="button"
            className="font-semibold text-teal-300"
            onClick={() => {
              toast.onUndo();
              setToast(null);
            }}
          >
            Undo
          </button>
        </div>
      )}
    </UndoContext.Provider>
  );
}
