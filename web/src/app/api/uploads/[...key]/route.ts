import { NextRequest, NextResponse } from "next/server";
import { readUploadedObject } from "@/lib/s3";

const SAFE_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ key: string[] }> }
) {
  const { key } = await context.params;
  const joined = (key || []).join("/");
  const obj = await readUploadedObject(joined);
  if (!obj) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const contentType = SAFE_IMAGE_TYPES.has(obj.contentType)
    ? obj.contentType
    : "application/octet-stream";

  return new NextResponse(Buffer.from(obj.body), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
