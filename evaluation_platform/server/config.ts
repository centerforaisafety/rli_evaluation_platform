import path from 'node:path';

const dataDir = process.env.DATA_DIR ?? path.join(process.cwd(), 'data');

// Allow configuration through environment variables
const port = process.env.PORT ?? 5001;

const config = {
  // Storage mode: 'local' or 's3'
  storageMode: process.env.STORAGE_MODE ?? 's3',

  // Data storage paths (for local mode)
  // BENCHMARK_DIR is the preferred name for where evaluation datasets are stored
  // TASKS_DIR is kept for backwards compatibility
  tasksDir: process.env.BENCHMARK_DIR ?? process.env.TASKS_DIR ?? path.join(process.cwd(), 'benchmarks'),
  dataDir,
  comparisonsDir: path.join(dataDir, 'comparisons'),
  resultsDir: path.join(dataDir, 'results'),

  // S3 settings
  s3: {
    bucketName: process.env.S3_BUCKET_NAME ?? 'your-bucket-name-here',
    region: process.env.S3_REGION ?? 'your-aws-region-name-here',
    tasksPrefix: process.env.S3_TASKS_PREFIX ?? 'projects/'
  },

  comparisonsCSVPath: process.env.COMPARISONS_CSV_PATH,

  // Server settings
  port,

  // Base URL for absolute paths (needed for iframe srcdoc base href)
  // In production (Fly.io), use the app's public URL
  // In local development, use localhost
  baseUrl: process.env.BASE_URL ?? (
    process.env.FLY_APP_NAME
      ? `https://${process.env.FLY_APP_NAME}.fly.dev`
      : `http://localhost:${port}`
  ),

  // App settings
  publicPath: process.env.PUBLIC_PATH ?? path.join(process.cwd(), 'dist'),

  // Cache settings for S3 files
  cacheDir: process.env.CACHE_DIR ?? path.join(process.cwd(), '.cache'),

  // Evaluator notes configuration
  evaluatorNotesPath: process.env.EVALUATOR_NOTES_PATH ?? path.join(process.cwd(), 'public', 'evaluator-notes.csv'),

  // Lazy loading settings
  lazyLoadingEnabled: process.env.LAZY_LOADING_ENABLED !== 'false', // default true

  // Autodesk credentials
  autodesk: {
    clientId: process.env.AUTODESK_CLIENT_ID,
    clientSecret: process.env.AUTODESK_CLIENT_SECRET,
    bucket: process.env.AUTODESK_BUCKET ?? 'your-autodesk-bucket-name-here',
    callbackUrl: process.env.AUTODESK_CALLBACK_URL ?? 'http://localhost:5173'
  }
};

export default config;
