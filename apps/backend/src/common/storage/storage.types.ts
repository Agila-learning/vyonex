export interface StoredObjectResult {
  key: string;
  provider: 'local' | 's3';
  url: string;
  sizeBytes: number;
  mimeType: string;
}

export interface ResumableUploadInit {
  uploadId: string;
  key: string;
  provider: 'local' | 's3';
  chunkSizeBytes: number;
}

export interface SignedUploadTarget {
  uploadUrl: string;
  key: string;
  provider: 'local' | 's3';
  expiresInSeconds: number;
}

export type StorageFolder =
  | 'videos'
  | 'thumbnails'
  | 'avatars'
  | 'covers'
  | 'projects'
  | 'campaigns'
  | 'subtitles'
  | 'dubbed-audio';

export interface IStorageAdapter {
  readonly provider: 'local' | 's3';
  saveFile(params: {
    folder: StorageFolder;
    originalName: string;
    mimeType: string;
    buffer: Buffer;
  }): Promise<StoredObjectResult>;
  getReadUrl(key: string, expiresInSeconds?: number): Promise<string>;
  getSignedUploadUrl(params: {
    folder: StorageFolder;
    originalName: string;
    mimeType: string;
    expiresInSeconds?: number;
  }): Promise<SignedUploadTarget>;
  deleteObject(key: string): Promise<void>;
  initResumableUpload(params: {
    folder: StorageFolder;
    originalName: string;
    mimeType: string;
  }): Promise<ResumableUploadInit>;
}
