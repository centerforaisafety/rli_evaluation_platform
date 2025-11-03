import PdfViewer from '@/components/viewers/PdfViewer';
import TextViewer from '@/components/viewers/TextViewer';
import ImageViewer from '@/components/viewers/ImageViewer';
import TiffViewer from '@/components/viewers/TiffViewer';
import VideoViewer from '@/components/viewers/VideoViewer';
import AudioViewer from '@/components/viewers/AudioViewer';
import MidiViewer from '@/components/viewers/MidiViewer';
import SpreadsheetViewer from '@/components/viewers/SpreadsheetViewer';
import FallbackViewer from '@/components/viewers/FallbackViewer';
import HtmlViewer from '@/components/viewers/HtmlViewer';
import ModelViewer from '@/components/viewers/ModelViewer';
import AutodeskViewer from '@/components/viewers/AutodeskViewer';
import MarkdownViewer from '@/components/viewers/MarkdownViewer';
import PsdViewer from '@/components/viewers/PsdViewer';
import MSOfficeViewer from '@/components/viewers/MSOfficeViewer';
import AnkiViewer from '@/components/viewers/AnkiViewer';
import SqlViewer from '@/components/viewers/SqlViewer';
import JupyterViewer from '@/components/viewers/JupyterViewer';
import LatexViewer from '@/components/viewers/LatexViewer';
import MusicXmlViewer from '@/components/viewers/MusicXmlViewer';
import type { File } from '@server/routes/comparisons';


export const textExtensions = ['txt', 'md', 'json', 'yml', 'yaml', 'gitignore', 'dockerignore', 'npmignore', 'tex', 'bib', 'cls', 'bbl', 'bst'];
export const codeExtensions = ['js', 'jsx', 'ejs', 'ts', 'tsx', 'css', 'sass', 'scss', 'py', 'java', 'kt', 'kts', 'go', 'hs', 'php', 'rb', 'lua', 'elm', 'swift', 'xml', 'sql', 'sh', 'bash', 'c', 'cpp', 'cs', 'qs', 'cmake', 'dart', 'dockerfile'];
export const imageExtensions = ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg', 'ico', 'avif'];
export const tiffExtensions = ['tiff', 'tif'];
export const videoExtensions = ['mp4', 'm4v', 'mkv', 'webm', 'mov', 'avi', 'wmv'];
export const audioExtensions = ['mp3', 'wav', 'ogg', 'aac', 'm4a'];
export const musicXmlExtensions = ['musicxml', 'mxml', 'mxl'];
export const officeExtensions = ['ppt', 'pptx', 'doc', 'docx', 'xls', 'xlsx', 'xlsm'];
export const midiExtensions = ['mid', 'midi'];
export const modelExtensions = ['obj', 'stl', 'gltf', 'glb', 'mtl'];
export const cadExtensions = ['dwg', 'dxf', 'dwf', 'dwfx', 'dwt', 'skp', 'stp', 'step', 'ipt', '3dm', '3ds', 'fbx', 'rvt', 'ifc', 'catpart', 'catproduct', 'cgr', 'dae', 'dgn', 'dlv3', 'f3d', 'gbxml', 'iam', 'idw'];

/**
 * Determines the appropriate viewer component for a given file based on
 * its name, MIME type, or other characteristics.
 * 
 * @param file - The file object to determine viewer for
 * @returns An object of { component, props } for the appropriate viewer
 */
export function getViewerForFile(file: File) {
  const fileName = file.name?.toLowerCase() || '';
  const fileExtension = fileName.split('.').pop() || '';

  if (fileExtension === 'md') return MarkdownViewer;
  if (fileExtension === 'pdf') return PdfViewer;
  if (fileExtension === 'csv') return SpreadsheetViewer;
  if (fileExtension === 'psd') return PsdViewer;
  if (fileExtension === 'tex') return LatexViewer;

  // HTML files
  if (
    fileExtension === 'html'
    || fileExtension === 'htm'
  ) {
    return HtmlViewer;
  }

  // SQL files
  if (['sqlite', 'db'].includes(fileExtension)) {
    return SqlViewer;
  }

  if (fileExtension === 'apkg') return AnkiViewer;
  if (fileExtension === 'ipynb') return JupyterViewer;

  if (modelExtensions.includes(fileExtension)) return ModelViewer;
  if (cadExtensions.includes(fileExtension)) return AutodeskViewer;
  if (tiffExtensions.includes(fileExtension)) return TiffViewer;
  if (imageExtensions.includes(fileExtension)) return ImageViewer;
  if (videoExtensions.includes(fileExtension)) return VideoViewer;
  if (midiExtensions.includes(fileExtension)) return MidiViewer;
  if (audioExtensions.includes(fileExtension)) return AudioViewer;
  if (musicXmlExtensions.includes(fileExtension)) return MusicXmlViewer;
  if (officeExtensions.includes(fileExtension)) return MSOfficeViewer;

  // Text / code files
  if (
    textExtensions.includes(fileExtension)
    || codeExtensions.includes(fileExtension)
  ) {
    return TextViewer;
  }

  // Default to fallback viewer for unknown files
  return FallbackViewer;
}
