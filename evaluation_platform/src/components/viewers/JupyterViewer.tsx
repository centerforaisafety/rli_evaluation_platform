import { JupyterNotebook } from '@ky28059/react-jupyter-renderer';
import ViewerContainer from './ViewerContainer';

// Utils
import type { DefaultViewerProps } from "@/components/viewers/FallbackViewer";
import type { File } from '@server/routes/comparisons';
import { useFileContent } from '@/hooks/useFileContent';


/**
 * JupyterViewer Component
 * 
 * A viewer for Jupyter Notebook files (.ipynb).
 */
export default function JupyterViewer({ file, viewerId }: DefaultViewerProps) {
  const { content: notebook, loading, error } = useFileContent(file, jsonStrategy);

  return (
    <ViewerContainer
      title={file?.name}
      loading={loading}
      error={error}
      errorTitle="Jupyter Viewer Error"
    >
      <JupyterNotebook
        notebook={notebook}
        wrapperClassName="text-sm h-full overflow-auto"
        markdownClassName="markdown mb-4"
        codeCellClassName="group my-2"
        executionCountClassName="font-mono group-data-active:text-sky-600 group-data-edited:text-orange-400!"
        runButtonClassName="cursor-pointer text-right px-1"
        codeEditorClassName="prismjs border border-black/10 bg-[rgb(245_245_245)] focus-within:ring focus-within:ring-sky-600"
        streamOutputClassName="mt-2 px-2 py-1 overflow-x-auto"
        errorOutputClassName="mt-2 px-2 py-1 overflow-x-auto bg-red-500/20"
        indicatorClassName="hidden group-data-active:block absolute left-1 w-2 rounded-xs h-full bg-sky-600 group-data-edited:bg-orange-400"
      />
    </ViewerContainer>
  );
}

export const jsonStrategy = async (f: File) => {
  const url = new URL(f.url, window.location.origin);

  console.log(`Fetching content from: ${url}`);
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to fetch: ${response.status} ${response.statusText}`);
  }

  const raw = await response.text();
  console.log(raw);
  return JSON.parse(raw);
}
