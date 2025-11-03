import ViewerContainer from '@/components/viewers/ViewerContainer';

// Utils
import type { DefaultViewerProps } from "@/components/viewers/FallbackViewer";


/**
 * MSOfficeViewer Component
 * 
 * A viewer for Microsoft Office 365 files (ppt, pptx, doc, docx)
 */
export default function MSOfficeViewer({ file, viewerId }: DefaultViewerProps) {
  const uri = new URL(file.url, window.location.href).href;

  return (
    <ViewerContainer
      title={file.name}
      errorTitle="PowerPoint Viewer Error"
    >
      <iframe
        className="h-full"
        src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(uri)}`}
      />
    </ViewerContainer>
  );
}
