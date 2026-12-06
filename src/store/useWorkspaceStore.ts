import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface WorkspaceState {
  activeOrgId: string;
  savedListingIds: string[];
  sidebarCollapsed: boolean;
  setActiveOrgId: (id: string) => void;
  toggleSavedListing: (id: string) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set) => ({
      activeOrgId: 'org-1',
      savedListingIds: [],
      sidebarCollapsed: false,
      setActiveOrgId: (activeOrgId) => set({ activeOrgId }),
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
