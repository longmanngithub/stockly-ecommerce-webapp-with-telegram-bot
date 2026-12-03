import { NextRequest, NextResponse } from "next/server";
import { readUploadedObject } from "@/lib/s3";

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

  return new NextResponse(Buffer.from(obj.body), {
    status: 200,
    headers: {
      "Content-Type": obj.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
