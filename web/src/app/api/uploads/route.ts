import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getServerSession } from "@/lib/session";
import { uploadObject } from "@/lib/s3";

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "unauthenticated", message: "Sign in required." }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const folderRaw = String(formData.get("folder") || "media")
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "");
    const folder = folderRaw || "media";

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "missing_file", message: "No image file provided." }, { status: 400 });
    }

    const ext = ALLOWED_TYPES[file.type];
    if (!ext) {
      return NextResponse.json(
        { error: "unsupported_media_type", message: "Allowed formats: JPEG, PNG, WebP, GIF." },
        { status: 415 }
      );
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "file_too_large", message: "Maximum upload size is 5 MB." },
        { status: 413 }
      );
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const key = `${folder}/${randomUUID()}.${ext}`;
    const stored = await uploadObject(key, buf, file.type);

    return NextResponse.json(stored, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: "upload_failed", message: err instanceof Error ? err.message : "Upload failed" },
      { status: 500 }
    );
  }
}
