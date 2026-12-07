import { useApp } from '../../context/AppContext';
import { useBackHandler } from '../../hooks/useBackHandler';
import ExercisesList from '../library/ExercisesList';
import LibraryHub from '../library/LibraryHub';
import PiecesTab from '../library/PiecesTab';
import SessionsList from '../library/SessionsList';
import TrashView from '../library/TrashView';

/**
 * Bibliothèque : un accueil à trois tuiles (exercices, morceaux, sessions), puis une liste par
 * tuile, et la corbeille. librarySubTab : 'hub' | 'exercises' | 'pieces' | 'sessions' | 'trash'.
 */
const LibraryPage = () => {
  const { librarySubTab, setLibrarySubTab } = useApp();
  // Le retour d'Android ramène des listes à l'accueil de la bibliothèque
  useBackHandler(() => setLibrarySubTab('hub'), librarySubTab !== 'hub');

  return (
    <div className="p-6 max-w-md sm:max-w-lg md:max-w-2xl landscape:max-w-2xl mx-auto">
      {librarySubTab === 'exercises' ? <ExercisesList />
        : librarySubTab === 'pieces' ? <PiecesTab />
        : librarySubTab === 'sessions' ? <SessionsList />
        : librarySubTab === 'trash' ? <TrashView />
        : <LibraryHub />}
    </div>
  );
};

export default LibraryPage;
