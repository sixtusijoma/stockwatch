import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useEffect, useReducer, type Dispatch, type ReactNode } from 'react';
import { appReducer, type AppAction, type AppState, type Saved, type SavedAction } from './app-state';

const STORAGE_KEY = 'stockwatch/v1';

const ReadyContext = createContext<{ saved: Saved; dispatch: Dispatch<SavedAction> } | null>(null);

type ProviderProps = {
  children: ReactNode;
  /** Shown until the saved lists are ready. */
  fallback: (state: Exclude<AppState, { status: 'ready' }>, dispatch: Dispatch<AppAction>) => ReactNode;
};

export function AppStateProvider({ children, fallback }: ProviderProps) {
  const [state, dispatch] = useReducer(appReducer, { status: 'loading' });

  useEffect(() => {
    if (state.status !== 'loading') return;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((text) => dispatch({ type: 'loaded', saved: text ? JSON.parse(text) : null }))
      .catch(() => dispatch({ type: 'loadFailed' }));
  }, [state.status]);

  const saved = state.status === 'ready' ? state.saved : null;
  useEffect(() => {
    if (saved) void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  }, [saved]);

  if (state.status !== 'ready') return fallback(state, dispatch);
  return <ReadyContext value={{ saved: state.saved, dispatch }}>{children}</ReadyContext>;
}

export function useSaved() {
  const context = use(ReadyContext);
  if (!context) throw new Error('useSaved needs AppStateProvider');
  const { saved, dispatch } = context;
  return { saved, dispatch, activeList: saved.lists.find((list) => list.id === saved.activeId)! };
}
