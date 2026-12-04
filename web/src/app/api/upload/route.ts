import crypto from 'crypto';
import sharp from 'sharp';
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { sniffImageMagicBytes } from '@/lib/assetResolver';
import { getUsageLimits } from '@/lib/limits';
import { checkIpRateLimit } from '@/lib/ipRateLimit';
import { captureSafeException } from '@/lib/telemetry';

const ALLOWED_KINDS = new Set(['university_logo', 'college_logo', 'figure']);

export async function POST(request: NextRequest) {
  const limits = getUsageLimits();
  const ipCheck = checkIpRateLimit(
    request,
    'upload',
    limits.ipUploadRateMax,
    limits.ipRateWindowMs
  );
  if (!ipCheck.allowed) {
    return NextResponse.json(
      {
        error: 'RATE_LIMITED',
        message: `Upload rate limit reached from your IP. Try again after ${ipCheck.resetAt.toLocaleTimeString()}.`,
        resetAt: ipCheck.resetAt.toISOString(),
      },
      { status: 429, headers: { 'Retry-After': String(ipCheck.retryAfterSeconds) } }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'UNAUTHORIZED', message: 'Please sign in before uploading images.' },
      { status: 401 }
    );
  }

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('disabled')
    .eq('user_id', user.id)
    .maybeSingle();

  if (profile?.disabled) {
    return NextResponse.json(
      { error: 'ACCOUNT_DISABLED', message: 'Your account is disabled.' },
      { status: 403 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: 'INVALID_FORM', message: 'Expected multipart form upload.' },
      { status: 400 }
    );
  }

  const file = formData.get('file');
  const reportId = String(formData.get('reportId') || '').trim();
  const kind = String(formData.get('kind') || 'figure').trim();

  if (!reportId || !ALLOWED_KINDS.has(kind)) {
    return NextResponse.json(
      { error: 'INVALID_PARAMS', message: 'Valid reportId and asset kind are required.' },
      { status: 400 }
    );
  }

  // Verify caller owns this report via RLS
  const { data: reportRow, error: reportErr } = await supabase
    .from('reports')
    .select('id')
    .eq('id', reportId)
    .single();

  if (reportErr || !reportRow) {
    return NextResponse.json(
      { error: 'NOT_FOUND', message: 'Report not found or access denied.' },
      { status: 404 }
    );
  }

  // Enforce max images per report limit
  const { count: existingImageCount } = await supabase
    .from('report_assets')
    .select('id', { count: 'exact', head: true })
    .eq('report_id', reportId);

  if ((existingImageCount ?? 0) >= limits.maxImagesPerReport) {
    return NextResponse.json(
      {
        error: 'IMAGE_LIMIT_REACHED',
        message: `Maximum of ${limits.maxImagesPerReport} uploaded images reached for this report.`,
      },
      { status: 429 }
    );
  }

  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: 'MISSING_FILE', message: 'No image file provided.' },
      { status: 400 }
    );
  }

  if (file.size === 0 || file.size > limits.maxUploadBytes) {
    return NextResponse.json(
      {
        error: 'FILE_TOO_LARGE',
        message: 'Image must be non-empty and under 5 MB.',
      },
      { status: 400 }
    );
  }

  const rawBuffer = Buffer.from(await file.arrayBuffer());

  // 1. Verify PNG/JPEG magic bytes before touching Sharp
  const detectedMime = sniffImageMagicBytes(rawBuffer);
  if (!detectedMime) {
    return NextResponse.json(
      {
        error: 'INVALID_IMAGE_FORMAT',
        message: 'Invalid image header. Only genuine PNG and JPG/JPEG files are allowed.',
      },
      { status: 400 }
    );
  }

  // 2. Enforce pixel bounds and re-encode server-side via Sharp to strip all EXIF/XMP/ICC metadata
  let sanitizedBytes: Buffer;
  let width: number;
  let height: number;
  let finalMime: 'image/png' | 'image/jpeg';

  try {
    const metadata = await sharp(rawBuffer, {
      limitInputPixels: limits.maxImagePixels,
      failOn: 'truncated',
    }).metadata();

    if (!metadata.width || !metadata.height) {
      return NextResponse.json(
        { error: 'INVALID_IMAGE', message: 'Could not read image pixel dimensions.' },
        { status: 400 }
      );
    }

    if (
      metadata.width > limits.maxImageDimensionPx ||
      metadata.height > limits.maxImageDimensionPx
    ) {
      return NextResponse.json(
        {
          error: 'DIMENSIONS_TOO_LARGE',
          message: `Image dimensions (${metadata.width}x${metadata.height}) exceed max ${limits.maxImageDimensionPx}x${limits.maxImageDimensionPx}px limit.`,
        },
        { status: 400 }
      );
    }

    finalMime = metadata.format === 'png' ? 'image/png' : 'image/jpeg';
    const pipeline = sharp(rawBuffer, { limitInputPixels: limits.maxImagePixels }).rotate();
    sanitizedBytes =
      finalMime === 'image/png'
        ? await pipeline.png({ compressionLevel: 9 }).toBuffer()
        : await pipeline.jpeg({ quality: 92, mozjpeg: true }).toBuffer();

    const finalMeta = await sharp(sanitizedBytes).metadata();
    width = finalMeta.width || metadata.width;
    height = finalMeta.height || metadata.height;
  } catch {
    return NextResponse.json(
      {
        error: 'INVALID_IMAGE',
        message: 'Image failed server-side validation or exceeded max pixel limit.',
      },
      { status: 400 }
    );
  }

  if (sanitizedBytes.byteLength > limits.maxUploadBytes) {
    return NextResponse.json(
      { error: 'FILE_TOO_LARGE', message: 'Re-encoded image exceeds 5 MB limit.' },
      { status: 400 }
    );
  }

  const sha256 = crypto.createHash('sha256').update(sanitizedBytes).digest('hex');
  const ext = finalMime === 'image/png' ? 'png' : 'jpg';
  const safeOriginalName = file.name.replace(/[\x00-\x1f/\\<>:"|?*]/g, '_').slice(0, 120);
  const storagePath = `${user.id}/${reportId}/${crypto.randomUUID()}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from('report-assets')
    .upload(storagePath, sanitizedBytes, {
      contentType: finalMime,
      upsert: false,
    });

  if (uploadErr) {
    captureSafeException(uploadErr, { route: 'POST /api/upload', reportId, errorCode: 'STORAGE_ERROR' });
    return NextResponse.json(
      { error: 'STORAGE_ERROR', message: uploadErr.message },
      { status: 500 }
    );
  }

  const { error: dbErr } = await supabase.from('report_assets').insert({
    report_id: reportId,
    user_id: user.id,
    kind,
    storage_path: storagePath,
    mime_type: finalMime,
    size_bytes: sanitizedBytes.byteLength,
    sha256,
    width,
    height,
    original_filename: safeOriginalName,
  });

  if (dbErr) {
    await supabase.storage.from('report-assets').remove([storagePath]);
    captureSafeException(dbErr, { route: 'POST /api/upload', reportId, errorCode: 'DB_ERROR' });
    return NextResponse.json(
      { error: 'DB_ERROR', message: dbErr.message },
      { status: 500 }
    );
  }

  const { data: signedData } = await supabase.storage
    .from('report-assets')
    .createSignedUrl(storagePath, 3600);

  return NextResponse.json({
    assetRef: `asset://${storagePath}`,
    storagePath,
    mimeType: finalMime,
    sizeBytes: sanitizedBytes.byteLength,
    width,
    height,
    sha256,
    signedUrl: signedData?.signedUrl || null,
  });
}
