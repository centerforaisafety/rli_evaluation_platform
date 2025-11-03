import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Allotment } from 'allotment';

// Components
import ComparisonBrief from '@/components/ComparisonBrief';
import ComparisonPanel from '@/components/ComparisonPanel';
import EvaluationPanel from '@/components/EvaluationPanel';
import ComparisonHeader from '@/components/ComparisonHeader';

// Utils
import { ViewerRegistryProvider } from '@/utils/ViewerContext'
import type { File, ComparisonResponse, FileNode } from "@server/routes/comparisons";
import type { Comparison } from "@server/utils/comparisons";
import type { EvaluatorNote } from "@server/utils/evaluatorNotes";


type ViewMode = 'split' | 'left' | 'right';

type ComparisonPageProps = {
  userId: string
}

export default function ComparisonPage(props: ComparisonPageProps) {
  const { comparisonId } = useParams();
  const navigate = useNavigate();

  const [filesLeft, setFilesLeft] = useState<FileNode[]>([]);
  const [filesRight, setFilesRight] = useState<FileNode[]>([]);
  const [selectedLeftFile, setSelectedLeftFile] = useState<File | null>(null);
  const [selectedRightFile, setSelectedRightFile] = useState<File | null>(null);

  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [briefContent, setBriefContent] = useState('');
  const [briefFiles, setBriefFiles] = useState<FileNode[]>([]);
  const [evaluatorNotes, setEvaluatorNotes] = useState<EvaluatorNote | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // View mode state
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    // Initialize from localStorage or default to 'split'
    return localStorage.getItem('comparisonViewMode') as ViewMode || 'split'
  })

  // Handle view mode changes with event dispatch
  const handleViewModeChange = (newMode: ViewMode) => {
    // Dispatch event before changing view to allow components to preserve state
    window.dispatchEvent(new CustomEvent('beforeViewChange'));
    setViewMode(newMode);
  }

  // Auto-expanding file viewer height with increased maximum
  const [fileViewerHeight, setFileViewerHeight] = useState(600)
  const fileViewerRef = useRef(null)
  
  // Use ResizeObserver to adjust height when parent container resizes
  useEffect(() => {
    const currentRef = fileViewerRef.current

    if (currentRef) {
      const resizeObserver = new ResizeObserver(entries => {
        for (const entry of entries) {
          // Get the height of the parent container
          const containerHeight = entry.contentRect.height

          // Increase maximum height to accommodate taller content
          const newHeight = Math.max(500, Math.min(1200, containerHeight))
          setFileViewerHeight(newHeight)
        }
      })

      resizeObserver.observe(currentRef)

      return () => {
        if (currentRef) {
          resizeObserver.unobserve(currentRef)
        }
      }
    }
  }, [])

  // Fetch comparison data
  useEffect(() => {
    if (!comparisonId) return;

    const fetchComparisonData = async () => {
      setLoading(true);

      try {
        const res = await fetch(`/api/comparisons/${comparisonId}`);
        if (res.status === 404) return navigate('/');

        const data = await res.json() as ComparisonResponse;
        setComparison(data.comparison);
        console.info("Comparison hash:", data.comparison.hash);
        console.info("Project ID:", data.comparison.taskId);

        // Assign Human to left (Human) side and AI to right (AI) side
        const humanFiles = data.comparison.isLeftAI ? data.right : data.left;
        const aiFiles = data.comparison.isLeftAI ? data.left : data.right;

        setFilesLeft(humanFiles);
        setFilesRight(aiFiles);

        // Handle brief content
        setBriefContent(data.brief.content)
        setBriefFiles(data.brief.files);
        setEvaluatorNotes(data.brief.evaluatorNotes ?? null);

      } catch (err) {
        console.error('Error fetching comparison data:', err);
        if (!(err instanceof Error)) return;
        setError(err.message);
      } finally {
        setLoading(false)
      }
    }

    void fetchComparisonData();
  }, [comparisonId])

  // Save viewMode to localStorage whenever it changes
  useEffect(() => {
    localStorage.setItem('comparisonViewMode', viewMode);
  }, [viewMode]);

  return (
    <ViewerRegistryProvider>
      <div className="container mx-auto px-4 pt-12 pb-20 grow flex flex-col gap-12 min-h-screen">

        {loading ? (
          <div className="flex items-center justify-center p-12">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-purple-500"></div>
          </div>
        ) : error ? (
          <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative">
            {error}
          </div>
        ) : (
          <>
            {/* Brief Section */}
            <ComparisonBrief
              files={briefFiles}
              content={briefContent}
              evaluatorNotes={evaluatorNotes}
            />

            {/* View switcher */}
            <div className="view-switcher-container flex justify-center -mb-8">
              <div className="inline-flex rounded-md shadow-sm" role="group">
                <button
                  type="button"
                  onClick={() => handleViewModeChange('left')}
                  className={`cursor-pointer px-4 py-2 text-sm font-medium border rounded-l-lg ${
                    viewMode === 'left'
                      ? 'bg-theme text-white border-theme'
                      : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  Left View Only
                </button>
                <button
                  type="button"
                  onClick={() => handleViewModeChange('split')}
                  className={`cursor-pointer px-4 py-2 text-sm font-medium border-t border-b ${
                    viewMode === 'split'
                      ? 'bg-theme text-white border-theme'
                      : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  Split View
                </button>
                <button
                  type="button"
                  onClick={() => handleViewModeChange('right')}
                  className={`cursor-pointer px-4 py-2 text-sm font-medium border rounded-r-lg ${
                    viewMode === 'right'
                      ? 'bg-theme text-white border-theme'
                      : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  Right View Only
                </button>
              </div>
            </div>

            {/* File Viewer Section - directly rendered here */}
            <div
              ref={fileViewerRef}
              className="rounded-lg overflow-hidden border border-gray-200 flex flex-col relative shadow-lg"
              style={{
                height: `${fileViewerHeight}px`,
                minHeight: '600px',
              }}
            >
              <Allotment vertical defaultSizes={[40, 60]}>
                <Allotment.Pane
                  minSize={150}
                  preferredSize={200}
                  maxSize={400}
                  visible={viewMode === 'split'}
                >
                  <div className="h-full flex divide-x-2 divide-[rgb(128_128_128/0.35)]">
                    <ComparisonHeader
                      type="left"
                      files={filesLeft}
                      selectedFile={selectedLeftFile}
                      setSelectedFile={setSelectedLeftFile}
                    />

                    <ComparisonHeader
                      type="right"
                      files={filesRight}
                      selectedFile={selectedRightFile}
                      setSelectedFile={setSelectedRightFile}
                    />
                  </div>
                </Allotment.Pane>

                <Allotment.Pane>
                  <div className="h-full flex">
                    <ComparisonPanel
                      type="left"
                      viewMode={viewMode}
                      files={filesLeft}
                      selectedFile={selectedLeftFile}
                      setSelectedFile={setSelectedLeftFile}
                    />

                    <ComparisonPanel
                      type="right"
                      viewMode={viewMode}
                      files={filesRight}
                      selectedFile={selectedRightFile}
                      setSelectedFile={setSelectedRightFile}
                    />
                  </div>
                </Allotment.Pane>
              </Allotment>

              {/* Auto-resizing container - no drag handle needed */}
            </div>

            {/* Selection and Evaluation Section */}
            {/*
            <EvaluationPanel
              userId={props.userId}
              comparisonId={comparisonId!}
            />
            */}
          </>
        )}
      </div>
    </ViewerRegistryProvider>
  )
}
