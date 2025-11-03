import { useState } from 'react';
import { Allotment } from "allotment";
import { ChevronLeft, ChevronRight } from 'lucide-react';

// Components
import FileExplorer from "@/components/FileExplorer";
import FileViewer from "@/components/FileViewer";

// Utils
import type { FileNode, File } from '@server/routes/comparisons';


type ComparisonPanelProps = {
  type: 'left' | 'right',
  viewMode: 'split' | 'left' | 'right',
  files: FileNode[],
  selectedFile: File | null,
  setSelectedFile: (file: File) => void
}

export default function ComparisonPanel(props: ComparisonPanelProps) {
  const category = props.type === 'left' ? 'Reference' : 'Alternative';
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // In split mode, show the separator but don't show sidebars (headers are shown separately)
  const showSeparator = props.viewMode === 'split';

  // In single-view mode, sidebar can be toggled
  const isSingleViewMode = props.viewMode === props.type;
  const sidebarVisible = isSingleViewMode && !isSidebarCollapsed;

  return (
    <div
      className="w-full min-w-0 relative"
      hidden={props.viewMode !== 'split' && props.viewMode !== props.type}
    >
      <Allotment separator={showSeparator}>
        <Allotment.Pane
          minSize={150}
          preferredSize={200}
          maxSize={400}
          visible={sidebarVisible}
        >
          <FileExplorer
            files={props.files}
            onFileSelect={props.setSelectedFile}
            title={`${category} Files`}
            selectedFile={props.selectedFile}
          />
        </Allotment.Pane>
        <Allotment.Pane>
          <div className="h-full relative">
            {/* Toggle button for single-view mode */}
            {isSingleViewMode && (
              <button
                onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
                className="absolute top-2 left-2 z-10 bg-white border border-gray-300 rounded p-1 shadow-sm hover:bg-gray-50 transition-colors"
                title={isSidebarCollapsed ? 'Show file explorer' : 'Hide file explorer'}
              >
                {isSidebarCollapsed ? (
                  <ChevronRight className="w-4 h-4" />
                ) : (
                  <ChevronLeft className="w-4 h-4" />
                )}
              </button>
            )}

            <div className={isSingleViewMode ? "h-full viewer-with-toggle" : "h-full"}>
              {props.selectedFile ? (
                <FileViewer file={props.selectedFile} />
              ) : (
                <div className="flex items-center justify-center h-full text-gray-500">
                  Select a file from {category} deliverables
                </div>
              )}
            </div>
          </div>
        </Allotment.Pane>
      </Allotment>
    </div>
  )
}
