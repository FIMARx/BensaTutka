import { supabase } from './supabaseClient';

export interface StationPhotoRecord {
  stationId: string;
  photoUrl: string;
  uploadedBy: string | null;
  uploadedByHandle: string;
  updatedAt: string;
}

const MAX_WIDTH = 900;
const MAX_HEIGHT = 520;
const JPEG_QUALITY = 0.82;

/** Compresses any image file to a clean 900x520 max JPEG blob (~50-110 kB). */
export async function compressStationPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_WIDTH / bitmap.width, MAX_HEIGHT / bitmap.height);
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)
    );
    if (!blob) throw new Error('Compression failed');
    return blob;
  } finally {
    bitmap.close();
  }
}

export async function fetchStationPhoto(stationId: string): Promise<StationPhotoRecord | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('station_photos')
    .select('station_id,photo_url,uploaded_by,uploaded_by_handle,updated_at')
    .eq('station_id', stationId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    stationId: String(data.station_id),
    photoUrl: String(data.photo_url),
    uploadedBy: (data.uploaded_by as string | null) ?? null,
    uploadedByHandle: String(data.uploaded_by_handle ?? 'Kuski'),
    updatedAt: String(data.updated_at),
  };
}

export async function uploadStationPhoto(
  stationId: string,
  file: File
): Promise<{ ok: true; photo: StationPhotoRecord } | { ok: false; error: string }> {
  if (!supabase) return { ok: false, error: 'no_answer' };
  try {
    const blob = await compressStationPhoto(file);
    const safeId = stationId.replace(/[^a-zA-Z0-9_-]/g, '');
    const storagePath = `${safeId}/cover.jpg`;
    const bucket = supabase.storage.from('station-photos');
    const { error: upErr } = await bucket.upload(storagePath, blob, {
      contentType: 'image/jpeg',
      upsert: true,
      cacheControl: '86400',
    });
    if (upErr) return { ok: false, error: 'upload_failed' };

    const publicUrl = `${bucket.getPublicUrl(storagePath).data.publicUrl}?v=${Date.now()}`;
    const { data, error } = await supabase.rpc('upsert_station_photo', {
      p_station_id: stationId,
      p_photo_url: publicUrl,
    });
    if (error || !data?.ok) {
      return { ok: false, error: data?.error ?? 'server_error' };
    }
    return {
      ok: true,
      photo: {
        stationId,
        photoUrl: String(data.photoUrl ?? publicUrl),
        uploadedBy: null,
        uploadedByHandle: String(data.handle ?? 'Kuski'),
        updatedAt: new Date().toISOString(),
      },
    };
  } catch {
    return { ok: false, error: 'upload_failed' };
  }
}

export async function removeStationPhoto(stationId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('delete_station_photo', {
    p_station_id: stationId,
  });
  return !error && Boolean(data?.ok);
}
