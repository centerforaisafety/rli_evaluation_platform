import { Router } from 'express';
import { AuthenticationClient, Scopes } from '@aps_sdk/authentication';
import { OssClient, PolicyKey, Region } from '@aps_sdk/oss';
import { Messages as ApsMessage, ModelDerivativeClient, OutputType, View } from '@aps_sdk/model-derivative';
import { streamFileFromS3, streamToBuffer } from "../utils/s3";
import config from '../config';
import * as fs from 'fs';
import * as path from 'path';


const router = Router();

// Initialize Autodesk clients
const authenticationClient = new AuthenticationClient();
const ossClient = new OssClient();
const modelDerivativeClient = new ModelDerivativeClient();

// Helper functions
async function getInternalToken() {
  try {
    const credentials = await authenticationClient.getTwoLeggedToken(
      config.autodesk.clientId!,
      config.autodesk.clientSecret!,
      [
        Scopes.DataRead,
        Scopes.DataCreate,
        Scopes.DataWrite,
        Scopes.BucketCreate,
        Scopes.BucketRead
      ]
    );
    return credentials.access_token;
  } catch (error) {
    console.error('Error getting internal token:', error);
    throw error;
  }
}

async function ensureBucketExists(bucketKey: string) {
  const accessToken = await getInternalToken();
  try {
    await ossClient.getBucketDetails(bucketKey, { accessToken });
    console.log(`Bucket ${bucketKey} already exists`);
  } catch (err: any) {
    if (err.axiosError?.response?.status === 404) {
      console.log(`Creating bucket ${bucketKey}...`);
      await ossClient.createBucket(
        Region.Us,
        { bucketKey, policyKey: PolicyKey.Persistent },
        { accessToken }
      );
      console.log(`Bucket ${bucketKey} created`);
    } else {
      throw err;
    }
  }
}

// Convert object ID to URN
function urnify(id: string) {
  return Buffer.from(id).toString('base64').replace(/=/g, '');
}

// Get public access token for Viewer
router.get('/token', async (req, res) => {
  try {
    // Get credentials from config
    const clientId = config.autodesk.clientId;
    const clientSecret = config.autodesk.clientSecret;

    if (!clientId || !clientSecret) {
      return void res.status(500).json({
        error: 'Autodesk API credentials not configured',
        message: 'Please check your .env file for AUTODESK_CLIENT_ID and AUTODESK_CLIENT_SECRET'
      });
    }

    console.log('Getting Autodesk token with client ID:', clientId);

    // Get a token for the Viewer (public)
    const credentials = await authenticationClient.getTwoLeggedToken(
      clientId,
      clientSecret,
      [Scopes.ViewablesRead]
    );

    console.log('Successfully obtained Autodesk token');
    res.json(credentials);
  } catch (error: any) {
    console.error('Error getting Autodesk token:', error.response?.data || error.message);
    res.status(500).json({
      error: 'Failed to get Autodesk token',
      details: error.response?.data || error.message
    });
  }
});

export type ModelStatusResponse = {
  status: string,
  progress?: string,
  messages?: ApsMessage[]
}

// Get model status - mirror the example implementation
router.get('/models/:urn/status', async (req, res) => {
  const { urn } = req.params;

  try {
    const manifest = await getManifest(urn);
    if (!manifest)
      return void res.json({ status: 'n/a' } satisfies ModelStatusResponse);

    // Extract messages from derivatives
    let messages: ApsMessage[] = [];
    if (manifest.derivatives) {
      for (const derivative of manifest.derivatives) {
        messages = messages.concat(derivative.messages || []);
        if (derivative.children) {
          for (const child of derivative.children) {
            messages = messages.concat(child.messages || []);
          }
        }
      }
    }

    res.json({
      status: manifest.status,
      progress: manifest.progress,
      messages
    } satisfies ModelStatusResponse);

  } catch (err) {
    console.error('Error getting manifest:', err);
    res.json({ status: 'n/a' } satisfies ModelStatusResponse);
  }
});

// Helper function to get manifest
async function getManifest(urn: string) {
  try {
    const accessToken = await getInternalToken();
    return await modelDerivativeClient.getManifest(urn, { accessToken });
  } catch (err: any) {
    if (err.axiosError?.response?.status === 404) {
      return null;
    } else {
      throw err;
    }
  }
}

// Callback route for translation notifications
router.post('/callback', async (req, res) => {
  try {
    console.log('Received callback from Autodesk:', req.body);

    // Acknowledge receipt
    res.status(202).end();
  } catch (error) {
    console.error('Error processing callback:', error);
    res.status(500).json({
      error: 'Failed to process callback',
      details: (error as Error).message
    });
  }
});

// Upload a model by url
router.post('/models', async (req, res) => {
  try {
    const { name, url } = req.body;
    if (!name || !url) {
      return void res.status(400).json({ error: 'Missing required fields.' });
    }

    const objectKey = url.slice(7); // Remove '/tasks/' prefix

    await ensureBucketExists(config.autodesk.bucket);

    const token = await getInternalToken();

    // If the object already exists, use it
    try {
      const details = await ossClient.getObjectDetails(config.autodesk.bucket, objectKey, {
        accessToken: token
      });
      return void res.json({ urn: urnify(details.objectId!) });
    } catch {
      // Object doesn't exist, need to upload it
    }

    // Otherwise, get the file contents as a buffer, pulling from either S3 or the local filesystem.
    let buffer: Buffer;
    if (config.storageMode === 's3') {
      // `/tasks/AB12/file.txt` -> `{tasks prefix/}AB12/file.txt`
      const stream = await streamFileFromS3(`${config.s3.tasksPrefix}${url.slice(7)}`);
      buffer = await streamToBuffer(stream);
    } else {
      // Local mode: read from filesystem
      const filePath = path.join(config.tasksDir, url.slice(7));
      console.log(`Reading local file: ${filePath}`);
      buffer = await fs.promises.readFile(filePath);
    }

    // Upload file to OSS
    console.log(`Uploading ${objectKey} to Autodesk...`);
    const obj = await ossClient.uploadObject(config.autodesk.bucket, objectKey, buffer, {
      accessToken: token
    });

    const urn = urnify(obj.objectId!);

    // Start translation
    console.log(`Starting translation for ${objectKey}...`);

    // Create job to translate the file to SVF2 for web renderer
    await modelDerivativeClient.startJob({
      input: { urn },
      output: {
        formats: [{
          views: [View._2d, View._3d],
          type: OutputType.Svf2
        }]
      }
    }, {
      accessToken: token
    });

    res.json({ urn });
  } catch (error) {
    console.error('Error uploading model:', error);
    res.status(500).json({
      error: 'Failed to upload model',
      details: (error as Error).message
    });
  }
});

export default router;
