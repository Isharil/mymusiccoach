import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useBackHandler } from '../hooks/useBackHandler';

/**
 * Menu « ⋯ » : les actions secondaires d'une carte (modifier, partager, supprimer…), pour ne
 * garder qu'une grande action visible.
 * @param {string} label - nom accessible du bouton (ex. « Plus d'options : Routine Débutant »)
 * @param {Array<{ label: string, icon?: JSX.Element, onClick: () => void, danger?: boolean }>} items
 */
const MoreMenu = ({ label, items }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  useBackHandler(() => setOpen(false), open);

  // Fermeture en touchant ailleurs ou avec Échap
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative flex-shrink-0">
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setOpen(value => !value); }}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className="w-10 h-10 rounded-full flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-black/5 dark:hover:bg-white/10"
      >
        <MoreHorizontal aria-hidden="true" className="w-5 h-5" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-11 z-30 min-w-[12rem] bg-white dark:bg-gray-800 rounded-2xl shadow-xl border border-gray-100 dark:border-gray-700 py-2">
          {items.map(item => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={(e) => { e.stopPropagation(); setOpen(false); item.onClick(); }}
              className={`w-full text-left px-4 py-3 flex items-center gap-3 text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-700 ${
                item.danger ? 'text-red-600 dark:text-red-400' : 'text-gray-800 dark:text-gray-100'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default MoreMenu;
