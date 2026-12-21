import React from 'react';
import {
  Sparkles,
  Upload,
  X,
  Loader2,
  FileText,
  Image as ImageIcon,
} from 'lucide-react';
import {
  MAX_MULTI_FILES,
  type UploadedFileItem,
} from './massImportHelpers';
import type { ImportSourceMode, MassImportTable } from '../MassImportModal';

export interface MassImportFileEntryProps {
  entryMode: ImportSourceMode;
  fileInputId: string;
  handleRecognizeWithGemini: (source: 'camera' | 'photo' | 'file') => Promise<void>;
  handleUploadFileDrop: (e: React.DragEvent<HTMLElement>) => void;
  isAnalyzing: boolean;
  isDraggingFiles: boolean;
  isReadingFile: boolean;
  setIsDraggingFiles: React.Dispatch<React.SetStateAction<boolean>>;
  setUploadedFiles: React.Dispatch<React.SetStateAction<UploadedFileItem[]>>;
  setUploadedTextContent: React.Dispatch<React.SetStateAction<string>>;
  targetTable: MassImportTable;
  uploadedFiles: UploadedFileItem[];
  uploadedTextContent: string;
}

/** File upload mode of the import pop-up, moved out of MassImportModal.tsx with its code unchanged. */
export const MassImportFileEntry: React.FC<MassImportFileEntryProps> = ({
  entryMode,
  fileInputId,
  handleRecognizeWithGemini,
  handleUploadFileDrop,
  isAnalyzing,
  isDraggingFiles,
  isReadingFile,
  setIsDraggingFiles,
  setUploadedFiles,
  setUploadedTextContent,
  targetTable,
  uploadedFiles,
  uploadedTextContent,
}) => {
  return (
    <>
          {entryMode === 'file' && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFiles(true);
              }}
              onDragLeave={() => setIsDraggingFiles(false)}
              onDrop={handleUploadFileDrop}
              className={`rounded-2xl border p-4 sm:p-5 space-y-3.5 transition-colors ${
                isDraggingFiles
                  ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/30'
                  : 'border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-800/30'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-stone-900 dark:text-white">
                    File Upload Entry (Gemini Recognition — Multiple Files Supported)
                  </h4>
                  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                    Upload or drop multiple CSV, TSV, TXT, JSON, PDF, or photo files (up to {MAX_MULTI_FILES}) — or paste raw notes below. Gemini parses everything together into Tabular Entry.
                  </p>
                </div>
                <label
                  htmlFor={fileInputId}
                  className="px-3.5 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl inline-flex items-center gap-1.5 cursor-pointer select-none"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {isReadingFile
                      ? 'Loading Files...'
                      : uploadedFiles.length > 0
                        ? 'Add More Files'
                        : 'Choose Files'}
                  </span>
                </label>
              </div>

              {uploadedFiles.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[0.6875rem] text-stone-600 dark:text-stone-400">
                    <span className="font-semibold">
                      Queued Files ({uploadedFiles.length}/{MAX_MULTI_FILES})
                    </span>
                    <button
                      type="button"
                      onClick={() => setUploadedFiles([])}
                      className="text-stone-500 hover:text-rose-600 dark:hover:text-rose-400 font-semibold cursor-pointer"
                    >
                      Clear All Files
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {uploadedFiles.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {item.binary?.previewUrl ? (
                            <img
                              src={item.binary.previewUrl}
                              alt={item.fileName}
                              className="w-7 h-7 rounded-lg object-cover shrink-0 border border-stone-200 dark:border-stone-700"
                            />
                          ) : item.kind === 'binary' && item.binary?.mimeType.startsWith('image/') ? (
                            <ImageIcon className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-stone-800 dark:text-stone-200 truncate">
                              {item.fileName}
                            </div>
                            <div className="text-[0.625rem] text-stone-500 dark:text-stone-400">
                              {item.kind === 'text'
                                ? `${(item.textContent?.length ?? 0).toLocaleString()} chars`
                                : item.binary?.mimeType === 'application/pdf'
                                  ? 'PDF document'
                                  : item.binary?.mimeType || 'Binary attachment'}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setUploadedFiles((prev) => prev.filter((f) => f.id !== item.id))
                          }
                          className="text-stone-400 hover:text-rose-600 cursor-pointer p-1 shrink-0"
                          title="Remove file"
                          aria-label={`Remove ${item.fileName}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <textarea
                rows={uploadedFiles.length > 0 ? 3 : 5}
                value={uploadedTextContent}
                onChange={(e) => setUploadedTextContent(e.target.value)}
                placeholder={
                  targetTable === 'auto'
                    ? 'Optional: paste additional mixed Routine & Growth notes or CSV rows here:\n2026-11-24 07:30 Mom, 20min, EBM 90ml, Wet diaper\n2026-11-24 Mom, Weight 5.21 kg, Length 59 cm, Temp 36.7C'
                    : targetTable === 'routine'
                      ? 'Optional: paste additional Routine rows or chat logs here:\n2026-11-24 07:30 Mom, 20min, EBM 90ml, Formula 30ml, Wet diaper\n2026-11-24 10:45 Dad, 15min, EBM 110ml, Mixed, burped well'
                      : 'Optional: paste additional Growth logs here:\n2026-11-22 Mom, 5.12 kg, 58.5 cm, 36.7C, morning check\n2026-11-24 Dad, 5210g, 59cm, 98.4F, before feed'
                }
                className="w-full px-3.5 py-2.5 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-2xl focus:outline-hidden focus:border-emerald-500 resize-y"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                  {targetTable === 'auto'
                    ? 'Auto-splits Routine (feeds/diapers) & Growth (weight/length/temp) across all uploaded files.'
                    : targetTable === 'routine'
                      ? 'Auto-maps to Routine fields (converts oz → mL, 12h → 24h time).'
                      : 'Auto-maps to Growth fields (converts g/lb → kg, in → cm, °F → °C).'}
                </span>
                <button
                  type="button"
                  onClick={() => void handleRecognizeWithGemini('file')}
                  disabled={
                    isAnalyzing ||
                    isReadingFile ||
                    (uploadedFiles.length === 0 && !uploadedTextContent.trim())
                  }
                  className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-stone-950 rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>
                        Recognizing
                        {uploadedFiles.length > 0
                          ? ` ${uploadedFiles.length} file${uploadedFiles.length === 1 ? '' : 's'}...`
                          : ' with Gemini...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {uploadedFiles.length > 1
                          ? `Recognize ${uploadedFiles.length} Files & Fill Tabular Entry`
                          : 'Recognize & Fill Tabular Entry'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
    </>
  );
};
