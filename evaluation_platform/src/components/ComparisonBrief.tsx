import { useState } from 'react';
import { Allotment } from 'allotment';

// Components
import FileExplorer from '@/components/FileExplorer';
import FileViewer from '@/components/FileViewer';
import Markdown from '@/components/Markdown';
import EvaluatorNotes from '@/components/EvaluatorNotes';
import type { EvaluatorNote } from '@server/utils/evaluatorNotes';

// Utils
import type { FileNode, File } from '@server/routes/comparisons';


type ComparisonBriefProps = {
  files: FileNode[],
  content: string,
  evaluatorNotes?: EvaluatorNote | null
}

export default function ComparisonBrief(props: ComparisonBriefProps) {
  const [hidden, setHidden] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [selectedBriefFile, setSelectedBriefFile] = useState<File | null>(null);

  const hasBriefFile = (files: FileNode[]): boolean => {
    const checkFiles = (nodes: FileNode[]): boolean => {
      return nodes.some(node => {
        if (node.type === 'file') {
          const name = node.name.toLowerCase();
          return name.startsWith('brief') || name.includes('readme') || name.includes('task');
        }

        return checkFiles(node.children);
      });
    };

    return checkFiles(files);
  };

  const enhancedFiles = hasBriefFile(props.files)
    ? props.files
    : [
        {
          type: 'file' as const,
          name: 'brief.md',
          url: '',
          _isBriefContent: true
        },
        ...props.files
      ];

  return (
    <div className="rounded-lg border border-gray-200 overflow-hidden bg-white">
      <div className="bg-gray-100 px-4 py-2 flex justify-between items-center gap-4">
        <h3 className="font-medium">Project Brief</h3>
        <div className="flex items-center space-x-2">
          <button
            onClick={() => setExpanded(!expanded)}
            className="cursor-pointer px-2 py-1 text-xs bg-theme hover:bg-theme-hover text-white rounded"
          >
            {expanded ? 'Collapse' : 'Expand'}
          </button>
          <button
            onClick={() => setHidden(!hidden)}
            className="cursor-pointer px-2 py-1 text-xs bg-secondary hover:bg-secondary-hover text-white rounded"
          >
            {hidden ? 'Show' : 'Hide'}
          </button>
        </div>
      </div>

      {/* show the evaluator guidance card on the brief header when available. */}
      {props.evaluatorNotes && !hidden ? (
        <div className="border-b border-gray-200 px-4 py-4">
          <EvaluatorNotes note={props.evaluatorNotes} />
        </div>
      ) : null}

      <div style={{ height: hidden ? 0 : expanded ? '600px' : '200px', transition: 'height 0.3s ease' }}>
        <Allotment>
          <Allotment.Pane minSize={200} preferredSize={250} maxSize={400}>
            <FileExplorer
              files={enhancedFiles}
              onFileSelect={setSelectedBriefFile}
              title="Brief Files"
              selectedFile={selectedBriefFile}
            />
          </Allotment.Pane>
          <Allotment.Pane>
            {selectedBriefFile ? (
              (selectedBriefFile as any)._isBriefContent ? (
                <Markdown className="px-6 py-4 h-full overflow-auto">
                  {props.content}
                </Markdown>
              ) : (
                <FileViewer file={selectedBriefFile} />
              )
            ) : props.content ? (
              <Markdown className="px-6 py-4 h-full overflow-auto">
                {props.content}
              </Markdown>
            ) : (
              <div className="flex items-center justify-center h-full text-gray-500">
                Select a file
              </div>
            )}
          </Allotment.Pane>
        </Allotment>
      </div>
    </div>
  )
}
