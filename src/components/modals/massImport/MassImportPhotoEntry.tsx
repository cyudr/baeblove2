import React from 'react';
import {
  Sparkles,
  X,
  Loader2,
  Image as ImageIcon,
  RotateCcw,
} from 'lucide-react';
import {
  type BinaryAttachment,
  MAX_MULTI_FILES,
} from './massImportHelpers';
import type { ImportSourceMode } from '../MassImportModal';

export interface MassImportPhotoEntryProps {
  entryMode: ImportSourceMode;
  handlePhotoDrop: (e: React.DragEvent<HTMLElement>) => void;
  handlePhotoPaste: (e: React.ClipboardEvent<HTMLDivElement>) => void;
  handleRecognizeWithGemini: (source: 'camera' | 'photo' | 'file') => Promise<void>;
  isAnalyzing: boolean;
  isDraggingPhoto: boolean;
  isReadingFile: boolean;
  photoInputId: string;
  selectedPhotos: BinaryAttachment[];
  setIsDraggingPhoto: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedPhotos: React.Dispatch<React.SetStateAction<BinaryAttachment[]>>;
}

/** Photo mode of the import pop-up, moved out of MassImportModal.tsx with its code unchanged. */
export const MassImportPhotoEntry: React.FC<MassImportPhotoEntryProps> = ({
  entryMode,
  handlePhotoDrop,
  handlePhotoPaste,
  handleRecognizeWithGemini,
  isAnalyzing,
  isDraggingPhoto,
  isReadingFile,
  photoInputId,
  selectedPhotos,
  setIsDraggingPhoto,
  setSelectedPhotos,
}) => {
  return (
    <>
          {entryMode === 'photo' && (
            <div
              onPaste={handlePhotoPaste}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingPhoto(true);
              }}
              onDragLeave={() => setIsDraggingPhoto(false)}
              onDrop={handlePhotoDrop}
              className={`rounded-2xl border p-4 sm:p-5 space-y-4 transition-colors ${
                isDraggingPhoto
                  ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/30'
                  : 'border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-800/30'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-stone-900 dark:text-white">
                    Photo Entry (Gemini Recognition — Multiple Photos Supported)
                  </h4>
                  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                    Choose, drop, or paste one or more photos/screenshots (up to {MAX_MULTI_FILES}). Gemini recognizes all photos in one go and populates Tabular Entry.
                  </p>
                </div>
                <label
                  htmlFor={photoInputId}
                  className="px-3.5 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl inline-flex items-center gap-1.5 cursor-pointer select-none"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>
                    {isReadingFile
                      ? 'Loading Photos...'
                      : selectedPhotos.length > 0
                        ? 'Add More Photos'
                        : 'Select Photos / Screenshots'}
                  </span>
                </label>
              </div>

              {selectedPhotos.length > 0 ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {selectedPhotos.map((photo, idx) => (
                      <div
                        key={photo.id}
                        className="relative group rounded-xl overflow-hidden border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                      >
                        {photo.previewUrl ? (
                          <img
                            src={photo.previewUrl}
                            alt={photo.fileName}
                            className="w-full h-28 object-cover"
                          />
                        ) : (
                          <div className="w-full h-28 flex flex-col items-center justify-center gap-1 p-2 text-[0.6875rem] text-stone-500 dark:text-stone-400 text-center">
                            <ImageIcon className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                            <span className="truncate max-w-full font-medium">{photo.fileName}</span>
                            <span className="text-[0.625rem]">{photo.mimeType}</span>
                          </div>
                        )}
                        <div className="px-2 py-1 text-[0.625rem] font-medium text-stone-600 dark:text-stone-300 truncate bg-stone-50 dark:bg-stone-800/80 border-t border-stone-200 dark:border-stone-700">
                          #{idx + 1} · {photo.fileName}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedPhotos((prev) => prev.filter((item) => item.id !== photo.id))
                          }
                          className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-stone-900/75 text-white hover:bg-rose-600 transition-colors cursor-pointer"
                          title="Remove photo"
                          aria-label={`Remove ${photo.fileName}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedPhotos([])}
                      className="px-3 py-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Clear All ({selectedPhotos.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRecognizeWithGemini('photo')}
                      disabled={isAnalyzing || isReadingFile}
                      className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-stone-950 rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isAnalyzing ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Recognizing {selectedPhotos.length} photo{selectedPhotos.length === 1 ? '' : 's'}...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>
                            Recognize {selectedPhotos.length} Photo{selectedPhotos.length === 1 ? '' : 's'} &amp; Fill Tabular Entry
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <label
                  htmlFor={photoInputId}
                  className={`w-full py-10 rounded-2xl border-2 border-dashed transition-colors flex flex-col items-center justify-center gap-2 text-xs text-stone-500 dark:text-stone-400 cursor-pointer select-none ${
                    isDraggingPhoto
                      ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30'
                      : 'border-stone-200 dark:border-stone-700 hover:border-emerald-400 dark:hover:border-emerald-600'
                  }`}
                >
                  {isReadingFile ? (
                    <>
                      <Loader2 className="w-7 h-7 text-emerald-500 animate-spin" />
                      <span className="font-semibold text-stone-700 dark:text-stone-300">
                        Preparing photos...
                      </span>
                    </>
                  ) : (
                    <>
                      <ImageIcon className="w-7 h-7 text-stone-400" />
                      <span className="font-semibold text-stone-700 dark:text-stone-300">
                        Tap or drop multiple photos / screenshots (PNG, JPG, HEIC, WEBP)
                      </span>
                      <span className="text-[0.6875rem]">
                        Up to {MAX_MULTI_FILES} photos recognized in a single Gemini call
                      </span>
                    </>
                  )}
                </label>
              )}
            </div>
          )}
    </>
  );
};
