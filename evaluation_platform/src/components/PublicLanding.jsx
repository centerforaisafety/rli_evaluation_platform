import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

function PublicLanding() {
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [useToken, setUseToken] = useState(false);
  const navigate = useNavigate();

  const handlePasswordLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password }),
        credentials: 'include'
      });

      const data = await response.json();

      if (response.ok) {
        // Redirect to dashboard
        window.location.href = '/';
      } else {
        setError(data.error || 'Login failed');
      }
    } catch (err) {
      setError('Connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleTokenAccess = (e) => {
    e.preventDefault();
    if (token.trim()) {
      // Redirect with token in URL
      window.location.href = `/?token=${encodeURIComponent(token.trim())}`;
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4">
      <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-gray-900">AI Evaluation Platform</h1>
          <p className="mt-2 text-gray-600">Access restricted to authorized users</p>
        </div>

        <div className="bg-white shadow-lg rounded-lg p-8">
          {!useToken ? (
            <form onSubmit={handlePasswordLogin} className="space-y-6">
              <div>
                <label htmlFor="password" className="block text-sm font-medium text-gray-700">
                  Admin Password
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-purple-500 focus:border-purple-500"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                />
              </div>

              {error && (
                <div className="text-sm text-red-600">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-purple-600 hover:bg-purple-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-purple-500 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? 'Logging in...' : 'Login'}
              </button>

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setUseToken(true)}
                  className="text-sm text-purple-600 hover:text-purple-500"
                >
                  Have an access token?
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleTokenAccess} className="space-y-6">
              <div>
                <label htmlFor="token" className="block text-sm font-medium text-gray-700">
                  Access Token
                </label>
                <input
                  id="token"
                  type="text"
                  required
                  className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-purple-500 focus:border-purple-500"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Enter your access token"
                />
              </div>

              <button
                type="submit"
                className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-purple-600 hover:bg-purple-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-purple-500"
              >
                Access Dashboard
              </button>

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setUseToken(false)}
                  className="text-sm text-purple-600 hover:text-purple-500"
                >
                  Use password instead
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="text-center text-sm text-gray-500">
          <p>If you have a direct link to a comparison, you can access it without logging in.</p>
        </div>
      </div>
    </div>
  );
}

export default PublicLanding;