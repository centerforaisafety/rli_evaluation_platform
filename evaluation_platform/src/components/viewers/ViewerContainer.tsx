import type { ReactNode, Ref, CSSProperties } from "react";
import ErrorBoundary from '@/components/ErrorBoundary';


type ViewerContainerProps = {
  title: string,
  loading?: boolean,
  error?: string | null
  controls?: ReactNode,
  children: ReactNode,
  contentRef?: Ref<HTMLDivElement>,
  errorTitle: string,
  errorUI?: ReactNode,
  style?: CSSProperties,
}

/**
 * ViewerContainer Component
 * 
 * A standardized container for all file viewer components that handles:
 * - Loading states
 * - Error states
 * - Common layout
 * - Title display
 * - Custom controls
 */
export default function ViewerContainer({
  title,
  loading = false,
  error = null,
  controls = null,
  children,
  contentRef = null,
  errorTitle = 'Error',
  errorUI = null,
  style = {}
}: ViewerContainerProps) {
  // Loading UI
  if (loading) {
    return (
      <div className="relative h-full max-h-full flex flex-col overflow-hidden" style={style}>
        {title && (
          <div className="h-8 flex-none flex justify-between items-center px-3 py-1 bg-gray-100 border-b border-black/20">
            <h3 className="text-sm font-medium truncate max-w-sm">{title}</h3>
          </div>
        )}
        <div className="flex items-center justify-center h-full bg-gray-50">
          <div className="flex flex-col items-center">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-purple-500 mb-2"></div>
            <span className="text-sm text-gray-500">Loading...</span>
          </div>
        </div>
      </div>
    );
  }

  // Error UI
  if (error) {
    return (
      <div className="relative h-full max-h-full flex flex-col" style={style}>
        {title && (
          <div className="min-h-[36.67px] flex-none flex justify-between items-center px-3 py-1 bg-gray-100 border-b border-black/20">
            <h3 className="text-sm font-medium truncate max-w-sm">{title}</h3>
          </div>
        )}
        <div className="flex flex-col items-center justify-center h-full bg-gray-50 p-4 overflow-y-auto">
          <div className="text-center max-w-md">
            <div className="text-red-500 mb-1 text-4xl">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-gray-700 mb-2">{errorTitle}</h3>
            <p className="text-gray-600 mb-4 text-sm">{error}</p>
            {errorUI}
          </div>
        </div>
      </div>
    );
  }

  // Main content
  return (
    <div className="relative h-full max-h-full flex flex-col overflow-hidden" style={style}>
      {(title || controls) && (
        <div className="min-h-[36.67px] flex-none flex justify-between items-center px-3 py-1 bg-gray-100 border-b border-black/20">
          {title && <h3 className="text-sm font-medium truncate max-w-sm">{title}</h3>}
          {controls && <div className="flex gap-1.5">{controls}</div>}
        </div>
      )}
      <div
        className="viewer-content relative flex flex-col grow h-[calc(100%-40px)] min-h-0"
        ref={contentRef}
      >
        <ErrorBoundary
          errorTitle="Viewer Error"
          errorMessage="There was a problem displaying this content"
        >
          {children}
        </ErrorBoundary>
      </div>
    </div>
  );
}
