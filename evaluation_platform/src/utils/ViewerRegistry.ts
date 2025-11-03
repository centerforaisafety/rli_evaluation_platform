/**
 * ViewerRegistry - A utility for managing and persisting viewer state
 * 
 * This registry allows components to store and retrieve their state
 * when they are temporarily hidden but not unmounted.
 */
class ViewerRegistry {
  private registry: Map<string, any>;

  constructor() {
    this.registry = new Map();
  }

  /**
   * Register a new viewer state
   * @param viewerId - Unique identifier for the viewer
   * @param initialState - Initial state to store
   * @returns The stored state
   */
  register(viewerId: string, initialState: any = {}) {
    if (!this.registry.has(viewerId)) {
      this.registry.set(viewerId, initialState);
    }
    return this.registry.get(viewerId);
  }

  /**
   * Get the current state for a viewer
   * @param viewerId - Unique identifier for the viewer
   * @returns The stored state or null if not found
   */
  getState(viewerId: string) {
    return this.registry.get(viewerId) ?? null;
  }

  /**
   * Update the state for a viewer
   * @param viewerId - Unique identifier for the viewer
   * @param newState - New state or function to update existing state
   * @returns The updated state
   */
  updateState(viewerId: string, newState: any | ((s: any) => any)) {
    if (!this.registry.has(viewerId)) {
      this.register(viewerId, {});
    }

    // If newState is a function, call it with the current state
    if (typeof newState === 'function') {
      const currentState = this.registry.get(viewerId);
      const updatedState = newState(currentState);
      this.registry.set(viewerId, updatedState);
      return updatedState;
    }

    // Otherwise, update with the new state object
    this.registry.set(viewerId, {
      ...this.registry.get(viewerId),
      ...newState
    });
    
    return this.registry.get(viewerId);
  }

  /**
   * Clear state for a specific viewer
   * @param viewerId - Unique identifier for the viewer
   */
  clearState(viewerId: string) {
    this.registry.delete(viewerId);
  }

  /**
   * Clear all state in the registry
   */
  clearAll() {
    this.registry.clear();
  }
}

// Export a singleton instance
const viewerRegistry = new ViewerRegistry();
export default viewerRegistry;
