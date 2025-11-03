import React, { Component } from 'react';

/**
 * ErrorBoundary Component
 * 
 * A class component that catches JavaScript errors in its child component tree,
 * logs those errors, and displays a fallback UI instead of crashing the whole app.
 */
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { 
      hasError: false,
      error: null,
      errorInfo: null
    };
  }

  static getDerivedStateFromError(error) {
    // Update state so the next render will show the fallback UI
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    // Log the error to the console
    console.error('Error caught by ErrorBoundary:', error, errorInfo);
    
    this.setState({
      errorInfo
    });
    
    // Call the onError callback if provided
    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    }
  }

  render() {
    const { errorTitle, errorMessage, children, fallback } = this.props;
    
    if (this.state.hasError) {
      // If a custom fallback is provided, use it
      if (fallback) {
        return typeof fallback === 'function' 
          ? fallback(this.state.error, this.state.errorInfo)
          : fallback;
      }
      
      // Otherwise, use the default error UI
      return (
        <div className="error-boundary p-4 border border-red-300 bg-red-50 rounded-md">
          <h3 className="text-lg font-semibold text-red-700 mb-2">
            {errorTitle || 'Something went wrong'}
          </h3>
          <p className="text-red-600 mb-4">
            {errorMessage || this.state.error?.message || 'An unexpected error occurred'}
          </p>
          {process.env.NODE_ENV !== 'production' && this.state.error && (
            <details className="text-sm text-red-500 mt-2">
              <summary>Error Details</summary>
              <pre className="mt-2 p-2 bg-red-100 overflow-auto rounded">
                {this.state.error.toString()}
                {this.state.errorInfo && this.state.errorInfo.componentStack}
              </pre>
            </details>
          )}
        </div>
      );
    }

    // If there's no error, render the children normally
    return children;
  }
}

export default ErrorBoundary; 