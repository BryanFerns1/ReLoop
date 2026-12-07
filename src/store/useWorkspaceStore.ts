import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface WorkspaceState {
  savedListingIds: string[];
  sidebarCollapsed: boolean;
  toggleSavedListing: (id: string) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
}

/** Local-only workspace preferences. Server data never lives here. */
export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set) => ({
      savedListingIds: [],
      sidebarCollapsed: false,
      toggleSavedListing: (id) =>
        set((state) => ({
          savedListingIds: state.savedListingIds.includes(id)
            ? state.savedListingIds.filter((x) => x !== id)
            : [...state.savedListingIds, id],
        })),
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
    }),
    {
      name: 'reloop-workspace-prefs',
    }
  )
);
