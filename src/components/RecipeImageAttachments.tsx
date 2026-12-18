import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Camera, ClipboardPaste, ImagePlus, RefreshCw, Trash2, Upload, X } from "lucide-react";

export type RecipeImageAttachment = {
  id: string;
  contentUrl: string;
  thumbnailUrl?: string;
  mimeType: string;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  source: string;
  purpose: string;
  analysisIntent?: string | null;
  caption?: string | null;
  altText?: string | null;
  originalFilename?: string | null;
  analysisStatus?: string | null;
  localPreviewUrl?: string;
  uploadStatus?: "ready" | "uploading" | "failed";
  error?: string | null;
};

export type RecipeImageAttachmentsProps = {
  draftId: string;
  purpose?: "visual_reference" | "recipe_photo";
  maxImages?: number;
  analysisIntent?: string;
  onChange?: (images: RecipeImageAttachment[]) => void;
  disabled?: boolean;
  /** When true, show note that AI analysis is not active */
  showAnalysisDeferredNote?: boolean;
  className?: string;
};

type PendingUpload = {
  localId: string;
  file: File;
  source: "upload" | "camera" | "clipboard";
  previewUrl: string;
  progress: number;
  error?: string;
  abortController?: AbortController;
};

async function uploadBinaryFile(params: {
  file: File | Blob;
  filename: string;
  source: string;
  draftId: string;
  purpose: string;
  analysisIntent: string;
  caption?: string;
  signal?: AbortSignal;
}): Promise<RecipeImageAttachment> {
  const buffer = await params.file.arrayBuffer();
  const response = await fetch("/api/recipe-images/upload", {
    method: "POST",
    credentials: "include",
    signal: params.signal,
    headers: {
      "Content-Type": params.file.type || "application/octet-stream",
      "X-Filename": params.filename,
      "X-Image-Source": params.source,
      "X-Image-Purpose": params.purpose,
      "X-Analysis-Intent": params.analysisIntent,
      "X-Draft-Id": params.draftId,
      ...(params.caption ? { "X-Caption": params.caption } : {}),
    },
    body: buffer,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Upload failed");
  }
  return {
    ...data.image,
    uploadStatus: "ready",
  };
}

export function RecipeImageAttachments({
  draftId,
  purpose = "visual_reference",
  maxImages = 5,
  analysisIntent = "unspecified",
  onChange,
  disabled,
  showAnalysisDeferredNote = false,
  className,
}: RecipeImageAttachmentsProps) {
  const uploadInputId = useId();
  const cameraInputId = useId();
  const uploadRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const [images, setImages] = useState<RecipeImageAttachment[]>([]);
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const [intent, setIntent] = useState(analysisIntent);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const emit = useCallback(
    (next: RecipeImageAttachment[]) => {
      setImages(next);
      onChange?.(next);
    },
    [onChange]
  );

  const refreshDraft = useCallback(async () => {
    try {
      const response = await fetch(`/api/recipe-images/draft/${encodeURIComponent(draftId)}`, {
        credentials: "include",
      });
      if (!response.ok) return;
      const data = await response.json();
      emit((data.images || []).map((img: RecipeImageAttachment) => ({ ...img, uploadStatus: "ready" })));
    } catch {
      /* ignore */
    }
  }, [draftId, emit]);

  useEffect(() => {
    void refreshDraft();
  }, [refreshDraft]);

  const remainingSlots = maxImages - images.length - pending.length;

  const enqueueFiles = async (
    files: File[],
    source: "upload" | "camera" | "clipboard"
  ) => {
    setError(null);
    const accepted = files.slice(0, Math.max(0, remainingSlots));
    if (!accepted.length) {
      setError(`Maximum ${maxImages} images allowed.`);
      return;
    }
    if (files.length > accepted.length) {
      setError(`Only ${accepted.length} more image(s) can be attached (max ${maxImages}).`);
    }

    for (const file of accepted) {
      const localId = `local-${crypto.randomUUID()}`;
      const previewUrl = URL.createObjectURL(file);
      const abortController = new AbortController();
      setPending((prev) => [
        ...prev,
        { localId, file, source, previewUrl, progress: 15, abortController },
      ]);

      try {
        setPending((prev) =>
          prev.map((p) => (p.localId === localId ? { ...p, progress: 55 } : p))
        );
        const uploaded = await uploadBinaryFile({
          file,
          filename: file.name || `${source}.jpg`,
          source,
          draftId,
          purpose,
          analysisIntent: intent,
          signal: abortController.signal,
        });
        setPending((prev) => {
          const item = prev.find((p) => p.localId === localId);
          if (item) URL.revokeObjectURL(item.previewUrl);
          return prev.filter((p) => p.localId !== localId);
        });
        // refresh authoritative list from server
        await refreshDraft();
      } catch (err: any) {
        if (err?.name === "AbortError") {
          setPending((prev) => {
            const item = prev.find((p) => p.localId === localId);
            if (item) URL.revokeObjectURL(item.previewUrl);
            return prev.filter((p) => p.localId !== localId);
          });
          continue;
        }
        setPending((prev) =>
          prev.map((p) =>
            p.localId === localId
              ? { ...p, progress: 100, error: String(err?.message || "Upload failed") }
              : p
          )
        );
      }
    }
  };

  const onSelectFiles = (fileList: FileList | null, source: "upload" | "camera") => {
    if (!fileList?.length || disabled) return;
    void enqueueFiles(Array.from(fileList), source);
    if (uploadRef.current) uploadRef.current.value = "";
    if (cameraRef.current) cameraRef.current.value = "";
  };

  const removeImage = async (imageId: string) => {
    setError(null);
    try {
      const response = await fetch(`/api/recipe-images/${imageId}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Delete failed");
      emit(images.filter((img) => img.id !== imageId));
    } catch (err: any) {
      setError(String(err?.message || "Failed to remove image"));
    }
  };

  const clearAll = async () => {
    for (const img of [...images]) {
      await removeImage(img.id);
    }
  };

  const retryPending = (localId: string) => {
    const item = pending.find((p) => p.localId === localId);
    if (!item) return;
    setPending((prev) => prev.filter((p) => p.localId !== localId));
    void enqueueFiles([item.file], item.source);
  };

  const cancelPending = (localId: string) => {
    const item = pending.find((p) => p.localId === localId);
    item?.abortController?.abort();
    if (item) URL.revokeObjectURL(item.previewUrl);
    setPending((prev) => prev.filter((p) => p.localId !== localId));
  };

  // Paste: only when focus is within this component and clipboard has image items.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (disabled) return;
      const root = dropRef.current;
      if (!root) return;
      const active = document.activeElement;
      const focusInside = active instanceof Node && root.contains(active);
      // Also allow paste when the drop zone itself was last interacted with
      if (!focusInside && document.activeElement !== document.body) {
        // Do not steal paste from recipe text fields outside this component
        if (!(active && root.contains(active))) return;
      }
      if (!focusInside) return;

      const items = event.clipboardData?.items;
      if (!items) return;
      const imageFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }
      if (!imageFiles.length) return;
      event.preventDefault();
      void enqueueFiles(imageFiles, "clipboard");
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragActive(false);
    if (disabled) return;
    const files = Array.from(event.dataTransfer.files || []).filter((f) =>
      f.type.startsWith("image/")
    );
    if (files.length) void enqueueFiles(files, "upload");
  };

  return (
    <div
      ref={dropRef}
      tabIndex={0}
      className={`rounded-lg border border-border bg-card/40 p-4 space-y-4 outline-none focus-visible:ring-2 focus-visible:ring-[#F56A3F]/40 ${className || ""}`}
      aria-label="Visual references"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-base">Visual references</h3>
          <p className="text-sm text-muted-foreground">
            Optional. Upload, take a photo, or paste a screenshot. JPEG, PNG or WebP · max {maxImages} · 10 MB each.
          </p>
        </div>
        {images.length > 0 && (
          <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => void clearAll()}>
            Clear all
          </Button>
        )}
      </div>

      {showAnalysisDeferredNote && (
        <p className="text-xs rounded-md border border-amber-300/70 bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-100 dark:border-amber-800 px-3 py-2">
          Attached images are stored securely but are <strong>not analysed by AI yet</strong>. Recipe generation remains
          text-only in this phase.
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div>
          <Label htmlFor={uploadInputId} className="sr-only">
            Upload image
          </Label>
          <input
            id={uploadInputId}
            ref={uploadRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            multiple
            className="sr-only"
            disabled={disabled || remainingSlots <= 0}
            onChange={(e) => onSelectFiles(e.target.files, "upload")}
          />
          <Button
            type="button"
            variant="outline"
            className="w-full h-auto py-3 flex flex-col gap-1"
            disabled={disabled || remainingSlots <= 0}
            onClick={() => uploadRef.current?.click()}
          >
            <Upload className="h-5 w-5 text-[#F56A3F]" />
            <span>Upload image</span>
            <span className="text-xs text-muted-foreground font-normal">Gallery or files</span>
          </Button>
        </div>
        <div>
          <Label htmlFor={cameraInputId} className="sr-only">
            Take photo
          </Label>
          <input
            id={cameraInputId}
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={disabled || remainingSlots <= 0}
            onChange={(e) => onSelectFiles(e.target.files, "camera")}
          />
          <Button
            type="button"
            variant="outline"
            className="w-full h-auto py-3 flex flex-col gap-1"
            disabled={disabled || remainingSlots <= 0}
            onClick={() => cameraRef.current?.click()}
          >
            <Camera className="h-5 w-5 text-[#F56A3F]" />
            <span>Take photo</span>
            <span className="text-xs text-muted-foreground font-normal">Phone or tablet</span>
          </Button>
        </div>
        <Button
          type="button"
          variant="outline"
          className="w-full h-auto py-3 flex flex-col gap-1"
          disabled={disabled || remainingSlots <= 0}
          onClick={async () => {
            try {
              const items = await navigator.clipboard.read();
              const files: File[] = [];
              for (const item of items) {
                const type = item.types.find((t) => t.startsWith("image/"));
                if (!type) continue;
                const blob = await item.getType(type);
                files.push(new File([blob], `paste.${type.split("/")[1] || "png"}`, { type }));
              }
              if (!files.length) {
                setError("No image on clipboard. Copy a screenshot, focus this panel, then paste (Ctrl/Cmd+V).");
                return;
              }
              void enqueueFiles(files, "clipboard");
            } catch {
              setError("Clipboard image access unavailable. Focus this panel and press Ctrl/Cmd+V, or use Upload.");
            }
          }}
        >
          <ClipboardPaste className="h-5 w-5 text-[#F56A3F]" />
          <span>Paste image</span>
          <span className="text-xs text-muted-foreground font-normal">Screenshots</span>
        </Button>
      </div>

      <div
        className={`rounded-md border-2 border-dashed p-6 text-center transition-colors ${
          dragActive ? "border-[#F56A3F] bg-[#F56A3F]/5" : "border-muted-foreground/30"
        }`}
        onDragEnter={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setDragActive(false);
        }}
        onDrop={onDrop}
      >
        <ImagePlus className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
        <p className="text-sm">Drag and drop images here</p>
        <p className="text-xs text-muted-foreground mt-1">Focus this panel to paste with Ctrl/Cmd+V</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Label htmlFor={`${uploadInputId}-intent`}>How should AI use this image?</Label>
          <select
            id={`${uploadInputId}-intent`}
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            value={intent}
            disabled={disabled}
            onChange={(e) => setIntent(e.target.value)}
          >
            <option value="dish_inspiration">Create a recipe inspired by this dish</option>
            <option value="recipe_extraction">Extract a recipe from a screenshot or document photo</option>
            <option value="available_ingredients">Identify visible ingredients and suggest a recipe</option>
            <option value="plating_reference">Use as a plating and presentation reference</option>
            <option value="unspecified">Unspecified</option>
          </select>
        </div>
      </div>

      {(images.length > 0 || pending.length > 0) && (
        <ul className="space-y-3">
          {pending.map((item) => (
            <li key={item.localId} className="flex gap-3 items-center border border-border rounded-md p-2">
              <img src={item.previewUrl} alt="" className="h-16 w-16 object-cover rounded" />
              <div className="flex-1 min-w-0 space-y-1">
                <p className="text-sm truncate">{item.file.name}</p>
                {item.error ? (
                  <p className="text-xs text-destructive">{item.error}</p>
                ) : (
                  <Progress value={item.progress} className="h-2" />
                )}
              </div>
              {item.error ? (
                <Button type="button" size="icon" variant="outline" onClick={() => retryPending(item.localId)} aria-label="Retry upload">
                  <RefreshCw className="h-4 w-4" />
                </Button>
              ) : (
                <Button type="button" size="icon" variant="ghost" onClick={() => cancelPending(item.localId)} aria-label="Cancel upload">
                  <X className="h-4 w-4" />
                </Button>
              )}
            </li>
          ))}
          {images.map((img) => (
            <li key={img.id} className="flex gap-3 items-start border border-border rounded-md p-2">
              <img
                src={img.localPreviewUrl || img.thumbnailUrl || img.contentUrl}
                alt={img.altText || img.originalFilename || "Visual reference"}
                className="h-16 w-16 object-cover rounded bg-muted"
              />
              <div className="flex-1 min-w-0 space-y-1">
                <p className="text-sm font-medium truncate">{img.originalFilename || img.id}</p>
                <p className="text-xs text-muted-foreground">
                  {img.source} · {img.analysisStatus || "not_analysed"}
                  {img.width && img.height ? ` · ${img.width}×${img.height}` : ""}
                </p>
                <Input
                  className="h-8 text-xs"
                  placeholder="Optional caption"
                  defaultValue={img.caption || ""}
                  disabled={disabled}
                  onBlur={async (e) => {
                    const caption = e.target.value;
                    await fetch(`/api/recipe-images/${img.id}`, {
                      method: "PATCH",
                      credentials: "include",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ caption, analysisIntent: intent }),
                    });
                  }}
                />
              </div>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                disabled={disabled}
                aria-label={`Remove ${img.originalFilename || "image"}`}
                onClick={() => void removeImage(img.id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div>
  );
}

export default RecipeImageAttachments;
