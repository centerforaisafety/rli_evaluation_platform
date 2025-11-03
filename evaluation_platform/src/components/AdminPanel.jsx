import { useState, useEffect } from 'react';

function AdminPanel({ onClose }) {
  const [tokens, setTokens] = useState([]);
  const [newToken, setNewToken] = useState(null);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    fetchTokens();
  }, []);

  const fetchTokens = async () => {
    try {
      const response = await fetch('/api/auth/tokens', {
        credentials: 'include'
      });
      if (response.ok) {
        const data = await response.json();
        setTokens(data.tokens || []);
      }
    } catch (error) {
      console.error('Error fetching tokens:', error);
    }
  };

  const generateToken = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/auth/generate-token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ note }),
        credentials: 'include'
      });
      
      if (response.ok) {
        const data = await response.json();
        setNewToken(data.token);
        setNote('');
        fetchTokens();
      }
    } catch (error) {
      console.error('Error generating token:', error);
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    const el = document.createElement('div');
    el.className = 'fixed top-4 right-4 bg-green-100 text-green-800 p-2 rounded shadow-md z-50';
    el.textContent = 'Copied to clipboard!';
    document.body.appendChild(el);
    setTimeout(() => document.body.removeChild(el), 2000);
  };

  const logout = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include'
      });
      window.location.href = '/';
    } catch (error) {
      console.error('Error logging out:', error);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto m-4">
        <div className="p-6">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold">Admin Panel</h2>
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-gray-700"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="space-y-6">
            {/* Generate Token Section */}
            <div className="border-b pb-6">
              <h3 className="text-lg font-semibold mb-4">Generate Access Token</h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Note (optional)
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g., For reviewer John"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-purple-500 focus:border-purple-500"
                  />
                </div>
                <button
                  onClick={generateToken}
                  disabled={loading}
                  className="bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded-md disabled:opacity-50"
                >
                  {loading ? 'Generating...' : 'Generate Token'}
                </button>
              </div>

              {newToken && (
                <div className="mt-4 p-4 bg-green-50 border border-green-200 rounded-md">
                  <p className="text-sm font-medium text-green-800 mb-2">New token generated:</p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 p-2 bg-white border rounded text-xs break-all">
                      {newToken}
                    </code>
                    <button
                      onClick={() => copyToClipboard(newToken)}
                      className="text-green-600 hover:text-green-700"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                      </svg>
                    </button>
                  </div>
                  <p className="text-xs text-gray-600 mt-2">
                    Share this token to grant access. It expires in 7 days.
                  </p>
                </div>
              )}
            </div>

            {/* Sharing Instructions */}
            <div className="border-b pb-6">
              <h3 className="text-lg font-semibold mb-4">Sharing Access</h3>
              <div className="space-y-3 text-sm text-gray-600">
                <p><strong>Option 1:</strong> Share the token and have users visit the main page to enter it.</p>
                <p><strong>Option 2:</strong> Create a direct link with the token:</p>
                <code className="block p-2 bg-gray-100 rounded text-xs">
                  {window.location.origin}/?token=YOUR_TOKEN_HERE
                </code>
                <p><strong>Option 3:</strong> For specific comparisons, add the token to the URL:</p>
                <code className="block p-2 bg-gray-100 rounded text-xs">
                  {window.location.origin}/compare/COMPARISON_ID?token=YOUR_TOKEN_HERE
                </code>
              </div>
            </div>

            {/* Environment Variables Info */}
            <div className="border-b pb-6">
              <h3 className="text-lg font-semibold mb-4">Configuration</h3>
              <div className="space-y-2 text-sm">
                <p>To change the admin password, set the environment variable:</p>
                <code className="block p-2 bg-gray-100 rounded text-xs">
                  ADMIN_PASSWORD=your_new_password
                </code>
                <p className="text-gray-600 mt-2">Or for better security, set the hashed password:</p>
                <code className="block p-2 bg-gray-100 rounded text-xs">
                  ADMIN_PASSWORD_HASH=$2a$10$...
                </code>
              </div>
            </div>

            {/* Actions */}
            <div className="flex justify-end gap-4">
              <button
                onClick={logout}
                className="text-red-600 hover:text-red-700 font-medium"
              >
                Logout
              </button>
              <button
                onClick={onClose}
                className="bg-gray-200 hover:bg-gray-300 text-gray-800 px-4 py-2 rounded-md"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AdminPanel;