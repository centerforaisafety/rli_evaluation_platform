import { useMemo } from 'react';
import { NodeRendererProps, Tree } from 'react-arborist';
import useResizeObserver from 'use-resize-observer';
import {
  Folder,
  File as FileIcon,
  FileText,
  FileImage,
  FileVideo,
  FileAudio,
  LucideChevronDown,
  LucideChevronRight,
  FileCode2,
  FileJson2,
  FileBox,
  FileSpreadsheet,
  FileType,
  FilePieChart
} from 'lucide-react';

// Utils
import type { FileNode, File } from '@server/routes/comparisons';
import {
  audioExtensions,
  cadExtensions,
  codeExtensions,
  imageExtensions,
  tiffExtensions,
  modelExtensions,
  textExtensions,
  videoExtensions
} from '@/utils/ViewerFactory';

import './FileExplorer.css';


type FileExplorerProps = {
  files: FileNode[],
  onFileSelect: (file: File) => void,
  title: string,
  selectedFile: File | null,
  expandedByDefault?: boolean,
}

export default function FileExplorer(props: FileExplorerProps) {
  // Convert files to arborist format
  const data = useMemo(() => transformFilesToNodes(props.files), [props.files]);

  // Get parent size
  const { ref, width = 250, height = 300 } = useResizeObserver();

  // Selection handling (string id)
  const selectedId = useMemo(() => {
    if (!props.selectedFile) return undefined;

    // Find id by traversing
    const path = findPathForFile(props.files, props.selectedFile);
    return path ? path.join('/') : undefined;
  }, [props.selectedFile, props.files]);

  return (
    <div className="file-explorer bg-[#f5f5f5] h-full flex flex-col">
      <h3 className="text-lg font-medium px-3 py-1 bg-[#e7e7e7] h-8 border-b flex-none">
        {props.title}
      </h3>
      <div className="grow overflow-hidden" ref={ref}>
        <Tree
          data={data}
          width={width}
          height={height}
          rowHeight={24}
          indent={16}
          openByDefault={props.expandedByDefault}
          selection={selectedId}
          disableDrag
          disableDrop
          disableEdit
          onSelect={(nodes) => {
            if (!nodes || nodes.length === 0) return;
            const node = nodes[0];
            if (node && node.isLeaf) {
              props.onFileSelect(node.data.original as File);
            }
          }}
        >
          {NodeRenderer}
        </Tree>
      </div>
    </div>
  );
};

// Node renderer component
function NodeRenderer({ node, style, dragHandle }: NodeRendererProps<TransformedNode>) {
  const isFolder = node.isInternal;
  const Icon = isFolder
    ? Folder
    : getFileIconComponent(node.data.name);

  return (
    <div
      style={style}
      ref={dragHandle}
      className={`w-full select-none ${node.isSelected ? 'bg-[#dbeafe]' : 'hover:bg-[#e5e7eb]'}`}
      onClick={() => {
        if (isFolder) {
          node.toggle();
        } else {
          node.select();
        }
      }}
    >
      <div className="px-2 flex items-center gap-1.5">
        {isFolder && (
          <span className="opacity-50">
            {node.isOpen ? <LucideChevronDown size={16} /> : <LucideChevronRight size={16} />}
          </span>
        )}
        <Icon
          size={16}
          className={'flex-none' + (isFolder ? '' : ' ml-[1.375rem]')}
        />
        <span className="whitespace-nowrap overflow-hidden text-ellipsis">{node.data.name}</span>
      </div>
    </div>
  );
}

// Transform function
type TransformedNode = {
  id: string,
  name: string,
  children?: TransformedNode[],
  original: FileNode
}
function transformFilesToNodes(items: FileNode[], parentPath: string[] = []): TransformedNode[] {
  return items.map((item) => {
    const path = [...parentPath, item.name];
    const id = path.join('/');
    if (item.type === 'folder') {
      return {
        id,
        name: item.name,
        children: transformFilesToNodes(item.children, path),
        original: item,
      };
    }
    return { id, name: item.name, original: item };
  });
}

// Helper to find path array for selected file
function findPathForFile(items: FileNode[], target: File, parentPath: string[] = []): string[] | null {
  for (const item of items) {
    const currentPath = [...parentPath, item.name];
    if (item === target) return currentPath;
    if (item.type === 'folder' && item.children) {
      const res = findPathForFile(item.children, target, currentPath);
      if (res) return res;
    }
  }
  return null;
}

function getFileIconComponent(filename: string) {
  const ext = filename.split('.').pop()?.toLowerCase();
  if (!ext) return FileIcon;

  if (ext === 'json') return FileJson2;
  if (ext === 'pdf' || ext === 'md') return FileText;

  if (imageExtensions.includes(ext) || tiffExtensions.includes(ext)) return FileImage;
  if (videoExtensions.includes(ext)) return FileVideo;
  if (audioExtensions.includes(ext)) return FileAudio;
  if (['ppt', 'pptx'].includes(ext)) return FilePieChart;
  if (['doc', 'docx'].includes(ext)) return FileType;
  if (['xls', 'xlsx', 'xlsm', 'csv'].includes(ext)) return FileSpreadsheet;
  if (modelExtensions.includes(ext) || cadExtensions.includes(ext)) return FileBox;
  if (codeExtensions.includes(ext)) return FileCode2;
  if (textExtensions.includes(ext)) return FileText;

  return FileIcon;
}
