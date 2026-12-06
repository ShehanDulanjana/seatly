import { supabase } from "@/integrations/supabase/client";

const bucketName = "seatly-event-covers";
const formats: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const sizeLimit = 5 * 1024 * 1024;

export function coverFileError(file: File) {
  if (!Object.hasOwn(formats, file.type) || !/\.(jpe?g|png|webp)$/i.test(file.name)) {
    return "Choose a JPG, PNG, or WebP photo.";
  }
  if (file.size === 0 || file.size > sizeLimit) return "Choose a photo up to 5 MB.";
  return "";
}

export function newCoverPath(userId: string, file: File) {
  return `${userId}/${crypto.randomUUID()}.${formats[file.type]}`;
}

export async function uploadCover(path: string, file: File) {
  const { error } = await supabase.storage.from(bucketName).upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw new Error(`Couldn't upload the cover photo. ${error.message}`);
}

export async function removeCover(path: string) {
  const { error } = await supabase.storage.from(bucketName).remove([path]);
  if (error) throw new Error(error.message);
}

export function coverPhotoUrl(path: string) {
  return supabase.storage.from(bucketName).getPublicUrl(path).data.publicUrl;
}
