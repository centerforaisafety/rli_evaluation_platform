import { useState, useEffect, useRef, useMemo } from 'react';

// Components
import ViewerContainer from './ViewerContainer';
import SyntaxHighlighter from '@/components/SyntaxHighlighter';

// Utils
import type { DefaultViewerProps } from '@/components/viewers/FallbackViewer';
import { useTextFileContent } from '@/hooks/useFileContent';


/**
 * Parse CSV text into rows and columns
 * Handles BOM, quoted values, and various delimiters
 */
function parseCSV(text: string) {
  console.log('[parseCSV] Starting to parse CSV text');
  
  if (!text) {
    console.error('[parseCSV] No text provided');
    return { headers: [], rows: [] };
  }
  
  // Handle BOM character at the start of the file
  const cleanText = text.replace(/^\ufeff/, '');
  
  // Try to auto-detect the delimiter (comma, semicolon, tab)
  let delimiter = ','; // Default to comma
  const firstLine = cleanText.split(/\r?\n/)[0] || '';
  
  if (firstLine) {
    const commaCount = (firstLine.match(/,/g) || []).length;
    const semicolonCount = (firstLine.match(/;/g) || []).length;
    const tabCount = (firstLine.match(/\t/g) || []).length;
    
    console.log(`[parseCSV] Delimiter counts - commas: ${commaCount}, semicolons: ${semicolonCount}, tabs: ${tabCount}`);
    
    // Choose the most frequent delimiter
    if (semicolonCount > commaCount && semicolonCount > tabCount) {
      delimiter = ';';
    } else if (tabCount > commaCount && tabCount > semicolonCount) {
      delimiter = '\t';
    }
  }
  
  console.log(`[parseCSV] Using delimiter: "${delimiter === '\t' ? 'tab' : delimiter}"`);
  
  // Split into lines and filter out empty lines
  // Support different line endings (CRLF, LF, CR)
  const lines = cleanText.split(/\r\n|\n|\r/).filter(line => line.trim() !== '');
  
  console.log(`[parseCSV] Found ${lines.length} non-empty lines`);
  
  if (lines.length === 0) {
    console.warn('[parseCSV] CSV file appears to be empty');
    return { headers: [], rows: [] };
  }
  
  // Helper function to parse a CSV line correctly
  // This handles quoted values with delimiters inside them
  const parseLine = (line: string) => {
    const result = [];
    let cell = '';
    let inQuotes = false;
    let quoteChar = '"'; // Default quote character
    let quoteStart = -1;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      const nextChar = line[i + 1] || '';

      // Handle quotes (both single and double)
      if ((char === '"' || char === "'")) {
        if (!inQuotes) {
          // Starting a quoted section
          inQuotes = true;
          quoteChar = char;
          quoteStart = i;
          continue;
        } else if (char === quoteChar) {
          if (nextChar === quoteChar) {
            // Escaped quote inside quotes ("" or '')
            cell += char;
            i++; // Skip the next quote character
            continue;
          } else {
            // End of quoted section
            inQuotes = false;
            continue;
          }
        } else {
          // Different quote type inside quotes, treat as normal character
          cell += char;
          continue;
        }
      }

      // Handle delimiters
      if (char === delimiter && !inQuotes) {
        // End of cell
        result.push(cell.trim());
        cell = '';
        continue;
      }

      // If we made it to the end of the row without another quote, rewind back and parse without quotes
      if (!nextChar && inQuotes) {
        cell = quoteChar;
        i = quoteStart;
        inQuotes = false;
        continue;
      }

      // Add character to current cell
      cell += char;
    }

    // Add the last cell
    result.push(cell.trim());

    return result;
  };

  try {
    // Parse headers (first line)
    const headers = parseLine(lines[0]);
    console.log('[parseCSV] Headers parsed:', headers);

    if (headers.length === 0 || (headers.length === 1 && headers[0] === '')) {
      console.error('[parseCSV] No valid headers found');
      return { headers: ['Column 1'], rows: [] };
    }

    // Parse data rows
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() !== '') {
        try {
          const row = parseLine(lines[i]);
          rows.push(row);
        } catch (rowError) {
          console.error(`[parseCSV] Error parsing row ${i}:`, rowError);
        }
      }
    }

    console.log('[parseCSV] Parsing complete:', { 
      headerCount: headers.length, 
      rowCount: rows.length,
      firstRowCells: rows.length > 0 ? rows[0].length : 0
    });

    return { headers, rows };
  } catch (error) {
    console.error('[parseCSV] Error during parsing:', error);
    throw new Error(`CSV parsing failed: ${error instanceof Error ? error.message : 'unknown error'}`);
  }
}

/**
 * Spreadsheet Viewer Component
 * 
 * A refactored spreadsheet viewer that uses custom hooks for file loading
 * and scroll position tracking.
 */
export default function SpreadsheetViewer({ file, viewerId }: DefaultViewerProps) {
  const [showSource, setShowSource] = useState(false);

  // Custom hooks
  const { content, loading, error } = useTextFileContent(file);
  const spreadsheetData = useMemo(() => {
    if (!content) return null;
    return parseCSV(content);
  }, [content]);

  const viewerControls = (
    <>
      <button
        onClick={() => setShowSource(!showSource)}
        className="cursor-pointer px-2 py-1 bg-theme text-white rounded hover:bg-theme-hover text-xs"
      >
        {showSource ? "Show Rendered" : "Show Source"}
      </button>
    </>
  );

  return (
    <ViewerContainer
      title={file?.name}
      loading={loading}
      error={error}
      errorTitle="Spreadsheet Viewer Error"
      controls={viewerControls}
    >
      {(content && showSource) ? (
        <SyntaxHighlighter
          style={{ height: '100%', width: '100%', fontSize: 'var(--text-sm)', lineHeight: 'var(--tw-leading, var(--text-sm--line-height))' }}
          language="csv"
        >
          {content}
        </SyntaxHighlighter>
      ) : spreadsheetData && (
        <div className="bg-zinc-100 overflow-auto w-full h-full border border-gray-200 rounded">
          {spreadsheetData.headers && spreadsheetData.headers.length > 0 && (
            <div className="w-max">
              {/* Header */}
              <div className="sticky top-0 z-10 bg-gray-50 shadow flex border-b border-black/20 divide-x divide-black/20">
                {spreadsheetData.headers.map((header, idx) => (
                  <div
                    key={`header-${idx}`}
                    className="flex-none w-40 px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                  >
                    {header || `Column ${idx + 1}`}
                  </div>
                ))}
              </div>

              {/* Body */}
              <div>
                {spreadsheetData.rows && spreadsheetData.rows.length > 0 ? (
                  spreadsheetData.rows.map((row, rowIdx) => (
                    <div
                      key={`row-${rowIdx}`}
                      className="flex hover:bg-gray-50 border-b border-black/20 divide-x divide-black/20"
                    >
                      {row && row.map((cell, cellIdx) => {
                        // Ensure we don't exceed header count
                        if (cellIdx >= (spreadsheetData.headers?.length || 0)) return null;

                        return (
                          <div
                            key={`cell-${rowIdx}-${cellIdx}`}
                            className="bg-white flex-none w-40 px-5 py-3 text-sm text-gray-500 overflow-hidden text-ellipsis whitespace-nowrap"
                            title={cell?.toString() || ''}
                          >
                            {cell?.toString() || ''}
                          </div>
                        );
                      })}
                    </div>
                  ))
                ) : (
                  <div className="py-8 text-center text-gray-500">
                    No data rows available in this spreadsheet.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Empty state - No data at all */}
          {(!spreadsheetData.headers || spreadsheetData.headers.length === 0) &&
           (!spreadsheetData.rows || spreadsheetData.rows.length === 0) && (
            <div className="py-8 text-center text-gray-500">
              No data available in this spreadsheet.
            </div>
          )}
        </div>
      )}
    </ViewerContainer>
  );
}
