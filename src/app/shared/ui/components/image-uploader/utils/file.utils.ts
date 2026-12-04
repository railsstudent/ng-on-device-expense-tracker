import { SIZE_KB, SIZE_MB } from '@/shared/ui/components/image-uploader/consts/image-uploader.const';

const MIN_MB_DISPLAY_THRESHOLD = 0.1;

export function calculateFileSize(file: File) {
  const sizeInMb = file.size / SIZE_MB;
  const sizeText =
    sizeInMb >= MIN_MB_DISPLAY_THRESHOLD ? `${sizeInMb.toFixed(2)} MB` : `${(file.size / SIZE_KB).toFixed(1)} KB`;
  return sizeText;
}
