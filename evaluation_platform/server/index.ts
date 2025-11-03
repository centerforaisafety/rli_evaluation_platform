require('dotenv').config();
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';

// Plugins
import cors from 'cors';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import bodyParser from 'body-parser';

// Routers
import evalResultsRouter from './routes/evalResults';
import settingsRouter from './routes/settings';
import authRouter from './routes/auth';
import comparisonsRouterLocal from './routes/comparisons';
import comparisonsRouterS3 from './routes/comparisonsS3';
import comparisonsRouterCSV from './routes/comparisonsCSV';
import s3FilesRouter from './routes/s3Files';
import autodeskRouter from './routes/autodesk';
import viewersRouter from './routes/viewers';

// Utils
import { checkAuth } from './middleware/auth';
import config from './config';


const app = express();

// Create data directories if they don't exist
if (!fs.existsSync(config.dataDir)) {
  fs.mkdirSync(config.dataDir, { recursive: true });
  console.log(`Created data directory: ${config.dataDir}`);
}
if (!fs.existsSync(config.comparisonsDir)) {
  fs.mkdirSync(config.comparisonsDir, { recursive: true });
  console.log(`Created comparisons directory: ${config.comparisonsDir}`);
}
if (!fs.existsSync(config.resultsDir)) {
  fs.mkdirSync(config.resultsDir, { recursive: true });
  console.log(`Created results directory: ${config.resultsDir}`);
}

// Ensure tasks directory exists
if (!fs.existsSync(config.tasksDir)) {
  console.warn(`Tasks directory not found: ${config.tasksDir}`);
  console.warn('Please ensure this directory exists and contains task data');
}

// Middleware
app.use(cors({
  origin: true, // Allow all origins, or specify your domains
  credentials: true, // Allow cookies to be sent with requests
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(morgan('dev'));
app.use(cookieParser());
app.use(bodyParser.json());

// Handle Brotli files IMMEDIATELY after basic middleware (must be before static middleware)
if (config.storageMode === 'local') {
  app.get(/\/tasks\/.*\.br$/, (req: any, res: any) => {
    const filePath = path.join(config.tasksDir, req.path.replace('/tasks/', ''));
    console.log(`Brotli handler for: ${filePath}`);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).send('File not found');
    }
    
    // Set CORS headers
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET');
    res.header('Access-Control-Allow-Headers', 'Content-Type');
    
    // Set Brotli headers
    res.setHeader('Content-Encoding', 'br');
    
    // Set appropriate content type based on the original file
    if (req.path.includes('.js.br')) {
      res.setHeader('Content-Type', 'application/javascript');
    } else if (req.path.includes('.wasm.br')) {
      res.setHeader('Content-Type', 'application/wasm');
    } else if (req.path.includes('.data.br')) {
      res.setHeader('Content-Type', 'application/octet-stream');
    }
    
    // Send the file
    res.sendFile(filePath);
  });
}

app.use(express.static(config.publicPath));

const comparisonsRouter = config.comparisonsCSVPath
  ? comparisonsRouterCSV : config.storageMode === 's3'
  ? comparisonsRouterS3
  : comparisonsRouterLocal

const generatorRouter = config.storageMode === 's3'
  ? require('./routes/generatorS3')
  : require('./routes/generator');

// Health check endpoint (no auth required)
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Use auth routes (no auth required for these)
app.use('/api/auth', authRouter);

// Apply auth middleware to protected routes
app.use(checkAuth);

// Use routes
app.use('/api/comparisons', comparisonsRouter);
app.use('/api/eval-results', evalResultsRouter);
app.use('/api/generator', generatorRouter);
app.use('/api/settings', settingsRouter); // TODO: is this used?
app.use('/api/autodesk', autodeskRouter);
app.use('/api/viewers', viewersRouter);

// Add config endpoint to get configured paths
app.get('/api/config', (req, res) => {
  res.json({
    tasksDir: config.tasksDir,
    dataDir: config.dataDir,
    storageMode: config.storageMode
  });
});

// Serve task files based on storage mode
if (config.storageMode === 's3') {
  // Use S3 router for serving files
  app.use('/tasks', s3FilesRouter);
} else {
  // Use static file serving for other files
  app.use('/tasks', (req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET');
    res.header('Access-Control-Allow-Headers', 'Content-Type');
    next();
  }, express.static(config.tasksDir));
}

// Catch-all handler for SPA
app.get('*', (req, res) => {
  res.sendFile(path.join(config.publicPath, 'index.html'));
});

// Start server
app.listen(config.port, () => {
  console.log(`Server running on port ${config.port}`);
  console.log(`Storage mode: ${config.storageMode}`);
  if (config.storageMode === 's3') {
    console.log(`S3 bucket: ${config.s3.bucketName}`);
    console.log(`S3 region: ${config.s3.region}`);
    console.log(`S3 tasks prefix: ${config.s3.tasksPrefix}`);
  } else {
    console.log(`Benchmark directory: ${config.tasksDir}`);
  }
  console.log(`Data directory: ${config.dataDir}`);
  if (config.comparisonsCSVPath) {
    console.log(`Using comparisons from CSV: ${config.comparisonsCSVPath}`);
  }
});
