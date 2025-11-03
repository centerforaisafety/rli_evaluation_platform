import { useState, useEffect, useRef } from 'react';

// Components
import ViewerContainer from '@/components/viewers/ViewerContainer';
import DownloadButton from '@/components/DownloadButton';

// Utils
import type { DefaultViewerProps } from '@/components/viewers/FallbackViewer';
import type { ModelStatusResponse } from "@server/routes/autodesk";


export default function AutodeskViewer({ file }: DefaultViewerProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewer, setViewer] = useState<Autodesk.Viewing.GuiViewer3D | null>(null);
  const [urn, setUrn] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const statusCheckTimeout = useRef<NodeJS.Timeout>(null);

  // Load script and stylesheet for Autodesk Viewer
  useEffect(() => {
    // Load viewer script
    const script = document.createElement('script');
    script.src = 'https://developer.api.autodesk.com/modelderivative/v2/viewers/7.*/viewer3D.min.js';
    script.onload = () => {
      console.log('Autodesk Viewer script loaded');

      // Load viewer stylesheet
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.type = 'text/css';
      link.href = 'https://developer.api.autodesk.com/modelderivative/v2/viewers/7.*/style.min.css';
      link.onload = () => {
        console.log('Autodesk Viewer stylesheet loaded');
        setLoading(false);
      };
      document.head.appendChild(link);
    };
    document.body.appendChild(script);
  }, []);

  // Convert the file to an Autodesk URN
  useEffect(() => {
    async function loadUrnFromBackend() {
      const res = await fetch('/api/autodesk/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: file.name, url: file.url }),
      });
      const { urn } = await res.json();
      console.log(urn);
      setUrn(urn);
    }

    void loadUrnFromBackend();
  }, []);

  // Initialize the viewer once loading is complete
  useEffect(() => {
    if (loading || !containerRef.current || viewer) return;

    console.log('DOM ready, initializing viewer');
    void initializeViewer();
  }, [loading, containerRef.current, viewer]);

  // Start status checks when both the viewer and urn are available
  useEffect(() => {
    if (!urn || !viewer) return;
    console.log('Urn loaded, checking status');
    void checkModelStatus(urn);
  }, [urn, viewer]);

  // Stop status checks on unmount
  useEffect(() => {
    return () => {
      if (statusCheckTimeout.current) {
        clearTimeout(statusCheckTimeout.current);
      }
    };
  }, []);

  // Get access token from server
  async function getAccessToken(callback: (accessToken: string, expires: number) => void) {
    try {
      const apiUrl = '/api/autodesk/token';
      console.log('Getting access token from:', apiUrl);

      const resp = await fetch(apiUrl);
      if (!resp.ok) {
        throw new Error(await resp.text());
      }

      const { access_token, expires_in } = await resp.json();
      console.log('Got access token, expires in:', expires_in);
      callback(access_token, expires_in);
    } catch (err) {
      console.error('Could not obtain access token', err);
      setError('Authentication failed: ' + (err as Error).message);
    }
  }

  // Initialize the viewer - follows the exact pattern from the example
  async function initializeViewer() {
    try {
      const container = containerRef.current;
      console.log('Initializing viewer with container:', container);

      await new Promise<void>((resolve, reject) => {
        if (!window.Autodesk || !window.Autodesk.Viewing) {
          reject(new Error('Autodesk Viewing libraries not loaded'));
          return;
        }

        Autodesk.Viewing.Initializer({
          env: 'AutodeskProduction',
          getAccessToken
        }, () => {
          try {
            console.log('Autodesk.Viewing initialized, creating viewer');
            const config = { extensions: ['Autodesk.DocumentBrowser'] };
            const viewerInstance = new Autodesk.Viewing.GuiViewer3D(container!, config);

            const startResult = viewerInstance.start();
            if (startResult !== 0) {
              reject(new Error(`Failed to start viewer (error code: ${startResult})`));
              return;
            }

            viewerInstance.setTheme('light-theme');
            console.log('Viewer created and started successfully');
            setViewer(viewerInstance);
            resolve();
          } catch (err) {
            console.error('Error creating viewer:', err);
            reject(err);
          }
        });
      });
    } catch (err) {
      console.error('Failed to initialize viewer:', err);
      if (err instanceof Error) setError(`Failed to initialize viewer: ${err.message}`);
    }
  }

  // Load a model into the viewer - follows the exact pattern from the example
  async function loadModel(urn: string) {
    if (!viewer)
      return console.error('Cannot load model - viewer not initialized');

    try {
      console.log(`Loading model with URN: ${urn}`);

      await new Promise<void>((resolve, reject) => {
        viewer.setLightPreset(0);
        Autodesk.Viewing.Document.load(
          'urn:' + urn,
          (doc) => {
            console.log('Document loaded successfully');
            try {
              const viewables = doc.getRoot().getDefaultGeometry();
              viewer!.loadDocumentNode(doc, viewables);
              resolve();
            } catch (err) {
              reject(err);
            }
          },
          (code, message, errors) => {
            console.error(`Document load failed: ${message}`, errors);
            reject(new Error(`Failed to load document: ${message}`));
          }
        );
      });

      console.log('Model loaded successfully');
    } catch (err) {
      console.error('Error loading model:', err);
      if (err instanceof Error) setError(`Failed to load model: ${err.message}`);
    }
  }

  // Check model translation status - follows the example pattern
  async function checkModelStatus(urn: string) {
    if (statusCheckTimeout.current) {
      clearTimeout(statusCheckTimeout.current);
    }

    try {
      const res = await fetch(`/api/autodesk/models/${urn}/status`);
      const status = await res.json() as ModelStatusResponse;

      console.log(`Model status for URN ${urn}:`, status);

      switch (status.status) {
        case 'n/a':
          console.log('Model has not been translated');
          statusCheckTimeout.current = setTimeout(() => checkModelStatus(urn), 5000);
          break;

        case 'inprogress':
          console.log(`Translation in progress: ${status.progress || '0%'}`);
          statusCheckTimeout.current = setTimeout(() => checkModelStatus(urn), 5000);
          break;

        case 'success':
          console.log('Translation successful, loading model');
          await loadModel(urn);
          break;

        case 'failed':
          console.error('Translation failed:', status.messages);
          setError(`Translation failed with messages: ${status.messages?.map(s => Array.isArray(s.message) ? s.message.join(' ') : s.message).join(', ')}`);
          break;

        default:
          console.log(`Unknown status: ${status.status}`);
          statusCheckTimeout.current = setTimeout(() => checkModelStatus(urn), 5000);
          break;
      }
    } catch (err) {
      console.error('Error checking model status:', err);
    }
  }

  const viewerControls = (
    <DownloadButton
      href={file.url}
      name={file.name}
      className="cursor-pointer px-2 py-1 bg-secondary text-white rounded hover:bg-secondary-hover text-xs"
    >
      Download file
    </DownloadButton>
  );

  const errorDownloadUI = (
    <DownloadButton
      href={file.url}
      name={file.name}
      className="cursor-pointer px-3 py-1.5 bg-secondary text-white rounded hover:bg-secondary-hover text-sm"
    >
      Download file
    </DownloadButton>
  )

  return (
    <ViewerContainer
      title={file.name}
      controls={viewerControls}
      loading={loading}
      error={error}
      errorTitle="Autodesk Viewer Error"
      errorUI={errorDownloadUI}
    >
      <div
        ref={containerRef}
        className="w-full h-full"
      />
    </ViewerContainer>
  );
}
