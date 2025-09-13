import React, { useState, useCallback, useMemo } from 'react';
import { Header } from './components/Header';
import { Uploader } from './components/Uploader';
import { Editor } from './components/Editor';
import { Spinner } from './components/Spinner';
import { DownloadModal } from './components/DownloadModal';
import { editImageWithGemini } from './services/geminiService';

const RESTORATION_PROMPT = `Restore this old photograph. Enhance its quality by cleaning up any damage (like scratches, noise, and blur), sharpening details, and improving the overall definition. Colorize the photo with natural and realistic colors appropriate for the time period. Crucially, the person's facial features and expression must remain identical to the original photo to ensure a faithful restoration.
Restore this old photo, enhancing its quality to make it clean, sharp, and natural with more pixels and definition, while maintaining full fidelity to the person's facial features.
Preserve the original features, expressions, shapes, proportions, and characteristics to ensure the image doesn't look artificial or different from the original and is 100% identical.
If the photo is damaged, repair the damage, remove noise, scratches, and blur.
Edit this photo into a super-high-quality professional studio portrait, comparable to the results of a Canon EOS R5.

Subject (Main Focus):

Keep the subject's entire body in the frame, maintaining their natural proportions.

Preserve the original facial features (eyes, nose, lips, eyebrows, and contours) with high accuracy.

Skin: Enhance the appearance to be smooth, bright, healthy, natural, free from blemishes, and reveal natural texture details.

Hair: Enhance the strands to reveal their details, making them shiny and healthy (ignore if covered by a hijab).

Clothing: Maintain the same style, cut, and color, but enhance texture and detail for a fresh, premium, and crisp look.

Lighting & Visual Quality:

Apply soft, bright, and even studio lighting from the front (similar to a beauty dish or ring light).

Ensure the image is sharp, clear, noise-free, with balanced contrast, realistic reflections, and natural tones.

Enhance depth, detail, and richness in skin, fabric, pupil texture, eyelashes, and the overall composition.

Background (Ambiance):
Recreate background details without altering the essence of the image, if possible.
Lighting and contrast should be adjusted for a natural look, without exaggeration.
The goal is to bring the photo to life with maximum realism and respect the original image.

Avoid distracting textures; focus on highlighting the subject clearly.

Additional Tips:

Use pixel enhancement if the original photo is blurry, dark, or grainy.

Adjust poses, body shapes, or clothing only if necessary for optimal realistic results.`;

const App: React.FC = () => {
  const [originalImage, setOriginalImage] = useState<File | null>(null);
  const [editHistory, setEditHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1); // -1 is original, 0+ is an index in editHistory
  const [prompt, setPrompt] = useState<string>('');
  const [quality, setQuality] = useState<string>('Medium');
  const [lightingEffect, setLightingEffect] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Download Modal State
  const [isDownloadModalOpen, setDownloadModalOpen] = useState(false);
  const [downloadFormat, setDownloadFormat] = useState<'png' | 'jpeg'>('png');
  const [downloadSize, setDownloadSize] = useState<'original' | 'High' | 'Large' | 'Medium'>('original');

  // Watermark State
  const [watermarkType, setWatermarkType] = useState<'none' | 'text' | 'image'>('none');
  const [watermarkText, setWatermarkText] = useState<string>('AI Edited');
  const [watermarkImage, setWatermarkImage] = useState<File | null>(null);
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(0.5);
  const [watermarkPosition, setWatermarkPosition] = useState<string>('bottom-right');
  const [watermarkColor, setWatermarkColor] = useState<string>('#ffffff');
  const [watermarkSize, setWatermarkSize] = useState<number>(48);


  const fileToBase64 = (file: File): Promise<{ base64: string; mimeType: string }> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const result = reader.result as string;
        const base64 = result.split(',')[1];
        resolve({ base64, mimeType: file.type });
      };
      reader.onerror = (error) => reject(error);
    });
  };

  const handleImageUpload = (file: File) => {
    setOriginalImage(file);
    setEditHistory([]);
    setHistoryIndex(-1);
    setError(null);
    setPrompt('');
    setLightingEffect(null);
  };

  const handleGenerate = useCallback(async (promptOverride?: string) => {
    const activePrompt = promptOverride || prompt.trim();
    if ((!originalImage && historyIndex === -1) || !activePrompt) {
      setError('Please ensure an image is uploaded and a prompt is entered.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const imageToEdit = historyIndex === -1 ? originalImage : editHistory[historyIndex];
      let base64: string;
      let mimeType: string;

      if (typeof imageToEdit === 'string') {
        const parts = imageToEdit.split(',');
        const mimeTypePart = parts[0].match(/:(.*?);/);
        mimeType = mimeTypePart ? mimeTypePart[1] : 'image/png';
        base64 = parts[1];
      } else if (imageToEdit) { // imageToEdit is a File
        const result = await fileToBase64(imageToEdit);
        base64 = result.base64;
        mimeType = result.mimeType;
      } else {
        throw new Error("Source image not found for editing.");
      }
      
      let finalPrompt = `${quality}: ${activePrompt}`;
      // Don't add lighting effect to the one-click restore prompt
      if (lightingEffect && !promptOverride) {
        finalPrompt += `. Apply a ${lightingEffect} lighting effect.`;
      }

      const newImageBase64 = await editImageWithGemini(base64, mimeType, finalPrompt);
      const newImageDataUrl = `data:image/png;base64,${newImageBase64}`;
      
      const newHistory = editHistory.slice(0, historyIndex + 1);
      newHistory.push(newImageDataUrl);

      setEditHistory(newHistory);
      setHistoryIndex(newHistory.length - 1);

    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : 'An unknown error occurred.');
    } finally {
      setIsLoading(false);
    }
  }, [originalImage, prompt, editHistory, historyIndex, quality, lightingEffect]);

  const handleRestoreAndColor = () => {
    setQuality('High');
    handleGenerate(RESTORATION_PROMPT);
  };

  const handleUndo = () => {
    if (historyIndex > -1) {
      setHistoryIndex(prev => prev - 1);
    }
  };

  const handleRedo = () => {
    if (historyIndex < editHistory.length - 1) {
      setHistoryIndex(prev => prev + 1);
    }
  };

  const handleReset = () => {
    setOriginalImage(null);
    setEditHistory([]);
    setHistoryIndex(-1);
    setPrompt('');
    setError(null);
    setLightingEffect(null);
    setIsLoading(false);
    setDownloadModalOpen(false);
  };

  const handleDownload = useCallback(() => {
    const imageUrl = editHistory[historyIndex];
    if (!imageUrl) return;

    const mainImage = new Image();
    mainImage.crossOrigin = 'anonymous'; // Important for canvas security
    mainImage.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let targetWidth = mainImage.width;
        let targetHeight = mainImage.height;
        
        if (downloadSize !== 'original') {
            let maxDimension: number;
            switch(downloadSize) {
                case 'High': maxDimension = 2048; break;
                case 'Large': maxDimension = 1024; break;
                case 'Medium': maxDimension = 300; break;
                default: maxDimension = Math.max(mainImage.width, mainImage.height); 
            }
            if (mainImage.width > maxDimension || mainImage.height > maxDimension) {
                if (mainImage.width > mainImage.height) {
                    targetWidth = maxDimension;
                    targetHeight = Math.round((mainImage.height / mainImage.width) * maxDimension);
                } else {
                    targetHeight = maxDimension;
                    targetWidth = Math.round((mainImage.width / mainImage.height) * maxDimension);
                }
            }
        }

        canvas.width = targetWidth;
        canvas.height = targetHeight;
        
        if (downloadFormat === 'jpeg') {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        ctx.drawImage(mainImage, 0, 0, targetWidth, targetHeight);

        const finalizeAndDownload = () => {
            const dataUrl = canvas.toDataURL(`image/${downloadFormat}`, downloadFormat === 'jpeg' ? 0.9 : 1.0);
            const link = document.createElement('a');
            link.href = dataUrl;
            link.download = `Edited-image-by-WNE-${Date.now()}.${downloadFormat}`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setDownloadModalOpen(false);
        };

        if (watermarkType === 'none') {
            finalizeAndDownload();
            return;
        }

        const padding = 20;
        ctx.globalAlpha = watermarkOpacity;

        const getPosition = (w: number, h: number): { x: number; y: number; textAlign: CanvasTextAlign; textBaseline: CanvasTextBaseline } => {
            switch (watermarkPosition) {
                case 'top-left': return { x: padding, y: padding, textAlign: 'left', textBaseline: 'top' };
                case 'top-right': return { x: targetWidth - padding, y: padding, textAlign: 'right', textBaseline: 'top' };
                case 'bottom-left': return { x: padding, y: targetHeight - padding, textAlign: 'left', textBaseline: 'bottom' };
                case 'center': return { x: targetWidth / 2, y: targetHeight / 2, textAlign: 'center', textBaseline: 'middle' };
                case 'bottom-right': default:
                    return { x: targetWidth - padding, y: targetHeight - padding, textAlign: 'right', textBaseline: 'bottom' };
            }
        };

        if (watermarkType === 'text' && watermarkText) {
            const pos = getPosition(0, 0);
            ctx.font = `${watermarkSize}px 'Helvetica Neue', sans-serif`;
            ctx.fillStyle = watermarkColor;
            ctx.textAlign = pos.textAlign;
            ctx.textBaseline = pos.textBaseline;
            ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
            ctx.shadowBlur = 5;
            ctx.shadowOffsetX = 2;
            ctx.shadowOffsetY = 2;
            ctx.fillText(watermarkText, pos.x, pos.y);
            finalizeAndDownload();
        } else if (watermarkType === 'image' && watermarkImage) {
            const reader = new FileReader();
            reader.onload = (e) => {
                const watermark = new Image();
                watermark.onload = () => {
                    const scale = 0.2; // Watermark is 20% of the main image width
                    const w = Math.min(watermark.width, targetWidth * scale);
                    const h = (w / watermark.width) * watermark.height;
                    
                    const pos = getPosition(w, h);
                    let { x, y } = pos;
                    if (pos.textAlign === 'right') x -= w;
                    if (pos.textAlign === 'center') x -= w / 2;
                    if (pos.textBaseline === 'bottom') y -= h;
                    if (pos.textBaseline === 'middle') y -= h / 2;
                    
                    ctx.drawImage(watermark, x, y, w, h);
                    finalizeAndDownload();
                };
                watermark.onerror = () => {
                    console.error("Failed to load watermark image.");
                    finalizeAndDownload(); // Download without watermark on error
                };
                watermark.src = e.target?.result as string;
            };
            reader.onerror = () => {
                console.error("Failed to read watermark file.");
                finalizeAndDownload();
            };
            reader.readAsDataURL(watermarkImage);
        } else {
            finalizeAndDownload();
        }
    };
    mainImage.src = imageUrl;
  }, [editHistory, historyIndex, downloadFormat, downloadSize, watermarkType, watermarkText, watermarkImage, watermarkOpacity, watermarkPosition, watermarkColor, watermarkSize]);
  
  const originalImageUrl = useMemo(() => {
    return originalImage ? URL.createObjectURL(originalImage) : null;
  }, [originalImage]);

  const currentImageUrl = historyIndex === -1 ? originalImageUrl : editHistory[historyIndex];
  const canUndo = historyIndex > -1;
  const canRedo = historyIndex < editHistory.length - 1;
  const canDownload = historyIndex > -1;

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 flex flex-col items-center p-4 sm:p-6 lg:p-8">
      <Header />
      <main className="w-full max-w-5xl mt-8">
        {isLoading && <Spinner />}
        
        {error && (
          <div className="bg-red-900 border border-red-700 text-red-200 px-4 py-3 rounded-lg relative text-center mb-6" role="alert">
            <strong className="font-bold">Error: </strong>
            <span className="block sm:inline">{error}</span>
          </div>
        )}

        {!originalImage && <Uploader onImageUpload={handleImageUpload} />}
        
        {originalImage && currentImageUrl && originalImageUrl && (
          <Editor
            beforeImageUrl={originalImageUrl}
            afterImageUrl={currentImageUrl}
            prompt={prompt}
            onPromptChange={setPrompt}
            quality={quality}
            onQualityChange={setQuality}
            lightingEffect={lightingEffect}
            onLightingEffectChange={setLightingEffect}
            onGenerate={() => handleGenerate()}
            onRestoreAndColor={handleRestoreAndColor}
            onReset={handleReset}
            isLoading={isLoading}
            onUndo={handleUndo}
            onRedo={handleRedo}
            canUndo={canUndo}
            canRedo={canRedo}
            canDownload={canDownload}
            onOpenDownloadModal={() => setDownloadModalOpen(true)}
          />
        )}
      </main>
      <DownloadModal
        isOpen={isDownloadModalOpen}
        onClose={() => setDownloadModalOpen(false)}
        onDownload={handleDownload}
        format={downloadFormat}
        onFormatChange={setDownloadFormat}
        size={downloadSize}
        onSizeChange={setDownloadSize}
        watermarkType={watermarkType}
        onWatermarkTypeChange={setWatermarkType}
        watermarkText={watermarkText}
        onWatermarkTextChange={setWatermarkText}
        watermarkImage={watermarkImage}
        onWatermarkImageChange={setWatermarkImage}
        watermarkOpacity={watermarkOpacity}
        onWatermarkOpacityChange={setWatermarkOpacity}
        watermarkPosition={watermarkPosition}
        onWatermarkPositionChange={setWatermarkPosition}
        watermarkColor={watermarkColor}
        onWatermarkColorChange={setWatermarkColor}
        watermarkSize={watermarkSize}
        onWatermarkSizeChange={setWatermarkSize}
      />
    </div>
  );
};

export default App;
