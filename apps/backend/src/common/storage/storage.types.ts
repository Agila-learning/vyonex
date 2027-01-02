export type StorageProviderType = 'local' | 's3' | 'cloudinary';

export interface StoredObjectResult {
  key: string;
  provider: StorageProviderType;
  url: string;
  sizeBytes: number;
  mimeType: string;
}

export interface ResumableUploadInit {
  uploadId: string;
  key: string;
  provider: StorageProviderType;
  chunkSizeBytes: number;
}

export interface SignedUploadTarget {
  uploadUrl: string;
  key: string;
  provider: StorageProviderType;
  expiresInSeconds: number;
}

export type StorageFolder =
  | 'videos'
  | 'thumbnails'
  | 'avatars'
  | 'covers'
  | 'projects'
  | 'campaigns'
  | 'messages'
  | 'role-verifications'
  | 'job-resumes'
  | 'posts'
  | 'stories'
  | 'subtitles'
  | 'dubbed-audio';

export interface IStorageAdapter {
  readonly provider: StorageProviderType;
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
