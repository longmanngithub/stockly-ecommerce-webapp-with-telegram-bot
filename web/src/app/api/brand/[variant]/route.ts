import { promises as fs } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
};

const EXT_PRIORITY = [".png", ".webp", ".jpg", ".jpeg", ".svg"];

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ variant: string }> }
) {
  const { variant } = await context.params;
  if (variant !== "light" && variant !== "dark") {
    return NextResponse.json({ error: "invalid_brand_variant" }, { status: 400 });
  }

  const brandDir = path.join(process.cwd(), "public", "brand");

  for (const ext of EXT_PRIORITY) {
    const filePath = path.join(brandDir, `logo-${variant}${ext}`);
    try {
      const buf = await fs.readFile(filePath);
      return new NextResponse(buf, {
        status: 200,
        headers: {
          "Content-Type": MIME_BY_EXT[ext] || "application/octet-stream",
          "Cache-Control": "public, max-age=60, must-revalidate",
        },
      });
    } catch {
      // Try next extension in priority order
    }
  }

  return NextResponse.json({ error: "brand_logo_not_found" }, { status: 404 });
}
