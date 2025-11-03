import { useRef, useEffect, useState, Suspense } from 'react';
import { Canvas, useLoader } from '@react-three/fiber';
import { OrbitControls, useGLTF, Stage } from '@react-three/drei';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader';

// Components
import ViewerContainer from './ViewerContainer';
import ErrorBoundary from '../ErrorBoundary';

// Utils
import type { DefaultViewerProps } from "@/components/viewers/FallbackViewer";
import useFullscreen from '@/hooks/useFullscreen';

// Simple MTL existence check
function useMTLExists(objUrl: string) {
  const [mtlExists, setMtlExists] = useState<boolean | null>(null);
  useEffect(() => {
    fetch(objUrl.replace('.obj', '.mtl'), { method: 'HEAD' })
      .then(res => setMtlExists(res.ok))
      .catch(() => setMtlExists(false));
  }, [objUrl]);
  return mtlExists;
}

/**
 * Model Viewer Component
 * 
 * A viewer for 3D model files (OBJ (+ mtl), STL, GLTF, GLB).
 * For a real implementation, we would use Three.js with appropriate loaders.
 */

function GltfModel(props: { url: string }) {
  const { scene } = useGLTF(props.url);
  return <primitive object={scene} />;
}

function ObjModel(props: { url: string }) {
  const mtlExists = useMTLExists(props.url);
  
  if (mtlExists === null) return null; // Still checking
  
  if (mtlExists) {
    // Load with MTL
    const mtlUrl = props.url.replace('.obj', '.mtl');
    const materials = useLoader(MTLLoader, mtlUrl);
    
    Object.values(materials.materialsInfo).forEach((info: any) => {
      Object.keys(info).forEach(key => {
        if (key.startsWith('map_') && typeof info[key] === 'string') {
          info[key] = info[key].split(/[\\\/]/).pop(); //the regex after .split looks for the filename after forward slashes or back slashes
        }
      });
    });
    
    materials.preload();
    const obj = useLoader(OBJLoader, props.url, (loader) => {
      loader.setMaterials(materials);
    });
    
    return <primitive object={obj} scale={[0.01, 0.01, 0.01]} position={[0, 0, 0]} />;
  }
  
  // Load OBJ only
  const obj = useLoader(OBJLoader, props.url);
  return <primitive object={obj} scale={[0.01, 0.01, 0.01]} position={[0, 0, 0]} />;
}

function StlModel(props: { url: string })  {
  const geometry = useLoader(STLLoader, props.url);
  return (
    <mesh>
      <primitive object={geometry} attach="geometry" />
      <meshStandardMaterial color="#8352FF" />
    </mesh>
  );
}

export default function ModelViewer({ file }: DefaultViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { isFullscreen, toggleFullscreen } = useFullscreen({ element: () => containerRef.current });

  // simulate initial load delay
  useEffect(() => {
    setIsLoading(true);
    const t = setTimeout(() => setIsLoading(false), 500);
    return () => clearTimeout(t);
  }, [file.url]);

  const handleError = (e: Error) => {
    console.error('Error loading 3D model:', e);
    setError(`Failed to load ${file.name}: ${e.message || 'Unknown error'}`);
    setIsLoading(false);
  };

  const fileExtension = file.name.split('.').pop()?.toLowerCase();

  const ModelComponent = () => {
    try {
      switch (fileExtension) {
        case 'obj':
          return <ObjModel url={file.url} />;
        case 'stl':
          return <StlModel url={file.url} />;
        case 'gltf':
        case 'glb':
          return <GltfModel url={file.url} />;
        default:
          throw new Error(`Unsupported model format: ${fileExtension}`);
      }
    } catch (e) {
      if (e instanceof Error) handleError(e);
      return null;
    }
  };

  const viewerControls = (
    <button
      onClick={toggleFullscreen}
      className="cursor-pointer px-2 py-1 bg-theme text-white rounded hover:bg-theme-hover text-xs"
    >
      {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
    </button>
  );

  // Handle MTL files separately without Canvas
  if (fileExtension === 'mtl') {
    return (
      <ViewerContainer
        title={file.name}
        loading={false}
        error={null}
        controls={null}
        contentRef={containerRef}
        errorTitle="3D Model Viewer Error"
        style={{ height: isFullscreen ? '100vh' : '100%' }}
      >
        <div className="flex items-center justify-center h-full">
          <div className="text-center p-8 bg-gray-100 rounded-lg">
            <p className="text-lg text-gray-700">
              This is a material file for obj files. Please view the file with the same name but ending with .obj.
            </p>
          </div>
        </div>
      </ViewerContainer>
    );
  }

  return (
    <ViewerContainer
      title={file.name}
      loading={isLoading}
      error={error}
      controls={viewerControls}
      contentRef={containerRef}
      errorTitle="3D Model Viewer Error"
      style={{ height: isFullscreen ? '100vh' : '100%' }}
    >
      <Canvas camera={{ position: [0, 0, 5], fov: fileExtension === 'obj' ? 75 : 50 }}>
        <Suspense fallback={null}>
          <Stage environment="city" intensity={0.5}>
            <ErrorBoundary onError={handleError}>
              <ModelComponent />
            </ErrorBoundary>
          </Stage>
          <OrbitControls autoRotate />
        </Suspense>
        <ambientLight intensity={0.5} />
        <directionalLight position={[10, 10, 5]} intensity={1} />
      </Canvas>
    </ViewerContainer>
  );
}
