import type { Readable } from "node:stream";
import {
  _Object,
  GetObjectCommand,
  ListObjectsV2Command,
  ListObjectsV2CommandOutput,
  S3Client
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import mime from 'mime-types';
import config from '../config';


const s3Client = new S3Client({
  region: process.env.S3_REGION ?? config.s3.region,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!
  }
});

const BUCKET_NAME = process.env.S3_BUCKET_NAME ?? config.s3.bucketName;

export async function streamToBuffer(stream: Readable) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function streamToString(stream: Readable) {
  const buffer = await streamToBuffer(stream);
  return buffer.toString('utf8');
}

// List all tasks in the S3 bucket
export async function listTasks() {
  try {
    const response = await s3Client.send(new ListObjectsV2Command({
      Bucket: BUCKET_NAME,
      Delimiter: '/',
      Prefix: config.s3.tasksPrefix
    }));

    if (!response.CommonPrefixes) {
      return [];
    }

    // Extract task directory names (all directories under tasks/)
    const tasks = response.CommonPrefixes
      .map((prefix) => prefix.Prefix?.split('/').filter(p => p).at(-1))
      .filter(task => task && task.length > 0); // Just filter out empty strings
    
    return tasks;
  } catch (error) {
    console.error('Error listing tasks from S3:', error);
    throw error;
  }
}

// List contents of a specific directory in S3
export async function listDirectoryContents(prefix: string) {
  try {
    const command = new ListObjectsV2Command({
      Bucket: BUCKET_NAME,
      Prefix: prefix.endsWith('/') ? prefix : prefix + '/',
      Delimiter: '/'
    });

    const response = await s3Client.send(command);

    const folders = (response.CommonPrefixes || []).map((p) => ({
      name: p.Prefix!.split('/').filter(p => p).pop(),
      type: 'folder'
    }));

    const files = (response.Contents || [])
      .filter((content) => content.Key && !content.Key.endsWith('/'))
      .map((content) => ({
        name: content.Key!.split('/').pop(),
        type: 'file',
        size: content.Size,
        lastModified: content.LastModified
      }));

    return [...folders, ...files];
  } catch (error) {
    console.error('Error listing directory contents from S3:', error);
    throw error;
  }
}

// Get file content from S3
export async function streamFileFromS3(key: string) {
  try {
    const response = await s3Client.send(new GetObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key
    }));

    return response.Body as Readable;
  } catch (error) {
    console.error('Error getting file from S3:', error);
    throw error;
  }
}

// Get all files recursively from a directory
export async function getAllKeysForPrefix(prefix: string) {
  const files: _Object[] = [];
  let token = undefined;

  while (true) {
    const res: ListObjectsV2CommandOutput = await s3Client.send(new ListObjectsV2Command({
      Bucket: BUCKET_NAME,
      Prefix: prefix,
      MaxKeys: 1000,
      ContinuationToken: token
    }));

    if (!res.Contents) return files;
    files.push(...res.Contents);

    if (!res.IsTruncated) return files;
    token = res.NextContinuationToken;
  }
}

export async function generatePresignedUrlForKey(key: string) {
  const command = new GetObjectCommand({
    Bucket: BUCKET_NAME,
    Key: key,

    // Override the default content type of `binary/octet-stream` to its actual media type
    // to prevent browser ORB blocking
    ResponseContentType: mime.lookup(key) || 'application/octet-stream'
  });

  // https://docs.aws.amazon.com/AmazonS3/latest/API/s3_example_s3_Scenario_PresignedUrl_section.html
  return getSignedUrl(s3Client, command, { expiresIn: 3600 });
}
