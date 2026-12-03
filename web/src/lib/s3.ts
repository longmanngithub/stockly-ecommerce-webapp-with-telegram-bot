import { promises as fs } from "node:fs";
import path from "node:path";
import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

const LOCAL_UPLOAD_ROOT = "/tmp/stockly-uploads";
let bucketEnsured = false;

function createS3Client(): { client: S3Client; bucket: string } | null {
  const endpoint = (process.env.S3_ENDPOINT || "").trim();
  const bucket = (process.env.S3_BUCKET || "").trim();
  const accessKeyId = (process.env.S3_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.S3_SECRET_ACCESS_KEY || "").trim();
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }
  const client = new S3Client({
    region: process.env.S3_REGION || "us-east-1",
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  });
  return { client, bucket };
}

async function ensureBucket(client: S3Client, bucket: string): Promise<void> {
  if (bucketEnsured) return;
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    bucketEnsured = true;
  } catch {
    await client.send(new CreateBucketCommand({ Bucket: bucket })).catch(() => {});
    bucketEnsured = true;
  }
}

export async function uploadObject(
  key: string,
  buffer: Buffer,
  contentType: string
): Promise<{ storage: "s3" | "local"; key: string; url: string }> {
  const s3 = createS3Client();
  if (s3) {
    try {
      await ensureBucket(s3.client, s3.bucket);
      await s3.client.send(
        new PutObjectCommand({
          Bucket: s3.bucket,
          Key: key,
          Body: buffer,
          ContentType: contentType,
          CacheControl: "public, max-age=31536000, immutable",
        })
      );
      return { storage: "s3", key, url: `/api/uploads/${key}` };
    } catch {
      // Fallback safely to local disk if S3 endpoint is temporarily unreachable
    }
  }

  const dest = path.resolve(LOCAL_UPLOAD_ROOT, key);
  if (!dest.startsWith(LOCAL_UPLOAD_ROOT + path.sep)) {
    throw new Error("Invalid upload destination");
  }
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, buffer);
  await fs.writeFile(`${dest}.meta`, contentType, "utf8");
  return { storage: "local", key, url: `/api/uploads/${key}` };
}

export async function readUploadedObject(
  key: string
): Promise<{ body: Uint8Array; contentType: string } | null> {
  const cleanKey = key.replace(/^\/+/, "");
  if (!cleanKey || cleanKey.includes("..")) {
    return null;
  }

  const s3 = createS3Client();
  if (s3) {
    try {
      const out = await s3.client.send(
        new GetObjectCommand({ Bucket: s3.bucket, Key: cleanKey })
      );
      if (out.Body) {
        const bytes = await out.Body.transformToByteArray();
        return {
          body: bytes,
          contentType: out.ContentType || "application/octet-stream",
        };
      }
    } catch {
      // Check local fallback below
    }
  }

  const localPath = path.resolve(LOCAL_UPLOAD_ROOT, cleanKey);
  if (!localPath.startsWith(LOCAL_UPLOAD_ROOT + path.sep)) {
    return null;
  }
  try {
    const body = await fs.readFile(localPath);
    let contentType = "image/png";
    try {
      contentType = (await fs.readFile(`${localPath}.meta`, "utf8")).trim();
    } catch {
      // default image/png
    }
    return { body, contentType };
  } catch {
    return null;
  }
}
