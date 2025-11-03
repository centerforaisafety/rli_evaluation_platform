import { createContext, ReactNode, useContext } from 'react';
import viewerRegistry from './ViewerRegistry';


// Create context with the viewer registry as default
const ViewerContext = createContext(viewerRegistry);

/**
 * Hook to access the ViewerRegistry
 * @returns The ViewerRegistry instance
 */
export function useViewerRegistry() {
  return useContext(ViewerContext);
}

/**
 * Provider component for the ViewerRegistry
 */
export function ViewerRegistryProvider(props: { children: ReactNode }) {
  return (
    <ViewerContext.Provider value={viewerRegistry}>
      {props.children}
    </ViewerContext.Provider>
  );
}

export default ViewerContext;
