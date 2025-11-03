import FileExplorer from "@/components/FileExplorer";
import type { File, FileNode } from "@server/routes/comparisons";


type ComparisonHeaderProps = {
  type: 'left' | 'right',
  files: FileNode[],
  selectedFile: File | null,
  setSelectedFile: (file: File) => void,
}

export default function ComparisonHeader(props: ComparisonHeaderProps) {
  const category = props.type === 'left' ? 'Reference' : 'Alternative';

  return (
    <div className="w-full min-w-0">
      <FileExplorer
        files={props.files}
        onFileSelect={props.setSelectedFile}
        title={`${category} deliverables`}
        selectedFile={props.selectedFile}
      />
    </div>
  )
}
