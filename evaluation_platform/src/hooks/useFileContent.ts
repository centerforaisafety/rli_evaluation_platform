import { useState, useEffect } from 'react';
import type { File } from '@server/routes/comparisons';


export function useTextFileContent(file: File) {
  return useFileContent(file, async (f: File) => {
    // Use file content if it exists
    if (f.content) return f.content;

    const url = new URL(f.url, window.location.origin);

    console.log(`Fetching content from: ${url}`);
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Failed to fetch: ${response.status} ${response.statusText}`);
    }

    return await response.text();
  });
}

/**
 * Custom hook for loading file content with support for different loading strategies
 * 
 * @param file - File object with url property
 * @param loadingStrategy - Optional custom loading strategy function
 * @returns An object of { content, loading, error, reload }
 */
export function useFileContent<T>(
  file: File,
  loadingStrategy: (f: File) => Promise<T>
) {
  const [content, setContent] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadCount, setLoadCount] = useState(0);

  // Function to trigger a manual reload
  const reload = () => {
    console.log("Manual reload triggered");
    setLoadCount(prev => prev + 1);
  };

  useEffect(() => {
    setLoading(true);
    setError(null);

    // Execute the loading strategy
    const fetchContent = async () => {
      try {
        console.log(`Fetching content for file: ${file.name || 'unnamed'} (${file.url})`);
        console.log(`File type: ${file.type || 'unknown'}, Extension: ${file.name ? file.name.split('.').pop() : 'unknown'}`);

        const result = await loadingStrategy(file);

        console.log(`Content loaded successfully for: ${file.name || file.url}`);
        if (result && typeof result === 'object') {
          console.log(`Content type: ${Array.isArray(result) ? 'Array' : 'Object'}, Keys: ${Object.keys(result).join(', ')}`);
        } else {
          console.log(`Content type: ${typeof result}`);
        }

        setContent(result);
        setError(null);
      } catch (err) {
        if (!(err instanceof Error)) return;

        console.error(`Error loading file content for ${file.name || file.url}:`, err);
        console.error('Error details:', err.message);
        if (err.stack) console.error('Stack trace:', err.stack);

        setError(`Failed to load file content: ${err.message}`);
        setContent(null);
      } finally {
        setLoading(false);
      }
    };

    void fetchContent();
  }, [loadCount]);

  return { content, loading, error, reload };
}
