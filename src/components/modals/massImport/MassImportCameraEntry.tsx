import React from 'react';
import {
  Sparkles,
  X,
  Loader2,
  Image as ImageIcon,
  Camera,
  RotateCcw,
} from 'lucide-react';
import {
  type BinaryAttachment,
  MAX_MULTI_FILES,
} from './massImportHelpers';
import type { ImportSourceMode } from '../MassImportModal';

export interface MassImportCameraEntryProps {
  cameraActive: boolean;
  cameraError: string | null;
  cameraInputId: string;
  cameraPhotos: BinaryAttachment[];
  captureFromCamera: () => void;
  entryMode: ImportSourceMode;
  handleRecognizeWithGemini: (source: 'camera' | 'photo' | 'file') => Promise<void>;
  isAnalyzing: boolean;
  isReadingFile: boolean;
  setCameraPhotos: React.Dispatch<React.SetStateAction<BinaryAttachment[]>>;
  startCamera: () => Promise<void>;
  stopCameraStream: () => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

/** Camera mode of the import pop-up, moved out of MassImportModal.tsx with its code unchanged. */
export const MassImportCameraEntry: React.FC<MassImportCameraEntryProps> = ({
  cameraActive,
  cameraError,
  cameraInputId,
  cameraPhotos,
  captureFromCamera,
  entryMode,
  handleRecognizeWithGemini,
  isAnalyzing,
  isReadingFile,
  setCameraPhotos,
  startCamera,
  stopCameraStream,
  videoRef,
}) => {
  return (
    <>
          {entryMode === 'camera' && (
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 p-4 sm:p-5 space-y-4 bg-stone-50/50 dark:bg-stone-800/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-stone-900 dark:text-white">
                    Camera Entry (Gemini Recognition — Multiple Pages Supported)
                  </h4>
                  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                    Snap one or more photos (up to {MAX_MULTI_FILES}) of handwritten logs, clinic charts, or feeding sheets. Gemini recognizes all photos together into Tabular Entry.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!cameraActive && (
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="px-3 py-1.5 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl flex items-center gap-1.5 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Start Live Camera</span>
                    </button>
                  )}
                  <label
                    htmlFor={cameraInputId}
                    className="px-3 py-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl flex items-center gap-1.5 cursor-pointer select-none"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>
                      {cameraPhotos.length > 0 ? 'Add Device Capture' : 'Capture / Device Camera'}
                    </span>
                  </label>
                </div>
              </div>

              {cameraError && (
                <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
                  {cameraError}
                </div>
              )}

              {cameraActive && (
                <div className="space-y-3">
                  <div className="relative rounded-2xl overflow-hidden bg-black aspect-video max-h-80 mx-auto">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={captureFromCamera}
                      disabled={cameraPhotos.length >= MAX_MULTI_FILES}
                      className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>
                        {cameraPhotos.length > 0
                          ? `Take Snapshot #${cameraPhotos.length + 1}`
                          : 'Take Snapshot'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={stopCameraStream}
                      className="px-3.5 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl cursor-pointer"
                    >
                      Done Capturing
                    </button>
                  </div>
                </div>
              )}

              {cameraPhotos.length > 0 && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {cameraPhotos.map((photo, idx) => (
                      <div
                        key={photo.id}
                        className="relative group rounded-xl overflow-hidden border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                      >
                        {photo.previewUrl ? (
                          <img
                            src={photo.previewUrl}
                            alt={`Camera capture ${idx + 1}`}
                            className="w-full h-28 object-cover"
                          />
                        ) : (
                          <div className="w-full h-28 flex flex-col items-center justify-center gap-1 p-2 text-[0.6875rem] text-stone-500">
                            <ImageIcon className="w-5 h-5 text-emerald-600" />
                            <span className="truncate max-w-full">{photo.fileName}</span>
                          </div>
                        )}
                        <div className="px-2 py-1 text-[0.625rem] font-medium text-stone-600 dark:text-stone-300 truncate bg-stone-50 dark:bg-stone-800/80 border-t border-stone-200 dark:border-stone-700">
                          #{idx + 1} · {photo.fileName}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setCameraPhotos((prev) => prev.filter((item) => item.id !== photo.id))
                          }
                          className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-stone-900/75 text-white hover:bg-rose-600 transition-colors cursor-pointer"
                          title="Remove photo"
                          aria-label={`Remove camera photo ${idx + 1}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setCameraPhotos([])}
                      className="px-3 py-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Clear All ({cameraPhotos.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRecognizeWithGemini('camera')}
                      disabled={isAnalyzing || isReadingFile}
                      className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-stone-950 rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isAnalyzing ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Recognizing {cameraPhotos.length} photo{cameraPhotos.length === 1 ? '' : 's'}...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>
                            Recognize {cameraPhotos.length} Photo{cameraPhotos.length === 1 ? '' : 's'} &amp; Fill Tabular Entry
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
    </>
  );
};
