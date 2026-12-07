import { useState } from 'react';
import { Bell, ChevronRight, Music2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PIECE_STATUS_BADGE } from '../../constants/appData';
import { PIECE_STATUSES, isPieceDue } from '../../utils/repertoire';
import { matchesSearch, SEARCH_MIN_ITEMS } from '../../utils/search';
import { EmptyState, FilterChips, ListHeader, SearchField } from './ListLayout';

// Bibliothèque > Mes morceaux : répertoire, filtré par statut. Toucher un morceau ouvre sa fiche.
const PiecesTab = () => {
  const { pieces, setEditingPiece, setSelectedPieceId, t } = useApp();
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');

  const visible = pieces
    .filter(piece => filter === 'all' || piece.status === filter)
    .filter(piece => matchesSearch(query, piece.title, piece.artist))
    .sort((a, b) => a.title.localeCompare(b.title));
  const countOf = (status) => pieces.filter(p => p.status === status).length;

  return (
    <div className="space-y-4">
      <ListHeader
        title={t('library.tilePieces')}
        description={t('repertoire.hint')}
        createLabel={t('library.addPiece')}
        onCreate={() => setEditingPiece({})}
        accent="emerald"
      />

      {pieces.length >= SEARCH_MIN_ITEMS && <SearchField value={query} onChange={setQuery} />}
      {pieces.length > 0 && (
        <FilterChips
          label={t('repertoire.statusLabel')}
          value={filter}
          onChange={setFilter}
          options={['all', ...PIECE_STATUSES].map(status => ({
            value: status,
            label: status === 'all' ? t('categories.all') : `${t(`repertoire.status.${status}`)} (${countOf(status)})`,
          }))}
        />
      )}

      {visible.length === 0 ? (
        <EmptyState
          icon={<Music2 aria-hidden="true" className="w-8 h-8" />}
          text={pieces.length === 0 ? t('repertoire.empty') : t('library.noResults')}
        />
      ) : (
        <ul className="space-y-3">
          {visible.map(piece => (
            <li key={piece.id}>
              <button
                type="button"
                onClick={() => setSelectedPieceId(piece.id)}
                className="w-full text-left bg-white dark:bg-gray-800 rounded-2xl p-5 shadow-md hover:shadow-lg transition-shadow flex items-center gap-3"
              >
                <span className="flex-1 min-w-0">
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-bold text-gray-900 dark:text-gray-100 truncate">{piece.title}</span>
                      {piece.artist && <span className="block text-sm text-gray-500 dark:text-gray-400 truncate">{piece.artist}</span>}
                    </span>
                    <span className="flex items-center gap-2 flex-shrink-0">
                      {piece.reminder && (
                        <Bell
                          aria-label={t('repertoire.reminderOn')}
                          className={`w-4 h-4 ${isPieceDue(piece) ? 'text-orange-500' : 'text-gray-400'}`}
                        />
                      )}
                      <span className={`text-xs px-2 py-1 rounded-full font-medium ${PIECE_STATUS_BADGE[piece.status]}`}>
                        {t(`repertoire.status.${piece.status}`)}
                      </span>
                    </span>
                  </span>
                  {isPieceDue(piece) && (
                    <span className="block text-xs font-medium text-orange-600 dark:text-orange-400 mt-2">{t('repertoire.dueToday')}</span>
                  )}
                </span>
                <ChevronRight aria-hidden="true" className="w-5 h-5 text-gray-400 flex-shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default PiecesTab;
