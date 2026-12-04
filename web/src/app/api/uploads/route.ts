import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getServerSession, isStaffSessionUser } from "@/lib/session";
import { uploadObject } from "@/lib/s3";

const MAX_BYTES = 5 * 1024 * 1024;

function detectImageType(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  // GIF87a / GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return { mime: "image/gif", ext: "gif" };
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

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

    if (!isStaffSessionUser(session.user) && folder !== "avatars") {
      return NextResponse.json(
        { error: "forbidden", message: "Customers may only upload profile avatars." },
        { status: 403 }
      );
    }

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "missing_file", message: "No image file provided." }, { status: 400 });
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "file_too_large", message: "Maximum upload size is 5 MB." },
        { status: 413 }
      );
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const detected = detectImageType(buf);
    if (!detected) {
      return NextResponse.json(
        {
          error: "unsupported_media_type",
          message: "Invalid or unsupported binary image signature. Allowed formats: JPEG, PNG, WebP, GIF.",
        },
        { status: 415 }
      );
    }

    const key = `${folder}/${randomUUID()}.${detected.ext}`;
    const stored = await uploadObject(key, buf, detected.mime);

    return NextResponse.json(stored, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: "upload_failed", message: err instanceof Error ? err.message : "Upload failed" },
      { status: 500 }
    );
  }
}
