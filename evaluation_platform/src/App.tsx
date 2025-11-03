import { useState, useEffect } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'

// Pages
import ComparisonPage from '@/components/ComparisonPage'
import HomePage from '@/components/HomePage'
import PublicLanding from '@/components/PublicLanding'


export default function App() {
  const [userId, setUserId] = useState(loadUserId())
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null) // null = checking, true/false = result

  function loadUserId() {
    const storedUserId = localStorage.getItem('UserId')
    if (storedUserId)
      return storedUserId;

    // Generate random user ID if it doesn't exist
    const newUserId = 'user_' + Math.random().toString(36).substring(2, 12);
    localStorage.setItem('UserId', newUserId);
    return newUserId;
  }

  useEffect(() => {
    // Check authentication status
    checkAuth()
  }, [])

  const checkAuth = async () => {
    try {
      // Check if there's a token in URL
      const urlParams = new URLSearchParams(window.location.search)
      const urlToken = urlParams.get('token')

      const response = await fetch('/api/auth/status' + (urlToken ? `?token=${urlToken}` : ''), {
        credentials: 'include'
      });

      if (!response.ok)
        return setIsAuthenticated(false);

      const data = await response.json()
      setIsAuthenticated(data.authenticated)

      // If authenticated via URL token, clean up the URL
      if (data.authenticated && urlToken) {
        window.history.replaceState({}, document.title, window.location.pathname)
      }
    } catch (error) {
      console.error('Error checking auth:', error)
      setIsAuthenticated(false)
    }
  }

  if (isAuthenticated === null) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-purple-500"></div>
      </div>
    )
  }

  return (
    <Router>
      <div className="min-h-screen bg-gray-50">
        <Routes>
          <Route
            index
            element={isAuthenticated ? <HomePage /> : <PublicLanding />}
          />
          <Route 
            path="/compare/:comparisonId" 
            element={<ComparisonPage userId={userId} />} 
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </Router>
  )
}
