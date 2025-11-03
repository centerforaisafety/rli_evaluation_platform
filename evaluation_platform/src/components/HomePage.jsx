import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import AdminPanel from './AdminPanel'

function HomePage() {
  const [showAdminPanel, setShowAdminPanel] = useState(false)
  const [comparisons, setComparisons] = useState([])
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [viewMode, setViewMode] = useState(() => {
    // Initialize from localStorage or default to 'all'
    return localStorage.getItem('viewMode') || 'all';
  }) // 'all', 'incomplete', 'completed'
  const [requiredCompletions, setRequiredCompletions] = useState(() => {
    // Initialize from localStorage or default to 1
    const savedValue = localStorage.getItem('requiredCompletions');
    return savedValue ? parseInt(savedValue, 10) : 1;
  })
  const [generatingAll, setGeneratingAll] = useState(false)
  const [generatingAIvsHuman, setGeneratingAIvsHuman] = useState(false)

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true)
        
        // Fetch comparisons and results in parallel
        const [comparisonsResponse, resultsResponse] = await Promise.all([
          fetch('/api/comparisons'),
          fetch('/api/eval-results')
        ]);
        
        if (!comparisonsResponse.ok) {
          throw new Error('Failed to fetch comparisons')
        }
        
        if (!resultsResponse.ok) {
          throw new Error('Failed to fetch evaluation results')
        }
        
        const comparisonsData = await comparisonsResponse.json()
        const resultsData = await resultsResponse.json()
        
        setComparisons(comparisonsData.comparisons || [])
        setResults(resultsData.results || [])
      } catch (err) {
        console.error('Error fetching data:', err)
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [])
  
  // Save requiredCompletions to localStorage whenever it changes
  useEffect(() => {
    localStorage.setItem('requiredCompletions', requiredCompletions.toString());
  }, [requiredCompletions])
  
  // Save viewMode to localStorage whenever it changes
  useEffect(() => {
    localStorage.setItem('viewMode', viewMode);
  }, [viewMode])
  
  // Filter comparisons based on view mode and completion requirements
  const getFilteredComparisons = () => {
    if (viewMode === 'all') {
      return comparisons;
    }
    
    // Create a map of comparison completions
    const completionMap = new Map();
    
    // Count completions for each comparison
    results.forEach(result => {
      if (result.comparisonId) {
        const count = completionMap.get(result.comparisonId) || 0;
        completionMap.set(result.comparisonId, count + 1);
      }
    });
    
    if (viewMode === 'completed') {
      // Return comparisons that have been completed required number of times
      return comparisons.filter(comparison => 
        comparison.hash && (completionMap.get(comparison.hash) || 0) >= requiredCompletions
      );
    } else if (viewMode === 'incomplete') {
      // Return comparisons that have not been completed required number of times
      return comparisons.filter(comparison => 
        !comparison.hash || (completionMap.get(comparison.hash) || 0) < requiredCompletions
      );
    }
    
    return comparisons;
  }

  // Get stats for displaying in the UI
  const getCompletionStats = () => {
    // Create a map of comparison completions
    const completionMap = new Map();
    
    // Count completions for each comparison
    results.forEach(result => {
      if (result.comparisonId) {
        const count = completionMap.get(result.comparisonId) || 0;
        completionMap.set(result.comparisonId, count + 1);
      }
    });
    
    const totalComparisons = comparisons.length;
    const completedComparisons = comparisons.filter(comparison => 
      comparison.hash && (completionMap.get(comparison.hash) || 0) >= requiredCompletions
    ).length;
    
    return {
      total: totalComparisons,
      completed: completedComparisons,
      incomplete: totalComparisons - completedComparisons,
      percentComplete: totalComparisons ? Math.round((completedComparisons / totalComparisons) * 100) : 0
    };
  };
  
  const stats = getCompletionStats();
  const filteredComparisons = getFilteredComparisons();

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-3xl font-bold">AI Evaluation Platform</h1>
        <button
          onClick={() => setShowAdminPanel(true)}
          className="bg-gray-200 hover:bg-gray-300 text-gray-800 px-4 py-2 rounded-md text-sm font-medium"
        >
          Admin
        </button>
      </div>
      
      {loading ? (
        <div className="flex justify-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-purple-500"></div>
        </div>
      ) : error ? (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative">
          <strong className="font-bold">Error:</strong>
          <span className="block sm:inline"> {error}</span>
        </div>
      ) : comparisons.length === 0 ? (
        <div className="bg-yellow-100 border border-yellow-400 text-yellow-700 px-4 py-3 rounded relative">
          <p>No comparisons available. Please generate comparisons using the API.</p>
        </div>
      ) : (
        <div>
          {/* View Controls */}
          <div className="bg-white shadow-sm rounded-lg p-4 mb-6">
            <div className="flex flex-col md:flex-row justify-between items-center gap-4">
              <div>
                <h2 className="text-xl font-semibold">Comparisons</h2>
                <div className="text-sm text-gray-500 mt-1">
                  {stats.completed} of {stats.total} completed ({stats.percentComplete}%)
                </div>
              </div>
              
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div className="flex items-center">
                  <label htmlFor="requiredCompletions" className="block text-sm font-medium text-gray-700 mr-2">
                    Times Required:
                  </label>
                  <input
                    id="requiredCompletions"
                    type="number"
                    min="1"
                    max="10"
                    value={requiredCompletions}
                    onChange={(e) => {
                      // Handle empty input
                      if (e.target.value === '') {
                        return; // Don't update the state for empty input
                      }
                      
                      // Parse as integer and ensure it's within valid range (1-10)
                      const value = parseInt(e.target.value, 10);
                      if (!isNaN(value) && value >= 1 && value <= 10) {
                        setRequiredCompletions(value);
                      }
                    }}
                    onBlur={(e) => {
                      // When field loses focus, ensure it has a valid value
                      if (e.target.value === '' || isNaN(parseInt(e.target.value, 10))) {
                        setRequiredCompletions(1); // Reset to 1 if invalid
                      }
                    }}
                    className="rounded-md border-gray-300 shadow-sm focus:border-purple-500 focus:ring-purple-500 text-sm w-16"
                  />
                </div>
                
                <div className="flex rounded-md shadow-sm" role="group">
                  <button
                    type="button"
                    onClick={() => setViewMode('all')}
                    className={`px-4 py-2 text-sm font-medium ${
                      viewMode === 'all'
                        ? 'bg-purple-600 text-white'
                        : 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50'
                    } rounded-l-md`}
                  >
                    All ({stats.total})
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('incomplete')}
                    className={`px-4 py-2 text-sm font-medium ${
                      viewMode === 'incomplete'
                        ? 'bg-purple-600 text-white'
                        : 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50'
                    } border-l-0 border-r-0`}
                  >
                    Incomplete ({stats.incomplete})
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('completed')}
                    className={`px-4 py-2 text-sm font-medium ${
                      viewMode === 'completed'
                        ? 'bg-purple-600 text-white'
                        : 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50'
                    } rounded-r-md`}
                  >
                    Completed ({stats.completed})
                  </button>
                </div>
              </div>
            </div>
          </div>
          
          {filteredComparisons.length === 0 ? (
            <div className="bg-gray-100 p-6 rounded-lg text-center">
              <p className="text-gray-600">No comparisons found matching the current filters.</p>
            </div>
          ) : (
            <>
              {/* Group comparisons by task */}
              {filteredComparisons.length > 0 && Object.entries(
                filteredComparisons.reduce((acc, comparison) => {
                  // Only include comparisons with valid taskIds
                  if (!comparison.taskId || comparison.taskId.trim() === '') {
                    console.warn(`Skipping comparison with invalid taskId: ${comparison.taskId}`);
                    return acc; // Skip this comparison
                  }
                  
                  // Group by task ID
                  if (!acc[comparison.taskId]) {
                    acc[comparison.taskId] = []
                  }
                  acc[comparison.taskId].push(comparison)
                  return acc
                }, {})
              ).sort((a, b) => a[0].localeCompare(b[0])).map(([taskId, taskComparisons]) => (
                <div key={taskId} className="mb-8 border border-black/10 rounded-lg p-4 shadow-sm">
                  <h3 className="text-lg font-medium mb-3">Project: {taskId}</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {taskComparisons.map((comparison) => {
                      // Get completion count for this comparison
                      const completionCount = comparison.hash 
                        ? results.filter(r => r.comparisonId === comparison.hash).length
                        : 0;
                      const isCompleted = completionCount >= requiredCompletions;
                      
                      return (
                        <div 
                          key={comparison.hash || `task-${taskId}-${Math.random().toString(36).substring(2, 9)}`} 
                          className={`border border-black/10 rounded-md p-4 hover:bg-gray-50 ${isCompleted ? 'border-green-300' : ''}`}
                        >
                          <div className="flex justify-between items-start">
                            <p className="font-medium mb-2">
                              {comparison.leftModelName} vs {comparison.rightModelName}
                            </p>
                            <span 
                              className={`text-xs font-medium px-2 py-1 rounded-full ${
                                isCompleted 
                                  ? 'bg-green-100 text-green-800' 
                                  : 'bg-yellow-100 text-yellow-800'
                              }`}
                            >
                              {isCompleted 
                                ? `Completed ${completionCount}/${requiredCompletions}` 
                                : `Need ${requiredCompletions - completionCount} more`}
                            </span>
                          </div>
                          <div className="flex flex-col text-sm text-gray-500 mb-3">
                            <div className="flex items-center">
                              <span className="font-medium mr-1">Project:</span>
                              <span className="truncate" title={comparison.taskId}>{comparison.taskId || 'Unnamed'}</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <span className="font-medium mr-1">ID:</span>
                              {comparison.hash ? (
                                <>
                                  <span 
                                    className="cursor-pointer hover:text-blue-500" 
                                    title="Click to copy full ID"
                                    onClick={() => {
                                      navigator.clipboard.writeText(comparison.hash);
                                      const el = document.createElement('div');
                                      el.className = 'fixed top-4 right-4 bg-green-100 text-green-800 p-2 rounded shadow-md z-50';
                                      el.textContent = 'ID copied to clipboard!';
                                      document.body.appendChild(el);
                                      setTimeout(() => document.body.removeChild(el), 2000);
                                    }}
                                  >
                                    {comparison.hash}
                                  </span>
                                </>
                              ) : 'N/A'}
                            </div>
                          </div>
                          {comparison.hash ? (
                            <Link
                              to={`/compare/${comparison.hash}`}
                              className={`inline-block font-medium py-2 px-4 rounded ${
                                isCompleted 
                                  ? 'bg-gray-500 hover:bg-gray-600 text-white' 
                                  : 'bg-purple-600 hover:bg-purple-700 text-white'
                              }`}
                            >
                              {isCompleted ? 'View' : 'Evaluate'}
                            </Link>
                          ) : (
                            <span className="inline-block bg-gray-300 text-gray-600 font-medium py-2 px-4 rounded cursor-not-allowed">
                              No Link
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      <div className="mt-8 p-4 bg-gray-100 rounded-lg">
        <h3 className="text-lg font-medium mb-2">Admin Tools</h3>
        <p className="text-sm text-gray-600 mb-4">
          Generate comparison links for all projects or filter by completion status.
        </p>
        
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="border border-black/10 bg-white p-4 rounded-lg">
            <h4 className="font-medium mb-3">Generate Comparisons</h4>
            <div className="space-y-4">
              <button
                onClick={async () => {
                  try {
                    setGeneratingAll(true)
                    const response = await fetch('/api/generator/generate-all', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                      },
                      body: JSON.stringify({
                        saveToFile: true
                      })
                    })
                    if (!response.ok) {
                      throw new Error('Failed to generate comparisons')
                    }
                    const data = await response.json()
                    
                    // Create a detailed message about what happened
                    let message = `Summary of comparison generation:\n\n`;
                    message += `Projects processed: ${data.tasksProcessed}\n`;
                    message += `New comparisons created: ${data.totalComparisonsCreated}\n`;
                    
                    if (data.totalComparisonsSkipped && data.totalComparisonsSkipped > 0) {
                      message += `Existing comparisons (skipped): ${data.totalComparisonsSkipped}\n`;
                      message += `Total comparisons: ${data.totalComparisons}\n\n`;
                      message += `Note: Duplicate comparisons were automatically detected and skipped.`;
                    } else {
                      message += `Total comparisons: ${data.totalComparisons || data.totalComparisonsCreated}`;
                    }
                    
                    alert(message)
                    
                    // Only reload if new comparisons were actually created
                    if (data.totalComparisonsCreated > 0) {
                      window.location.reload()
                    }
                  } catch (err) {
                    console.error('Error generating comparisons:', err)
                    alert(`Error generating comparisons: ${err.message}`)
                  } finally {
                    setGeneratingAll(false)
                  }
                }}
                disabled={generatingAll || generatingAIvsHuman}
                className={`w-full font-medium py-2 px-4 rounded flex items-center justify-center ${
                  generatingAll || generatingAIvsHuman
                    ? 'bg-gray-400 cursor-not-allowed text-white' 
                    : 'bg-green-600 hover:bg-green-700 text-white'
                }`}
              >
                {generatingAll ? (
                  <>
                    <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Generating Comparisons...
                  </>
                ) : (
                  'Generate All Comparisons'
                )}
              </button>
              
              <button
                onClick={async () => {
                  try {
                    setGeneratingAIvsHuman(true)
                    const response = await fetch('/api/generator/generate-all-ai-vs-human', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                      },
                      body: JSON.stringify({
                        saveToFile: true,
                        anonymize: false // Do not anonymize by default
                      })
                    })
                    if (!response.ok) {
                      throw new Error('Failed to generate AI vs Human comparisons')
                    }
                    const data = await response.json()
                    
                    // Create a detailed message about what happened
                    let message = `Summary of AI vs Human comparison generation:\n\n`;
                    message += `Projects processed: ${data.tasksProcessed}\n`;
                    message += `New comparisons created: ${data.totalComparisonsCreated}\n`;
                    
                    if (data.totalComparisonsSkipped && data.totalComparisonsSkipped > 0) {
                      message += `Existing comparisons (skipped): ${data.totalComparisonsSkipped}\n`;
                      message += `Total comparisons: ${data.totalComparisons}\n\n`;
                      message += `Note: Duplicate comparisons were automatically detected and skipped.`;
                    } else {
                      message += `Total comparisons: ${data.totalComparisons || data.totalComparisonsCreated}`;
                    }
                    
                    alert(message)
                    
                    // Only reload if new comparisons were actually created
                    if (data.totalComparisonsCreated > 0) {
                      window.location.reload()
                    }
                  } catch (err) {
                    console.error('Error generating AI vs Human comparisons:', err)
                    alert(`Error generating comparisons: ${err.message}`)
                  } finally {
                    setGeneratingAIvsHuman(false)
                  }
                }}
                disabled={generatingAll || generatingAIvsHuman}
                className={`w-full font-medium py-2 px-4 rounded flex items-center justify-center ${
                  generatingAll || generatingAIvsHuman
                    ? 'bg-gray-400 cursor-not-allowed text-white' 
                    : 'bg-purple-600 hover:bg-purple-700 text-white'
                }`}
              >
                {generatingAIvsHuman ? (
                  <>
                    <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Generating AI vs Human...
                  </>
                ) : (
                  'Generate All AI vs Human'
                )}
              </button>
              
              <button
                disabled={generatingAll || generatingAIvsHuman}
                onClick={async () => {
                  const taskId = prompt('Enter task directory to generate comparisons for:')
                  if (!taskId) return
                  
                  try {
                    const response = await fetch(`/api/generator/generate-task/${taskId}`, {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                      },
                      body: JSON.stringify({
                        saveToFile: true
                      })
                    })
                    if (!response.ok) {
                      throw new Error('Failed to generate comparisons')
                    }
                    const data = await response.json()
                    
                    // Create a detailed message about what happened
                    let message = `Summary of comparison generation for project '${taskId}':\n\n`;
                    message += `New comparisons created: ${data.comparisonsCreated}\n`;
                    
                    if (data.comparisonsSkipped && data.comparisonsSkipped > 0) {
                      message += `Existing comparisons (skipped): ${data.comparisonsSkipped}\n`;
                      message += `Total comparisons: ${data.totalComparisons}\n\n`;
                      message += `Note: Duplicate comparisons were automatically detected and skipped.`;
                    } else {
                      message += `Total comparisons: ${data.totalComparisons || data.comparisonsCreated}`;
                    }
                    
                    alert(message)
                    
                    // Only reload if new comparisons were actually created
                    if (data.comparisonsCreated > 0) {
                      window.location.reload()
                    }
                  } catch (err) {
                    console.error('Error generating comparisons:', err)
                    alert(`Error generating comparisons: ${err.message}`)
                  }
                }}
                className={`w-full font-medium py-2 px-4 rounded ${
                  generatingAll || generatingAIvsHuman
                    ? 'bg-gray-400 cursor-not-allowed text-white' 
                    : 'bg-blue-600 hover:bg-blue-700 text-white'
                }`}
              >
                Generate For Specific Task
              </button>
              
              <button
                disabled={generatingAll || generatingAIvsHuman}
                onClick={async () => {
                  const taskId = prompt('Enter task directory to generate AI vs Human comparisons for:')
                  if (!taskId) return
                  
                  try {
                    const response = await fetch(`/api/generator/generate-ai-vs-human/${taskId}`, {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                      },
                      body: JSON.stringify({
                        saveToFile: true,
                        anonymize: false // Do not anonymize by default
                      })
                    })
                    if (!response.ok) {
                      const errorData = await response.json();
                      throw new Error(errorData.message || 'Failed to generate AI vs Human comparisons')
                    }
                    const data = await response.json()
                    
                    // Create a detailed message about what happened
                    let message = `Summary of AI vs Human comparison generation for project '${taskId}':\n\n`;
                    message += `New comparisons created: ${data.comparisonsCreated}\n`;
                    
                    if (data.comparisonsSkipped && data.comparisonsSkipped > 0) {
                      message += `Existing comparisons (skipped): ${data.comparisonsSkipped}\n`;
                      message += `Total comparisons: ${data.totalComparisons}\n\n`;
                      message += `Note: Duplicate comparisons were automatically detected and skipped.`;
                    } else {
                      message += `Total comparisons: ${data.totalComparisons || data.comparisonsCreated}`;
                    }
                    
                    alert(message)
                    
                    // Only reload if new comparisons were actually created
                    if (data.comparisonsCreated > 0) {
                      window.location.reload()
                    }
                  } catch (err) {
                    console.error('Error generating AI vs Human comparisons:', err)
                    alert(`Error generating comparisons: ${err.message}`)
                  }
                }}
                className={`w-full font-medium py-2 px-4 rounded ${
                  generatingAll || generatingAIvsHuman
                    ? 'bg-gray-400 cursor-not-allowed text-white' 
                    : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                }`}
              >
                Generate AI vs Human for Project
              </button>
            </div>
          </div>
          
          <div className="border border-black/10 bg-white p-4 rounded-lg">
            <h4 className="font-medium mb-3">Generate Links by Status</h4>
            <div className="space-y-4">
              <button
                onClick={async () => {
                  try {
                    // Get incomplete comparisons based on current required completions
                    const incompleteComparisons = getFilteredComparisons().filter(comparison => {
                      const completionCount = comparison.hash 
                        ? results.filter(r => r.comparisonId === comparison.hash).length
                        : 0;
                      return !comparison.hash || completionCount < requiredCompletions;
                    });
                    
                    if (incompleteComparisons.length === 0) {
                      alert('No incomplete comparisons found with current filter settings.');
                      return;
                    }
                    
                    // Create a JSON object with all links
                    const links = incompleteComparisons
                      .filter(comparison => comparison.hash) // Filter out items without a hash
                      .map(comparison => ({
                        hash: comparison.hash,
                        url: `${window.location.origin}/compare/${comparison.hash}`,
                        taskId: comparison.taskId,
                        models: `${comparison.leftModelName} vs ${comparison.rightModelName}`
                      }));
                    
                    // Create and download a JSON file
                    const dataStr = JSON.stringify(links, null, 2);
                    const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);
                    
                    const exportFileDefaultName = 'incomplete_comparisons.json';
                    const linkElement = document.createElement('a');
                    linkElement.setAttribute('href', dataUri);
                    linkElement.setAttribute('download', exportFileDefaultName);
                    linkElement.click();
                  } catch (err) {
                    console.error('Error generating links:', err);
                    alert(`Error generating links: ${err.message}`);
                  }
                }}
                className="w-full bg-yellow-600 hover:bg-yellow-700 text-white font-medium py-2 px-4 rounded"
              >
                Download Incomplete Links
              </button>
              
              <button
                onClick={async () => {
                  try {
                    // Create a filtered list based on current view settings
                    const filteredComparisons = getFilteredComparisons();
                    
                    if (filteredComparisons.length === 0) {
                      alert('No comparisons found with current filter settings.');
                      return;
                    }
                    
                    // Create a JSON object with all links
                    const links = filteredComparisons
                      .filter(comparison => comparison.hash) // Filter out items without a hash
                      .map(comparison => {
                        const completionCount = results.filter(r => r.comparisonId === comparison.hash).length;
                        return {
                          hash: comparison.hash,
                          url: `${window.location.origin}/compare/${comparison.hash}`,
                          taskId: comparison.taskId,
                          models: `${comparison.leftModelName} vs ${comparison.rightModelName}`,
                          completionCount,
                          isCompleted: completionCount >= requiredCompletions
                        };
                      });
                    
                    // Create and download a JSON file
                    const dataStr = JSON.stringify(links, null, 2);
                    const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);
                    
                    const exportFileDefaultName = 'filtered_comparisons.json';
                    const linkElement = document.createElement('a');
                    linkElement.setAttribute('href', dataUri);
                    linkElement.setAttribute('download', exportFileDefaultName);
                    linkElement.click();
                  } catch (err) {
                    console.error('Error generating links:', err);
                    alert(`Error generating links: ${err.message}`);
                  }
                }}
                className="w-full bg-purple-600 hover:bg-purple-700 text-white font-medium py-2 px-4 rounded"
              >
                Download Current View Links
              </button>
            </div>
          </div>
          
          <div className="border border-black/10 bg-white p-4 rounded-lg">
            <h4 className="font-medium mb-3 text-red-600">Clear Comparisons</h4>
            <div className="space-y-4">
              <button
                onClick={async () => {
                  // Show confirmation dialog
                  const isConfirmed = window.confirm(
                    'WARNING: This will delete ALL comparison data. This action cannot be undone.\n\nAre you sure you want to continue?'
                  );
                  
                  if (!isConfirmed) return;
                  
                  // Ask for double confirmation to prevent accidents
                  const doubleConfirm = window.confirm(
                    'FINAL WARNING: ALL comparison data will be permanently deleted.\n\nType "confirm" in the next prompt to proceed.'
                  );
                  
                  if (!doubleConfirm) return;
                  
                  const confirmText = prompt('Type "confirm" to delete all comparisons:');
                  if (confirmText !== 'confirm') {
                    alert('Operation cancelled.');
                    return;
                  }
                  
                  try {
                    const response = await fetch('/api/generator/clear-all', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                      },
                      body: JSON.stringify({
                        confirmed: 'true'
                      })
                    });
                    
                    if (!response.ok) {
                      const errorData = await response.json();
                      throw new Error(errorData.error || 'Failed to clear comparisons');
                    }
                    
                    const data = await response.json();
                    alert(`Successfully deleted ${data.deletedCount} comparison files.`);
                    
                    // Refresh the page
                    window.location.reload();
                  } catch (err) {
                    console.error('Error clearing comparisons:', err);
                    alert(`Error clearing comparisons: ${err.message}`);
                  }
                }}
                className="w-full bg-red-600 hover:bg-red-700 text-white font-medium py-2 px-4 rounded"
              >
                Clear ALL Comparisons
              </button>
              
              <button
                onClick={async () => {
                  // Get unique task IDs from all comparisons
                  const taskIds = [...new Set(comparisons.map(c => c.taskId).filter(Boolean))];
                  
                  if (taskIds.length === 0) {
                    alert('No tasks found to clear.');
                    return;
                  }
                  
                  // Create a simple select dialog
                  const dialog = document.createElement('div');
                  dialog.className = 'fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50';
                  dialog.innerHTML = `
                    <div class="bg-white rounded-lg shadow-lg p-6 max-w-md w-full mx-4">
                      <h3 class="text-lg font-medium mb-4 text-red-600">Select Project to Clear</h3>
                      <p class="text-sm text-gray-600 mb-4">Please select a project to clear all its comparisons:</p>
                      <select id="task-select" class="w-full p-2 border rounded mb-4">
                        ${taskIds.map(id => `<option value="${id}">${id}</option>`).join('')}
                      </select>
                      <div class="flex justify-end gap-2">
                        <button id="cancel-btn" class="px-4 py-2 bg-gray-300 text-gray-800 rounded hover:bg-gray-400">Cancel</button>
                        <button id="confirm-btn" class="px-4 py-2 bg-orange-500 text-white rounded hover:bg-orange-600">Clear Selected Task</button>
                      </div>
                    </div>
                  `;
                  
                  document.body.appendChild(dialog);
                  
                  // Handle cancel
                  document.getElementById('cancel-btn').addEventListener('click', () => {
                    document.body.removeChild(dialog);
                  });
                  
                  // Handle confirm
                  document.getElementById('confirm-btn').addEventListener('click', async () => {
                    const selectEl = document.getElementById('task-select');
                    const taskId = selectEl.value;
                    
                    // Remove dialog
                    document.body.removeChild(dialog);
                    
                    // Show confirmation dialog
                    const isConfirmed = window.confirm(
                      `WARNING: This will delete all comparison data for project "${taskId}". This action cannot be undone.\n\nAre you sure you want to continue?`
                    );
                    
                    if (!isConfirmed) return;
                    
                    try {
                      const response = await fetch(`/api/generator/clear-task/${taskId}`, {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({
                          confirmed: 'true'
                        })
                      });
                      
                      if (!response.ok) {
                        const errorData = await response.json();
                        throw new Error(errorData.error || 'Failed to clear task comparisons');
                      }
                      
                      const data = await response.json();
                      alert(`Successfully deleted ${data.deletedCount} comparison files for project ${taskId}.`);
                      
                      // Refresh the page
                      window.location.reload();
                    } catch (err) {
                      console.error('Error clearing task comparisons:', err);
                      alert(`Error clearing task comparisons: ${err.message}`);
                    }
                  });
                }}
                className="w-full bg-orange-500 hover:bg-orange-600 text-white font-medium py-2 px-4 rounded"
              >
                Clear Project Comparisons
              </button>
            </div>
          </div>
        </div>
      </div>
      
      {showAdminPanel && (
        <AdminPanel onClose={() => setShowAdminPanel(false)} />
      )}
    </div>
  )
}

export default HomePage